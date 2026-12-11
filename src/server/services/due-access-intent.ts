import type { Prisma } from '@/generated/prisma/client';

type Intent = { id: string; state: string; nextAt: Date; expiresAt: Date; revokedAt: Date | null; attemptId: string | null };

/** The channel lock still decides reservation or settlement. An expired HANDOFF
 * is brought back to reserveMail only to record uncertainty, never to dispatch. */
export async function accessIntentDue(tx: Prisma.TransactionClient, intent: Intent, now: Date) {
  if (intent.revokedAt || intent.expiresAt <= now) return false;
  if (intent.state === 'QUEUED') return intent.nextAt <= now;
  if (!intent.attemptId || (intent.state !== 'CLAIMED' && intent.state !== 'HANDOFF')) return false;
  return Boolean(await tx.mailAttempt.findFirst({ where: { id: intent.attemptId, intentId: intent.id,
    phase: intent.state, origin: 'ACCESS_HTTPS', finishedAt: null, leaseUntil: { lte: now } }, select: { id: true } }));
}
