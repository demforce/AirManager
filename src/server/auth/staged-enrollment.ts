import { createHash } from 'node:crypto';
import { privateDemoMailDisabled } from '@/lib/private-demo.mjs';
import { resendAccessSelected } from '@/lib/resend-access.mjs';

// User.id is a server-generated CUID on every normal creation path. Only the
// private first-account seed supplies this reserved, non-CUID primary key.
export const firstStageAdminId = 'stage:first-admin';

type FirstAccount = {
  id?: string; email: string; roles: string[]; isActive: boolean; passwordHash?: string | null;
  personId?: string | null; tokenVersion?: number; adminPasswordVersion?: number;
  emailVerification?: { email: string; verifiedAt: Date | null; reactivatedAt?: Date | null; addressChangedAt?: Date | null } | null;
};

export function pendingFirstStageLogin(user: FirstAccount, allowed: string | undefined): boolean {
  const verification = user.emailVerification;
  return user.id === firstStageAdminId && user.email === allowed && user.isActive && user.roles.length === 1
    && user.roles[0] === 'ADMIN' && user.personId === null && user.passwordHash === null
    && user.tokenVersion === 0 && user.adminPasswordVersion === 0 && verification?.email === user.email
    && verification.verifiedAt === null && verification.reactivatedAt === null && verification.addressChangedAt === null;
}

// Only createUserCore assigns this internal key, on the initial intent with no operator.
// A later operator resend has an operatorId and cannot create or clear this provenance.
export const stageEnrollment = {
  purpose: 'VERIFY_EMAIL' as const, operatorId: null, actionKey: 'AIRMANAGER_RESEND_ENROLLED_V1',
};

export function checkStagedEnrollment() {
  return resendAccessSelected() || privateDemoMailDisabled();
}

export function stageEnrollmentSelect() {
  return checkStagedEnrollment()
    ? { credentialMail: { where: stageEnrollment, take: 1, select: { id: true } } } as const : {};
}

export function stagedAccount(user: object | null | undefined) {
  if (!user) return false;
  if ('id' in user && user.id === firstStageAdminId) return true;
  return 'credentialMail' in user && Array.isArray(user.credentialMail) && user.credentialMail.length > 0;
}

// Domain separation also prevents an older or differently pinned Preview sharing the database
// from accepting the raw staging token. Existing SMTP tokens retain their original digest.
export function credentialTokenHash(raw: string, purpose: string, httpsOrigin?: string) {
  const hash = createHash('sha256');
  if (httpsOrigin) hash.update('airmanager-resend-v1\0' + purpose + '\0' + httpsOrigin + '\0');
  return hash.update(raw).digest('hex');
}
