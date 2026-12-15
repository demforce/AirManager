import { checkStagedEnrollment, stageEnrollmentSelect, stagedAccount } from '@/server/auth/staged-enrollment';
import { resendAccessSelected } from '@/lib/resend-access.mjs';
import { assertDemoOperator } from '@/server/db/demo-operator-identity';
import { emailAccessSelected, accessRecipientAllowed, canResendVerificationInvite } from '@/server/auth/email-access-mode';
import { attemptIssuedAccessMail, type DispatchIssuedMail } from './immediate-access-mail';
import type { Prisma } from '@/generated/prisma/client';
import type { Role } from '@/generated/prisma/enums';
import { loginSchema } from '@/lib/schemas/login';
import type { CreateUserInput, UpdateUserInput } from '@/lib/schemas/users';
import { authorize, type Actor } from '@/server/auth/rbac';
import { accessLinksEnabled, credentialEligible, emailTrialEnabled, verifiedTrialAddress } from '@/server/auth/email-trial-policy';
import { prisma } from '@/server/db/prisma';
import { lockLoginRequests } from './access-security';
import { accountMailboxUncontested, assertContactAvailable, lockMailboxWrites } from './account-mailbox';
import { databaseNow, enqueueCredential, lockMailAccount, revokeAccountCredentials } from './credential-mail.service';
export { resendInvite } from './credential-mail.service';
import { ConflictError, NotFoundError, ValidationError } from './errors';

export type UserListItem = {
  id: string;
  email: string;
  roles: Role[];
  isActive: boolean;
  locale: string;
  /** Whether the user has completed their invite (set a password). Never
   * exposes the hash itself — only used by the UI's "pending invite" badge. */
  passwordSet: boolean;
  emailVerified?: boolean;
  canResendVerificationInvite?: boolean;
  stagedAccess?: boolean;
  person: { id: string; firstName: string; lastName: string } | null;
  createdAt: Date;
};

const USER_SELECT = {
  id: true,
  email: true,
  roles: true,
  isActive: true,
  locale: true,
  passwordHash: true,
  emailVerification: { select: { email: true, verifiedAt: true } },
  person: { select: { id: true, firstName: true, lastName: true } },
  createdAt: true,
} as const;

type SelectedUser = {
  id: string;
  email: string;
  roles: Role[];
  isActive: boolean;
  locale: string;
  passwordHash: string | null;
  credentialMail?: { id: string }[];
  emailVerification?: { email: string; verifiedAt: Date | null } | null;
  person: { id: string; firstName: string; lastName: string } | null;
  createdAt: Date;
};

function toListItem(user: SelectedUser): UserListItem {
  return {
    id: user.id,
    email: user.email,
    roles: user.roles,
    isActive: user.isActive,
    locale: user.locale,
    passwordSet: user.passwordHash !== null,
    ...(stagedAccount(user) && { stagedAccess: true }),
    ...(user.emailVerification && { emailVerified: verifiedTrialAddress(user) }),
    ...(accessLinksEnabled() && { canResendVerificationInvite: canResendVerificationInvite(user) }),
    person: user.person,
    createdAt: user.createdAt,
  };
}

/** Prisma unique-constraint violation (e.g. concurrent link to the same person). */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}

/** Throws if `personId` doesn't exist, or is already linked to a *different* user. */
async function assertPersonAvailable(personId: string, excludeUserId?: string, db: Prisma.TransactionClient = prisma): Promise<void> {
  const person = await db.person.findUnique({
    where: { id: personId },
    select: { id: true, user: { select: { id: true } } },
  });
  if (!person) {
    throw new NotFoundError('Person not found.');
  }
  if (person.user && person.user.id !== excludeUserId) {
    throw new ConflictError('This person is already linked to another user.');
  }
}

/** The account and its invitation are committed or rolled back together in both creation flows. */
export async function createUserCore(tx: Prisma.TransactionClient, input: CreateUserInput): Promise<{ user: SelectedUser; inviteId?: string }> {
  if ((emailAccessSelected() || resendAccessSelected()) && !accessRecipientAllowed(input.email)) {
    throw new ValidationError('This address cannot receive a verification invitation in this environment.', undefined, 'INVITE_DESTINATION_UNAVAILABLE');
  }
  if (resendAccessSelected()) await assertDemoOperator(tx, 'airmanager_email_stage');
  const verificationRequired = accessLinksEnabled();
  if (input.verificationInvite && !verificationRequired) throw new ValidationError('Verification invitations are unavailable.');
  if (verificationRequired) {
    await lockMailboxWrites(tx);
    await assertContactAvailable(tx, input.email, input.personId ?? null);
  }
  let user;
  try {
    user = await tx.user.create({
      data: {
        email: input.email,
        roles: input.roles,
        locale: input.locale,
        personId: input.personId ?? null,
        passwordHash: null,
        ...(verificationRequired && { emailVerification: { create: { email: input.email } } }),
        isActive: true,
      },
      select: { ...USER_SELECT, ...stageEnrollmentSelect() },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('Email or person already linked to another user.');
    }
    throw error;
  }
  const invite = resendAccessSelected()
    ? await enqueueCredential(tx, user.id, 'VERIFY_EMAIL', undefined, undefined, true)
    : await enqueueCredential(tx, user.id, verificationRequired ? 'VERIFY_EMAIL' : 'INVITE');
  return { user: invite && resendAccessSelected() ? { ...user, credentialMail: [{ id: invite.id }] } : user, inviteId: verificationRequired ? invite?.id : undefined };
}

/**
 * Creates an invited user (AC 1): no password until the invite link is
 * followed (`passwordHash: null`), roles/locale/person set up-front. Sends
 * the invite email; an SMTP failure does not fail the creation itself — the
 * account exists regardless, and an admin can retry via `resendInvite`.
 */
export async function createUser(actor: Actor, input: CreateUserInput, dispatch: DispatchIssuedMail = attemptIssuedAccessMail): Promise<UserListItem> {
  authorize(actor, 'users.manage');

  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError('A user with this email already exists.');
  }

  if (input.personId) {
    await assertPersonAvailable(input.personId);
  }

  // assertPersonAvailable/email check are check-then-write: a concurrent
  // request can win the race and the unique constraint fires here instead
  // (`createUserCore`'s own P2002 catch).
  const { user, inviteId } = await prisma.$transaction((tx) => createUserCore(tx, input));
  await dispatch(inviteId);

  return toListItem(user);
}

async function hasOtherActiveAdmin(db: Prisma.TransactionClient, id: string, trial: boolean): Promise<boolean> {
  const where = { id: { not: id }, isActive: true, roles: { has: 'ADMIN' as const } };
  const candidates = await db.user.findMany({ where, select: {
    id: true, email: true, isActive: true, roles: true, passwordHash: true, emailVerification: true, ...stageEnrollmentSelect(),
  } });
  if (emailAccessSelected()) {
    for (const user of candidates) {
      if (accessRecipientAllowed(user.email) && user.passwordHash && verifiedTrialAddress(user)
        && await accountMailboxUncontested(db, user.id, user.email)) return true;
    }
    return false;
  }
  // Password sign-in looks up the normalized email by exact equality, including after the trial is disabled.
  const passwordReady = candidates.some(user => user.passwordHash && (!user.emailVerification || (!stagedAccount(user) && verifiedTrialAddress(user)))
    && loginSchema.shape.email.safeParse(user.email).data === user.email);
  if (passwordReady) return true;
  const linkCandidates = trial ? candidates.filter(user => credentialEligible(user, 'LOGIN_LINK')) : [];
  if (!linkCandidates.length) return false;
  const channel = await db.mailChannel.findUniqueOrThrow({ where: { id: 1 }, select: { loginLinksPaused: true } });
  if (channel.loginLinksPaused) return false;
  for (const user of linkCandidates) {
    if (await accountMailboxUncontested(db, user.id, user.email)) return true;
  }
  return false;
}

/** Partial update: roles, locale, linked person (incl. unlinking with `null`), active status (AC 2). */
export async function updateUser(actor: Actor, id: string, patch: UpdateUserInput): Promise<UserListItem> {
  authorize(actor, 'users.manage');

  const trial = emailTrialEnabled();
  const removesAccess = patch.isActive === false || (patch.roles !== undefined && !patch.roles.includes('ADMIN'));
  async function apply(db: Prisma.TransactionClient) {
    const existing = await db.user.findUnique({ where: { id }, ...(checkStagedEnrollment() && { include: { emailVerification: true, ...stageEnrollmentSelect() } }) });
    if (!existing) throw new NotFoundError('User not found.');
    const enrolledStage = stagedAccount(existing);
    const stagedMailbox = enrolledStage || (resendAccessSelected() && accessRecipientAllowed(existing.email) && verifiedTrialAddress(existing));
    if ((trial || enrolledStage) && !existing.isActive && patch.isActive === true) {
      throw new ConflictError('Confirmation of the registered mailbox is required to reactivate access.', undefined, 'REACTIVATION_REQUIRED');
    }
    if (patch.personId != null) await assertPersonAvailable(patch.personId, id, db);
    const losesAdmin = removesAccess && existing.isActive && existing.roles.includes('ADMIN');
    if (losesAdmin && !await hasOtherActiveAdmin(db, id, trial)) {
      throw new ConflictError('Cannot deactivate or demote the last active admin.');
    }
    const personChanges = patch.personId !== undefined && patch.personId !== existing.personId;
    const suspending = (trial || stagedMailbox) && existing.isActive && patch.isActive === false;
    // A pending reactivation belongs to the identity and privileges the admin reviewed.
    const newRoles = patch.roles;
    const rolesChange = newRoles && (newRoles.some(role => !existing.roles.includes(role))
      || existing.roles.some(role => !newRoles.includes(role)));
    if ((trial || stagedMailbox) && (patch.isActive === false || (!existing.isActive && (personChanges || rolesChange)))) {
      await revokeAccountCredentials(db, id, await databaseNow(db));
    }
    const updated = await db.user.update({
      where: { id },
      data: {
        ...patch,
        ...(removesAccess && {
          adminPasswordVersion: { increment: 1 },
        }),
        ...((personChanges || suspending) && { tokenVersion: { increment: 1 } }),
      },
      select: { ...USER_SELECT, ...stageEnrollmentSelect() },
    });
    if ((trial || stagedMailbox) && patch.personId !== undefined && updated.emailVerification
      && !await accountMailboxUncontested(db, updated.id, updated.email)) {
      throw new ConflictError('The registered account email belongs to a different record.');
    }
    return updated;
  }
  try {
    if (trial || checkStagedEnrollment() || patch.roles !== undefined || patch.isActive !== undefined) {
      const updated = await prisma.$transaction(async tx => {
        // Pause and login issuance take this lock before any account rows.
        if ((trial || resendAccessSelected()) && removesAccess) await lockLoginRequests(tx);
        // Serialize membership decisions before reading either the current admin or potential successors.
        await lockMailboxWrites(tx);
        if (trial || checkStagedEnrollment()) await lockMailAccount(tx, id);
        return apply(tx);
      });
      return toListItem(updated);
    }
    return toListItem(await apply(prisma));
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError('Email or person already linked to another user.');
    throw error;
  }
}
