import { previewBuildProfile } from '@/lib/private-preview-profile.mjs';
import { stageEnrollmentSelect, stagedAccount } from './staged-enrollment';
import { accessMailbox, accessRecipientAllowed, emailAccessSelected } from './email-access-mode';
import type { User as NextAuthUser } from 'next-auth';
import { loginSchema } from '@/lib/schemas/login';
import { prisma } from '@/server/db/prisma';
import { recordSuccessfulLogin, reserveLoginAttempt } from './login-throttle';
import { verifiedTrialAddress } from './email-trial-policy';
import { hashPassword, verifyPassword } from './password';

// Verified against when the email doesn't match an active user, so the
// unknown-email and wrong-password paths cost the same Argon2id work —
// otherwise response timing reveals whether an account exists (AC 2).
let timingDummyHash: string | undefined;
async function getTimingDummyHash(): Promise<string> {
  timingDummyHash ??= await hashPassword('timing-equalization-dummy');
  return timingDummyHash;
}

/**
 * Credentials provider `authorize()` (AC 1, AC 2), extracted so it can be
 * unit-tested without exercising the full Auth.js request/response cycle.
 * Returns `null` — never a distinguishing error — for every failure case:
 * malformed input, unknown email, inactive user, wrong password, or a
 * throttled identifier/IP (H1, CWE-307 — `login-throttle.ts`). `ip` is the
 * caller's address (from `x-forwarded-for`, resolved by `auth.ts`) or
 * `null` when unresolvable; passing `null` never disables the throttle,
 * only its per-IP dimension (see `reserveLoginAttempt`'s doc-comment).
 */
export async function authorizeCredentials(
  rawCredentials: unknown, ip: string | null = null, provider?: 'admin-password',
): Promise<NextAuthUser | null> {
  if (!provider && emailAccessSelected()) return null;
  if (!provider) return verifyCredentials(rawCredentials, ip);
  let outcome: 'denied' | 'allowed' | 'error' = 'error';
  let actorId: string | undefined;
  try {
    const user = await verifyCredentials(rawCredentials, ip, provider);
    outcome = user ? 'allowed' : 'denied';
    actorId = user?.id;
    return user;
  } catch {
    // Auth.js can log the underlying callback error. Keep provider/DB details private.
    return null;
  } finally {
    console.info(JSON.stringify({ event: 'admin_password_signin', at: new Date().toISOString(), outcome, actorId }));
  }
}

async function verifyCredentials(rawCredentials: unknown, ip: string | null, provider?: 'admin-password'): Promise<NextAuthUser | null> {
  // The isolated HTTPS Preview has no independently verified outage signal.
  if (previewBuildProfile(process.env) === 'email-stage') return null;
  const parsed = loginSchema.safeParse(rawCredentials);
  if (!parsed.success) {
    return null;
  }
  const { email, password } = parsed.data;
  const gated = emailAccessSelected();
  if (gated && (!provider || !accessMailbox()
    || !await (await import('@/server/services/access-transport-health')).adminOutageAvailable())) return null;

  // TD-6, F2 (CWE-367): the reservation atomically checks BOTH caps and, if
  // under them, immediately records this as a failed attempt — BEFORE the
  // real verify below runs. See `reserveLoginAttempt`'s doc-comment for why
  // this closes the concurrent-burst race that a separate check-then-record
  // could not.
  if (!(await reserveLoginAttempt(email, ip, provider))) {
    // Suppressed admin attempts do no password work. The decision is independent of account existence.
    if (provider) return null;
    // Same generic `null` as every other failure path (AC 2), and still runs
    // the constant-time dummy verify so the CredentialsSignin outcome carries
    // no password-shaped timing. This path is measurably FASTER than the
    // paths below (it skips the user lookup) — but that only reveals
    // *lock-state*, which the attacker themselves caused; it does NOT
    // reveal email validity (an unknown and a real email lock identically).
    // No new LoginAttempt row here (see `reserveLoginAttempt`'s doc-comment
    // for why).
    await verifyPassword(await getTimingDummyHash(), password);
    return null;
  }

  const user = await prisma.user.findUnique({ where: { email }, include: { emailVerification: true, ...stageEnrollmentSelect() } });
  if (!user || stagedAccount(user) || !user.isActive || !user.passwordHash || (provider && !user.roles.includes('ADMIN'))
    || (gated && (!verifiedTrialAddress(user) || !accessRecipientAllowed(user.email)))
    || (user.emailVerification && (!provider || !verifiedTrialAddress(user)))) {
    // Same outcome for "no such user", "inactive user", and "invited user
    // who hasn't set a password yet" (story 1.4: `passwordHash` is nullable)
    // as for a wrong password below — never reveal which case it was (AC 2).
    // The reservation above already recorded this identifier/IP pair as a
    // failed attempt — nothing further to write here.
    await verifyPassword(await getTimingDummyHash(), password);
    return null;
  }

  const passwordValid = await verifyPassword(user.passwordHash, password);
  if (!passwordValid) {
    // Reservation already recorded the failure — nothing further here.
    return null;
  }

  if (gated && (!await (await import('@/server/services/account-mailbox')).accountMailboxUncontested(prisma, user.id, user.email)
    || !await (await import('@/server/services/access-transport-health')).adminOutageAvailable())) return null;
  await recordSuccessfulLogin(email, ip, provider);

  return {
    ...(provider && { adminPasswordVersion: user.adminPasswordVersion }),
    id: user.id,
    email: user.email,
    roles: user.roles,
    personId: user.personId,
    tokenVersion: user.tokenVersion,
  };
}
