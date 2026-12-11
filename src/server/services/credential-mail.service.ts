import { stageEnrollment, stageEnrollmentSelect, stagedAccount } from '@/server/auth/staged-enrollment';
import { resendAccessSelected } from '@/lib/resend-access.mjs';
import { assertDemoOperator } from '@/server/db/demo-operator-identity';
import { accessRecipientAllowed, emailAccessSelected } from '@/server/auth/email-access-mode';
import { attemptIssuedAccessMail, type DispatchIssuedMail } from './immediate-access-mail';
import { accountMailboxUncontested, lockMailboxWrites } from './account-mailbox';
import { randomUUID } from 'node:crypto';
import type { Prisma, AuthTokenType } from '@/generated/prisma/client';
import { addressChangePurpose, canDeliverCredential, credentialEligible, emailTrialEnabled } from '@/server/auth/email-trial-policy';
import { authorize, type Actor } from '@/server/auth/rbac';
import { prisma } from '@/server/db/prisma';
import { ConflictError, NotFoundError, ValidationError } from './errors';
export const LOGIN_LINK_TTL_MS = 10 * 60_000;
export const INVITE_TTL_MS = 7 * 86_400_000;
export const PASSWORD_RESET_TTL_MS = 2 * 3_600_000;
type Tx = Prisma.TransactionClient;
export async function databaseNow(tx: Tx): Promise<Date> {
  // Read an absolute instant. A raw timestamptz depends on the adapter's handling of the session offset.
  const [row] = await tx.$queryRaw<{ epochMs: number }[]>`
    SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::double precision AS "epochMs"`;
  return new Date(row.epochMs);
}
export async function lockMailAccount(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
}
export async function enqueueCredential(tx: Tx, userId: string, purpose: AuthTokenType, action?: {
  operatorId: string;
  key: string;
}, expectedEmail?: string, initialStageEnrollment = false) {
  if (purpose === 'REACTIVATE_ACCOUNT' || addressChangePurpose(purpose) || purpose === 'CHANGE_ADMIN_PASSWORD') await lockMailboxWrites(tx);
  await lockMailAccount(tx, userId);
  const user = await tx.user.findUnique({
    where: {
      id: userId
    },
    select: {
      id: true, personId: true, tokenVersion: true, email: true,
      isActive: true,
      passwordHash: true, roles: true, emailVerification: true, adminPasswordVersion: true, ...stageEnrollmentSelect()
    }
  });
  if (purpose === 'INVITE' && user?.emailVerification) purpose = 'VERIFY_EMAIL';
  if (resendAccessSelected() && (purpose === 'VERIFY_EMAIL' || purpose === 'LOGIN_LINK')) await assertDemoOperator(tx, 'airmanager_email_stage');
  if (purpose === 'VERIFY_EMAIL' && (emailAccessSelected() || resendAccessSelected()) && user && !accessRecipientAllowed(user.email)) {
    throw new ValidationError('This address cannot receive a verification invitation in this environment.', undefined, 'INVITE_DESTINATION_UNAVAILABLE');
  }
  if (action && resendAccessSelected() && (purpose === 'INVITE' || purpose === 'VERIFY_EMAIL' && !stagedAccount(user))) {
    throw new ConflictError('This account has no eligible pending invitation.');
  }
  const now = await databaseNow(tx);
  if (action && user && (purpose === 'VERIFY_EMAIL' || purpose === 'REACTIVATE_ACCOUNT' || emailTrialEnabled()) &&
      (purpose === 'INVITE' || !credentialEligible(user, purpose))) {
    throw new ConflictError('This account has no eligible pending invitation.');
  }
  if (action) {
    const previous = await tx.credentialMail.findFirst({
      where: {
        userId,
        purpose,
        operatorId: action.operatorId,
        actionKey: action.key,
        createdAt: {
          gt: new Date(now.getTime() - 86_400_000)
        }
      }
    });
    if (previous) return {
      id: previous.id,
      state: 'QUEUED' as const
    };
  }
  if (!user || !canDeliverCredential(user, purpose) || expectedEmail && user.email !== expectedEmail
    || user.emailVerification && !await accountMailboxUncontested(tx, userId, user.email)) {
    if (purpose === 'PASSWORD_RESET' || purpose === 'LOGIN_LINK') return null;
    if (!user) throw new NotFoundError('User not found.');
    throw new ConflictError('This account has no eligible pending invitation.');
  }
  if (purpose === 'CHANGE_ADMIN_PASSWORD') {
    // Even clicks with different keys reuse the live link. Issuance never evicts a session or other credential.
    const live = await tx.credentialMail.findFirst({ where: { userId, purpose, revokedAt: null,
      expectedAdminPasswordVersion: user.adminPasswordVersion, expiresAt: { gt: now },
      state: { in: ['QUEUED', 'CLAIMED', 'HANDOFF', 'ACCEPTED', 'UNCERTAIN'] },
    }, select: { id: true } });
    if (live) return { id: live.id, state: 'QUEUED' as const };
  }
  if (action) {
    // All operators share the recipient cooldown. The separate operator limit also spans accounts.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${action.operatorId}, 17))`;
    const recent = await tx.credentialMail.findFirst({
      where: {
        userId,
        purpose,
        operatorId: {
          not: null
        },
        createdAt: {
          gt: new Date(now.getTime() - 60_000)
        }
      }
    });
    const operatorUses = await tx.credentialMail.count({
      where: {
        operatorId: action.operatorId,
        createdAt: {
          gt: new Date(now.getTime() - 600_000)
        }
      }
    });
    if (recent || operatorUses >= 20) throw new ConflictError('Wait before issuing another invitation.', undefined, 'INVITE_COOLDOWN');
    await tx.credentialMail.updateMany({
      where: {
        userId,
        purpose,
        operatorId: action.operatorId,
        actionKey: action.key
      },
      data: {
        actionKey: null
      }
    });
  }
  await tx.authToken.updateMany({
    where: {
      userId,
      type: purpose,
      usedAt: null
    },
    data: {
      usedAt: now
    }
  });
  await tx.credentialMail.updateMany({
    where: {
      userId,
      purpose,
      revokedAt: null,
      state: {
        in: ['CLAIMED', 'QUEUED']
      }
    },
    data: {
      revokedAt: now,
      state: 'SUPPRESSED',
      reason: 'REPLACED',
      observedAt: now
    }
  });
  await tx.credentialMail.updateMany({
    where: {
      userId,
      purpose,
      revokedAt: null
    },
    data: {
      revokedAt: now
    }
  });
  const intent = await tx.credentialMail.create({
    data: {
      userId,
      purpose,
      ...(purpose === 'CHANGE_ADMIN_PASSWORD' && { expectedAdminPasswordVersion: user.adminPasswordVersion }),
      expiresAt: new Date(now.getTime() + ((purpose === 'CHANGE_ADMIN_PASSWORD' || purpose === 'LOGIN_LINK' || purpose === 'REACTIVATE_ACCOUNT' || addressChangePurpose(purpose)) ? LOGIN_LINK_TTL_MS : purpose === 'PASSWORD_RESET' ? PASSWORD_RESET_TTL_MS : INVITE_TTL_MS)),
      createdAt: now,
      observedAt: now,
      nextAt: now,
      operatorId: action?.operatorId,
      actionKey: initialStageEnrollment ? stageEnrollment.actionKey : action?.key
    }
  });
  return {
    id: intent.id,
    state: 'QUEUED' as const
  };
}
export async function resendInvite(actor: Actor, userId: string, key: string = randomUUID(), dispatch: DispatchIssuedMail = attemptIssuedAccessMail) {
  authorize(actor, 'users.manage');
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(key)) throw new ValidationError('Invalid request key.');
  const invite = await prisma.$transaction(tx => enqueueCredential(tx, userId, 'INVITE', {
    operatorId: actor.userId,
    key
  }));
  await dispatch(invite?.id);
  return {
    ok: true as const,
    invite
  };
}
/** Account row is already locked. The transport may have accepted a message, but its token can no longer authorize anything. */
export async function revokeAccountCredentials(tx: Tx, userId: string, now: Date) {
  await tx.authToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
  await tx.credentialMail.updateMany({
    where: { userId, revokedAt: null, state: { in: ['QUEUED', 'CLAIMED'] } },
    data: { state: 'SUPPRESSED', reason: 'REVOKED', observedAt: now, revokedAt: now },
  });
  await tx.credentialMail.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
}

export async function requestReactivation(actor: Actor, userId: string, key: string = randomUUID()) {
  authorize(actor, 'users.manage');
  if (!emailTrialEnabled()) throw new NotFoundError('Account reactivation is unavailable.');
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(key)) throw new ValidationError('Invalid request key.');
  await prisma.$transaction(tx => enqueueCredential(tx, userId, 'REACTIVATE_ACCOUNT', { operatorId: actor.userId, key }));
  return { ok: true as const };
}

export async function readInviteStatus(actor: Actor, userId: string) {
  authorize(actor, 'users.manage');
  const latest = await prisma.credentialMail.findFirst({
    where: {
      userId,
      purpose: { in: ['INVITE', 'VERIFY_EMAIL'] }
    },
    orderBy: { generation: 'desc' },
    select: {
      tokenId: true,
      state: true,
      reason: true,
      observedAt: true,
      nextAt: true,
      expiresAt: true,
      revokedAt: true,
      history: {
        orderBy: {
          startedAt: 'desc'
        },
        take: 1,
        select: {
          outcome: true,
          phase: true,
          smtpCode: true
        }
      }
    }
  });
  if (!latest) return null;
  const { tokenId, ...status } = latest;
  const credential = tokenId && !status.revokedAt ? await prisma.authToken.findFirst({
    where: { id: tokenId, userId, usedAt: null, expiresAt: { gt: new Date() } },
    select: { expiresAt: true },
  }) : null;
  return { ...status, credentialValidUntil: credential?.expiresAt ?? null };

}
