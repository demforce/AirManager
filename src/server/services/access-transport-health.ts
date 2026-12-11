import { resendAccessSelected } from '@/lib/resend-access.mjs';
import { createHash } from 'node:crypto';
import nodemailer from 'airmanager-smtp';
import { prisma } from '@/server/db/prisma';
import { accessMailbox } from '@/server/auth/email-access-mode';
import { evaluateTransportSample, fallbackAvailable, monitorSmtpFailure, type TransportObservation } from '@/server/auth/access-transport-policy';
import { readObservedSmtpConfig } from '@/server/adapters/mail/observed-smtp';
import { databaseNow } from './credential-mail.service';
import { lockMailChannel } from './mail-transport-budget';

const KEY = 'access.smtp.monitor';
function target(version: number) {
  // Settings updates advance the channel version. Include the environment-only defaults too.
  return createHash('sha256').update(JSON.stringify([version, process.env.SMTP_HOST, process.env.SMTP_PORT])).digest('hex');
}
function decode(row: { value: string } | null) {
  try { return row ? JSON.parse(row.value) : null; } catch { return null; }
}

/** Neither an account/RCPT error, an authentication misconfiguration nor uncertain delivery proves a transport outage. */
async function observe(): Promise<TransportObservation> {
  const config = await readObservedSmtpConfig();
  if (!['localhost', '127.0.0.1', '::1'].includes(config.host)) return 'unknown';
  const transport = nodemailer.createTransport({ ...config, auth: config.auth ?? undefined,
    host: config.host === 'localhost' ? '127.0.0.1' : config.host, tls: { rejectUnauthorized: true },
    connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 3000 });
  try {
    await transport.verify(); // Connect, EHLO, TLS/auth if configured. No MAIL FROM, RCPT or DATA.
    return 'healthy';
  } catch (err) {
    return monitorSmtpFailure(err);
  } finally { transport.close(); }
}

export async function sampleAccessTransport() {
  if (resendAccessSelected() || !accessMailbox()) throw new Error('Isolated email access configuration required.');
  const { config } = await prisma.mailChannel.findUniqueOrThrow({ where: { id: 1 }, select: { config: true } });
  const started = +(await databaseNow(prisma));
  const status = await observe().catch(() => 'unknown' as const);
  await prisma.$transaction(async tx => {
    const current = await lockMailChannel(tx);
    if (current.config !== config) return;
    const previous = decode(await tx.appSetting.findUnique({ where: { key: KEY } }));
    // Concurrent probes cannot replace newer evidence from another process.
    if (typeof previous?.at === 'number' && previous.at >= started) return;
    const accepted = status === 'unavailable' && typeof previous?.since === 'number'
      ? await tx.mailAttempt.findFirst({ where: { config, origin: { not: 'ACCESS_HTTPS' }, outcome: 'ACCEPTED', finishedAt: { gte: new Date(previous.since) } },
          orderBy: { finishedAt: 'desc' }, select: { finishedAt: true } })
      : null;
    const value = JSON.stringify(evaluateTransportSample(previous, target(config), started, status, accepted?.finishedAt?.getTime()));
    await tx.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  });
}

export async function adminOutageAvailable(): Promise<boolean> {
  if (resendAccessSelected() || !accessMailbox()) return false;
  try {
    const [row, channel, now] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: KEY }, select: { value: true } }),
      prisma.mailChannel.findUniqueOrThrow({ where: { id: 1 }, select: { config: true } }), databaseNow(prisma),
    ]);
    const sample = decode(row);
    if (!fallbackAvailable(sample, target(channel.config), +now)) return false;
    // A more recent accepted envelope supersedes a failed connectivity observation immediately.
    return !await prisma.mailAttempt.findFirst({ where: { config: channel.config, origin: { not: 'ACCESS_HTTPS' }, outcome: 'ACCEPTED',
      finishedAt: { gte: new Date(sample.since) } }, select: { id: true } });
  } catch { return false; }
}
