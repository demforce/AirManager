import { emailStageDatabase, referencesPrivateDatabase } from '@/lib/private-demo-database.mjs';
import { resendAccessSelected, resendDemoIdentity } from '@/lib/resend-access.mjs';
import { randomUUID } from 'node:crypto';
import { privateDemoMailDisabled, privatePreviewOrigin } from '@/lib/private-demo.mjs';
import type { EmailContent } from '@/server/adapters/mail/mail-layout';
import { buildSmtpTestEmail } from '@/server/adapters/mail/templates';
import { authorize, type Actor } from '@/server/auth/rbac';
import { prisma } from '@/server/db/prisma';
import { databaseNow } from './credential-mail.service';
import { ForbiddenError, ValidationError } from './errors';

const ENDPOINT = 'preview-mail-probe';
const WINDOW_MS = 15 * 60 * 1000;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type Outcome = 'ACCEPTED' | 'REJECTED' | 'UNCERTAIN';
type Reservation = { attemptId: string } | { outcome: Outcome | 'RATE_LIMITED' };

function readConfig() {
  const vars = process.env;
  if (resendAccessSelected(vars) || referencesPrivateDatabase(vars, emailStageDatabase)
    || vars.AIRMANAGER_DEMO_MAIL_PROBE !== '1' || vars.AIRMANAGER_DEMO_MAIL_DISABLED !== '1'
    || vars.VERCEL !== '1' || ![undefined, 'preview'].includes(vars.VERCEL_TARGET_ENV)
    || vars.TEST_DATABASE_URL !== undefined || vars.NODE_TLS_REJECT_UNAUTHORIZED === '0'
    || ![undefined, '0'].includes(vars.AIRMANAGER_EMAIL_TRIAL)) return null;
  const origin = privatePreviewOrigin(vars);
  if (!origin || origin !== 'https://' + vars.VERCEL_URL) return null;

  // The literal mailbox is the sole allowed envelope. Never trim, case-fold or remove aliases.
  const identity = resendDemoIdentity(vars);
  return identity ? { ...identity, origin } : null;
}

/** Only this enum crosses the server-component boundary. No configuration values reach the client. */
export function mailProbeMode(): 'smtp' | 'disabled' | 'manual' {
  if (readConfig()) return 'manual';
  if (privateDemoMailDisabled() || ['AIRMANAGER_DEMO_MAIL_PROBE', 'AIRMANAGER_DEMO_MAIL_TO', 'AIRMANAGER_DEMO_RESEND_API_KEY']
    .some(name => process.env[name] !== undefined)) return 'disabled';
  return 'smtp';
}

// Some HTTP adapters represent an empty POST with an empty stream rather than null.
async function hasBody(request: Request): Promise<boolean> {
  const length = request.headers.get('content-length');
  if (length !== null && length !== '0') return true;
  if (!request.body) return false;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      if (value.length) return true;
    }
  } finally {
    reader.releaseLock();
  }
}

function unavailable() {
  return new ForbiddenError('The manual email test is unavailable.');
}

async function reserve(userId: string, key: string): Promise<Reservation> {
  return prisma.$transaction(async tx => {
    // The singleton exists after migration. Its lock spans only the ledger reservation.
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT "id" FROM "MailChannel" WHERE "id" = 1 FOR UPDATE`;
    if (!rows.length) throw unavailable();
    const previous = await tx.idempotencyRecord.findUnique({
      where: { userId_endpoint_key: { userId, endpoint: ENDPOINT, key } },
      select: { responseBody: true },
    });
    if (previous) {
      const stored = previous.responseBody;
      return { outcome: stored === 'ACCEPTED' || stored === 'REJECTED' ? stored : 'UNCERTAIN' };
    }
    // Use the database wall clock AFTER acquiring the lock (now() is fixed at transaction start).
    const now = await databaseNow(tx);
    const recent = await tx.idempotencyRecord.findFirst({
      where: { endpoint: ENDPOINT, createdAt: { gt: new Date(+now - WINDOW_MS) } },
      select: { id: true },
    });
    if (recent) return { outcome: 'RATE_LIMITED' };
    const record = await tx.idempotencyRecord.create({
      data: { id: randomUUID(), endpoint: ENDPOINT, userId, key, createdAt: now },
      select: { id: true },
    });
    return { attemptId: record.id };
  }, { isolationLevel: 'ReadCommitted' });
}

async function deliver(
  config: NonNullable<ReturnType<typeof readConfig>>, attemptId: string, { subject, text, html }: EmailContent,
): Promise<Outcome> {
  // The recipient, message purpose and endpoint are fixed here; no caller-supplied mail options.
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5_000),
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json', 'Idempotency-Key': attemptId },
      body: JSON.stringify({ from: 'onboarding@resend.dev', to: [config.to], subject, text, html }),
    });
    if (response.status === 200) {
      const result: unknown = await response.json();
      return result && typeof result === 'object' && 'id' in result && typeof result.id === 'string'
        && result.id.trim().length > 0 ? 'ACCEPTED' : 'UNCERTAIN';
    }
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) return 'REJECTED';
    return 'UNCERTAIN';
  } catch {
    // A timeout, redirect or unreadable acknowledgement gives no safe basis for a retry.
    return 'UNCERTAIN';
  }
}

export async function runPreviewMailProbe(actor: Actor, request: Request) {
  authorize(actor, 'settings.manage');
  const config = readConfig();
  if (!config || request.method !== 'POST' || new URL(request.url).origin !== config.origin
    || request.headers.get('origin') !== config.origin) throw unavailable();
  const key = request.headers.get('Idempotency-Key');
  if (!key || !UUID_V4.test(key) || new URL(request.url).search || await hasBody(request)) {
    throw new ValidationError('Expected an empty manual test request with a click identifier.');
  }
  const content = await buildSmtpTestEmail('https').catch(() => { throw unavailable(); });
  const reservation = await reserve(actor.userId, key);
  if ('outcome' in reservation) return reservation;
  const outcome = await deliver(config, reservation.attemptId, content);
  await prisma.idempotencyRecord.update({
    where: { id: reservation.attemptId }, data: { responseStatus: 200, responseBody: outcome, completedAt: new Date() },
  });
  return { outcome };
}
