import { firstStageAdminId, pendingFirstStageLogin } from './staged-enrollment';
import { readResendAccessConfig, resendAccessSelected } from '@/lib/resend-access.mjs';
import type { AuthTokenType } from '@/generated/prisma/client';
import { singleMailbox } from '@/lib/schemas/email-trial';

export function emailTrialEnabled(vars: Record<string, string | undefined> = process.env): boolean {
  if (resendAccessSelected(vars as NodeJS.ProcessEnv) || vars.AIRMANAGER_EMAIL_TRIAL !== '1' || !vars.TEST_DATABASE_URL || vars.DATABASE_URL !== vars.TEST_DATABASE_URL) return false;
  try {
    const db = new URL(vars.DATABASE_URL);
    const app = new URL(vars.APP_URL ?? '');
    const local = (host: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(host);
    return ['postgres:', 'postgresql:'].includes(db.protocol) && local(db.hostname) && Boolean(db.port)
      && ['/airmanager_test', '/airmanager_e2e'].includes(db.pathname)
      && [...db.searchParams].every(([key, value]) => key === 'schema' && value === 'public')
      && !['PGHOST','PGHOSTADDR','PGPORT','PGDATABASE','PGSERVICE','PGSERVICEFILE','PGOPTIONS'].some(key => vars[key])
      && ['http:', 'https:'].includes(app.protocol) && local(app.hostname) && !app.username && !app.password;
  } catch { return false; }
}

// The isolated full trial and the two staged credential purposes have different boundaries.
export function accessLinksEnabled() {
  return emailTrialEnabled() || Boolean(readResendAccessConfig());
}

export function addressChangePurpose(purpose: AuthTokenType) {
  return purpose === 'CHANGE_EMAIL_CURRENT' || purpose === 'CHANGE_EMAIL_NEW';
}

export function trialPurpose(purpose: AuthTokenType) {
  return purpose === 'CHANGE_ADMIN_PASSWORD' || addressChangePurpose(purpose) || purpose === 'VERIFY_EMAIL' || purpose === 'LOGIN_LINK' || purpose === 'REACTIVATE_ACCOUNT';
}

type Account = {
  id?: string; email: string; isActive: boolean; passwordHash?: string | null; roles: string[];
  emailVerification?: { email: string; verifiedAt: Date | null } | null;
};

export function verifiedTrialAddress(user: Pick<Account, 'email' | 'emailVerification'>): boolean {
  return Boolean(user.emailVerification?.verifiedAt && user.email === user.emailVerification.email);
}

export function credentialEligible(user: Account, purpose: AuthTokenType): boolean {
  if (user.id === firstStageAdminId && (purpose === 'INVITE' || purpose === 'VERIFY_EMAIL')) return false;
  if (purpose === 'REACTIVATE_ACCOUNT') {
    return emailTrialEnabled() && !user.isActive && verifiedTrialAddress(user)
      && singleMailbox.safeParse(user.email).data === user.email;
  }
  if (!user.isActive) return false;
  const enrollment = user.emailVerification;
  if (!enrollment) return !trialPurpose(purpose) && (purpose !== 'INVITE' || user.passwordHash === null);
  const canonical = singleMailbox.safeParse(user.email);
  if (!canonical.success || canonical.data !== user.email || enrollment.email !== user.email) return false;
  if (resendAccessSelected()) {
    if (readResendAccessConfig()?.to !== user.email) return false;
    return purpose === 'VERIFY_EMAIL' ? enrollment.verifiedAt === null : purpose === 'LOGIN_LINK' && enrollment.verifiedAt !== null;
  }
  if (!emailTrialEnabled()) return false;
  if (purpose === 'CHANGE_ADMIN_PASSWORD') return verifiedTrialAddress(user) && user.roles.includes('ADMIN') && Boolean(user.passwordHash);
  if (purpose === 'PASSWORD_RESET') return verifiedTrialAddress(user) && user.roles.includes('ADMIN');
  if (purpose === 'VERIFY_EMAIL') return enrollment.verifiedAt === null;
  return (purpose === 'LOGIN_LINK' || addressChangePurpose(purpose)) && enrollment.verifiedAt !== null;
}

// Only the three delivery fences may issue a link before proof of ownership.
// Session authorization continues to require credentialEligible (verified).
export function canDeliverCredential(user: Account, purpose: AuthTokenType): boolean {
  return credentialEligible(user, purpose) || (purpose === 'LOGIN_LINK' &&
    pendingFirstStageLogin(user, readResendAccessConfig()?.to));
}
