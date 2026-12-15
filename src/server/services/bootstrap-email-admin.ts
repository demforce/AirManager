import { accessIntentDue } from '@/server/services/due-access-intent';
import { firstStageAdminId, pendingFirstStageLogin, stagedAccount, stageEnrollmentSelect } from '@/server/auth/staged-enrollment';
import { readResendAccessConfig } from '@/lib/resend-access.mjs';
import { accessMailbox } from '@/server/auth/email-access-mode';
import { verifiedTrialAddress } from '@/server/auth/email-trial-policy';
import { prisma } from '@/server/db/prisma';
import { accountMailboxUncontested, candidateMailboxAvailable, lockMailboxWrites } from '@/server/services/account-mailbox';
import type { Prisma } from '@/generated/prisma/client';
import { databaseNow, lockMailAccount } from '@/server/services/credential-mail.service';
import { attemptIssuedAccessMail } from '@/server/services/immediate-access-mail';
import { createUserCore } from '@/server/services/users.service';
import { assertDemoOperator } from '@/server/db/demo-operator-identity';

/** Inspect the newest generation without replacing or starting another delivery. */
async function inspectInvitation(tx: Prisma.TransactionClient, userId: string) {
  const now = await databaseNow(tx);
  const intent = await tx.credentialMail.findFirst({ where: { userId, purpose: 'VERIFY_EMAIL' },
    orderBy: { generation: 'desc' }, select: { state: true, revokedAt: true, expiresAt: true,
      nextAt: true, tokenId: true, attemptId: true },
  });
  if (!intent || intent.revokedAt || intent.expiresAt <= now) return 'attention' as const;
  if (intent.state === 'UNCERTAIN') return 'uncertain' as const;
  if (intent.state === 'QUEUED') return intent.nextAt < intent.expiresAt ? 'pending' as const : 'attention' as const;
  if (intent.state === 'CLAIMED' || intent.state === 'HANDOFF') {
    const attempt = intent.attemptId && await tx.mailAttempt.findFirst({ where: {
      id: intent.attemptId, finishedAt: null, leaseUntil: { gt: now },
    }, select: { id: true } });
    if (attempt) return 'pending' as const;
    return intent.state === 'HANDOFF' ? 'uncertain' as const : 'attention' as const;
  }
  if (intent.state === 'ACCEPTED' && intent.tokenId) {
    const token = await tx.authToken.findFirst({ where: {
      id: intent.tokenId, userId, type: 'VERIFY_EMAIL', usedAt: null, expiresAt: { gt: now },
    }, select: { id: true } });
    if (token) return 'pending' as const;
  }
  return 'attention' as const;
}

/** Private operator entry. No address, password, link, token or user id in its output. */
async function runBootstrap(retryDue: boolean) {
  const email = accessMailbox();
  if (!email) throw new Error('Isolated access configuration required.');
  const name = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  if (name !== 'airmanager_test' && name !== 'airmanager_e2e' && !(name === 'airmanager_email_stage' && readResendAccessConfig())) {
    throw new Error('Pinned demo or disposable database required.');
  }
  if (retryDue && !readResendAccessConfig()) throw new Error('Protected staging transport required.');
  const result = await prisma.$transaction(async tx => {
    await assertDemoOperator(tx, name);
    await lockMailboxWrites(tx);
    const prior = await tx.user.findUnique({ where: { email }, select: { id: true } });
    if (prior) {
      await lockMailAccount(tx, prior.id);
      const user = await tx.user.findUniqueOrThrow({ where: { id: prior.id }, include: { emailVerification: true, ...stageEnrollmentSelect() } });
      if (user.isActive && user.roles.includes('ADMIN') && user.email === email && user.emailVerification?.email === email
        && await accountMailboxUncontested(tx, user.id, email)) {
        if (verifiedTrialAddress(user) && user.passwordHash) return { status: 'ready' } as const;
        if (user.emailVerification?.verifiedAt === null && user.passwordHash === null
          && (!readResendAccessConfig() || stagedAccount(user))) {
          const status = await inspectInvitation(tx, user.id);
          if (retryDue) {
            const now = await databaseNow(tx);
            const latest = await tx.credentialMail.findFirst({ where: { userId: user.id, purpose: 'VERIFY_EMAIL' },
              orderBy: { generation: 'desc' }, select: { id: true, state: true, revokedAt: true, nextAt: true, expiresAt: true, attemptId: true } });
            if (latest && await accessIntentDue(tx, latest, now)) {
              return { status: latest.state === 'HANDOFF' ? 'uncertain' : 'retry-requested', inviteId: latest.id } as const;
            }
          }
          return { status } as const;
        }
      }
      throw new Error('Existing identity requires operator review.');
    }
    if (readResendAccessConfig()) {
      throw new Error('Stage CLI can inspect existing invitations only.');
    }
    if (retryDue) throw new Error('No pending invitation available.');
    // Includes canonical collisions with legacy accounts and independent or archived contacts.
    if (!await candidateMailboxAvailable(tx, null, null, email)) throw new Error('Address unavailable.');
    const created = await createUserCore(tx, { email, roles: ['ADMIN'], locale: 'it' });
    if (!created.inviteId) throw new Error('Verification invitation unavailable.');
    return { status: 'created', inviteId: created.inviteId } as const;
  });
  if ('inviteId' in result) await attemptIssuedAccessMail(result.inviteId);
  return result.status;
}


export function bootstrapEmailAdmin(retryDue = false) {
  return runBootstrap(retryDue);
}

type ApprovedStageTarget = Readonly<{ projectId: string; deploymentId: string; origin: string; readyState: 'READY' }>;

/**
 * Internal operation for an independently authenticated, explicitly authorized
 * operator invocation. Target matching is a delivery fence, not authentication.
 * No HTTP handler or scheduler is bound to this operation.
 */
export async function bootstrapFirstStageAdmin(target: ApprovedStageTarget) {
  const config = readResendAccessConfig();
  if (!config || target.readyState !== 'READY' || !target.projectId || !target.deploymentId ||
      target.projectId !== process.env.VERCEL_PROJECT_ID ||
      target.deploymentId !== process.env.VERCEL_DEPLOYMENT_ID ||
      target.origin !== config.origin) {
    throw new Error('Approved email stage target required.');
  }
  return prisma.$transaction(async tx => {
    await assertDemoOperator(tx, 'airmanager_email_stage');
    await lockMailboxWrites(tx);
    const existing = await tx.user.findUnique({ where: { id: firstStageAdminId }, include: { emailVerification: true } });
    if (existing) {
      if (existing.email === config.to && await accountMailboxUncontested(tx, existing.id, existing.email)) {
        if (pendingFirstStageLogin(existing, config.to)) return 'prepared' as const;
        if (existing.isActive && existing.roles.includes('ADMIN') && existing.passwordHash && verifiedTrialAddress(existing)) return 'ready' as const;
      }
      throw new Error('Existing first account requires operator review.');
    }
    if (await tx.user.findFirst({ select: { id: true } })) throw new Error('First admin requires an empty stage database.');
    if (!await candidateMailboxAvailable(tx, null, null, config.to)) throw new Error('Address unavailable.');
    await tx.user.create({ data: { id: firstStageAdminId, email: config.to, roles: ['ADMIN'],
      locale: 'it', isActive: true, passwordHash: null, emailVerification: { create: { email: config.to } } } });
    return 'created' as const;
  });
}
