import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/server/auth/rbac';
import { ForbiddenError } from './errors';

// Legacy service fixtures use password invitations; the isolated opt-in flow uses PostgreSQL.
beforeAll(() => vi.stubEnv('AIRMANAGER_EMAIL_TRIAL', '0'));
afterAll(() => vi.unstubAllEnvs());

vi.mock('@/server/db/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(async () => [{ epochMs: Date.now() }]),
    credentialMail: { findFirst: vi.fn(), count: vi.fn(async () => 0), updateMany: vi.fn(), create: vi.fn(async () => ({ id: 'resend' })) },
    mailChannel: { findUniqueOrThrow: vi.fn() },
    authToken: { updateMany: vi.fn() },
    user: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    person: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('./credential-mail.service', async (original) => ({
  ...await original<typeof import('./credential-mail.service')>(),
  enqueueCredential: vi.fn(),
}));

vi.mock('./account-mailbox', async (original) => ({
  ...await original<typeof import('./account-mailbox')>(),
  accountMailboxUncontested: vi.fn(),
}));

const { accountMailboxUncontested } = await import('./account-mailbox');
const { prisma } = await import('@/server/db/prisma');
const { enqueueCredential } = await import('./credential-mail.service');
const { createUser, resendInvite, updateUser } = await import('./users.service');
const { ConflictError, NotFoundError } = await import('./errors');

const findUniqueMock = vi.mocked(prisma.user.findUnique);
const countMock = vi.mocked(prisma.user.count);
const createMock = vi.mocked(prisma.user.create);
const updateMock = vi.mocked(prisma.user.update);
const personFindUniqueMock = vi.mocked(prisma.person.findUnique);
const transactionMock = vi.mocked(prisma.$transaction);
const enqueueMock = vi.mocked(enqueueCredential);

// Prisma's overloaded delegate types make `mockResolvedValue`'s literal
// fixtures ambiguous (same workaround as me.service.test.ts): narrow each
// mock to the shapes this service actually reads.
type UserFixture = Record<string, unknown> | null;
const userFindUnique = findUniqueMock as unknown as { mockResolvedValue: (v: UserFixture) => void };
const userCreate = createMock as unknown as { mockResolvedValue: (v: UserFixture) => void };
const userUpdate = updateMock as unknown as { mockResolvedValue: (v: UserFixture) => void };
const personFindUnique = personFindUniqueMock as unknown as {
  mockResolvedValue: (v: { id: string; user: { id: string } | null } | null) => void;
};

function adminActor(): Actor {
  return { userId: 'admin_1', personId: null, roles: ['ADMIN'] };
}

function pilotActor(): Actor {
  return { userId: 'pilot_1', personId: 'person_pilot', roles: ['PILOT'] };
}

const SELECTED_USER = {
  id: 'user_1',
  email: 'invitee@airmanager.local',
  roles: ['PILOT'] as const,
  isActive: true,
  locale: 'it',
  passwordHash: null,
  // Story 16.7: `updateUser` compares the patch against the stored link —
  // without it, `null !== undefined` would make every unlink look like a
  // change even when there was nothing linked to drop.
  personId: 'person_1',
  person: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

describe('users.service (story 1.4 — users.manage RBAC + create/update/resend)', () => {
  beforeEach(() => {
    findUniqueMock.mockReset();
    countMock.mockReset();
    createMock.mockReset();
    updateMock.mockReset();
    personFindUniqueMock.mockReset();
    enqueueMock.mockReset();

    // `createUser` runs its write inside a trivial `$transaction` (story
    // 13.1, so its own write logic — `createUserCore` — is reusable by
    // `people.service.ts`'s one-step composite from within ITS transaction)
    // — same stand-in as `people.service.test.ts`'s: invokes the callback
    // with the plain `prisma` mock as `tx`.
    transactionMock.mockReset();
    (transactionMock as unknown as { mockImplementation: (fn: (arg: unknown) => unknown) => void }).mockImplementation((arg: unknown) =>
      typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as unknown[]),
    );
  });

  it('keeps the last usable administrator in the trial when the other admin is awaiting first activation', async () => {
    const db = 'postgresql://fixture@localhost:55410/airmanager_test';
    vi.stubEnv('AIRMANAGER_EMAIL_TRIAL', '1');
    vi.stubEnv('DATABASE_URL', db);
    vi.stubEnv('TEST_DATABASE_URL', db);
    vi.stubEnv('APP_URL', 'http://localhost:3000');
    try {
      userFindUnique.mockResolvedValue({ ...SELECTED_USER, roles: ['ADMIN'] });
      const email = 'pending@fixture.invalid';
      const candidates = vi.mocked(prisma.user.findMany) as unknown as { mockResolvedValue(rows: UserFixture[]): void };
      candidates.mockResolvedValue([{ id: 'pending', isActive: true, roles: ['ADMIN'], passwordHash: null, email, emailVerification: { email, verifiedAt: null } }]);
      for (const patch of [{ isActive: false }, { roles: ['PILOT'] as ['PILOT'] }]) {
        await expect(updateUser(adminActor(), 'last-admin', patch)).rejects.toThrow('last active admin');
      }
      expect(vi.mocked(prisma.user.findMany).mock.calls[0][0]?.where).toEqual({
        id: { not: 'last-admin' }, isActive: true, roles: { has: 'ADMIN' },
      });
      expect(updateMock).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); vi.stubEnv('AIRMANAGER_EMAIL_TRIAL','0'); }
  });

  it.each([
    { paused: true, fallback: false, allowed: false },
    { paused: false, fallback: false, allowed: true },
    { paused: true, fallback: true, allowed: true },
  ])('checks trial succession with login links paused=$paused and password fallback=$fallback', async ({ paused, fallback, allowed }) => {
    const db = 'postgresql://fixture@localhost:55410/airmanager_test';
    vi.stubEnv('AIRMANAGER_EMAIL_TRIAL', '1');
    vi.stubEnv('DATABASE_URL', db);
    vi.stubEnv('TEST_DATABASE_URL', db);
    vi.stubEnv('APP_URL', 'http://localhost:3000');
    try {
      userFindUnique.mockResolvedValue({ ...SELECTED_USER, roles: ['ADMIN'] });
      userUpdate.mockResolvedValue(SELECTED_USER);
      const email = 'successor@fixture.invalid';
      const linkOnly = { email, isActive: true, roles: ['ADMIN'], passwordHash: null, emailVerification: { email, verifiedAt: new Date() } };
      const rows = vi.mocked(prisma.user.findMany) as unknown as { mockResolvedValue(v: UserFixture[]): void };
      rows.mockResolvedValue([{ ...linkOnly, id: 'link' }, ...(fallback ? [{
        ...linkOnly, id: 'offline', email: 'offline@fixture.invalid', emailVerification: null, passwordHash: 'fixture-set',
      }] : [])]);
      const channel = vi.mocked(prisma.mailChannel.findUniqueOrThrow);
      (channel as unknown as { mockResolvedValue(v: {loginLinksPaused: boolean}): void }).mockResolvedValue({ loginLinksPaused: paused });
      // Mailbox ownership is uncontested in all three cases.
      vi.mocked(accountMailboxUncontested).mockResolvedValue(true);
      const result = updateUser(adminActor(), 'current', { roles: ['PILOT'] });
      if (allowed) {
        await expect(result).resolves.toMatchObject({ roles: ['PILOT'] });
      } else {
        await expect(result).rejects.toThrow(ConflictError);
        expect(updateMock).not.toHaveBeenCalled();
      }
    } finally { vi.unstubAllEnvs(); vi.stubEnv('AIRMANAGER_EMAIL_TRIAL','0'); }
  });

  describe('authorization (AD-5)', () => {
    it('createUser rejects an actor without users.manage', async () => {
      await expect(
        createUser(pilotActor(), { email: 'x@airmanager.local', roles: ['PILOT'], locale: 'it', personId: null }),
      ).rejects.toThrow(ForbiddenError);
      expect(findUniqueMock).not.toHaveBeenCalled();
    });

    it('updateUser rejects an actor without users.manage', async () => {
      await expect(updateUser(pilotActor(), 'user_1', { isActive: false })).rejects.toThrow(ForbiddenError);
    });

    it('resendInvite rejects an actor without users.manage', async () => {
      await expect(resendInvite(pilotActor(), 'user_1')).rejects.toThrow(ForbiddenError);
    });
  });

  describe('createUser', () => {
    it('creates the user with passwordHash null and atomically enqueues the invite (AC 1)', async () => {
      userFindUnique.mockResolvedValue(null); // no existing user with that email
      userCreate.mockResolvedValue(SELECTED_USER);
      enqueueMock.mockResolvedValue({ id: 'intent', state: 'QUEUED' });

      const result = await createUser(adminActor(), {
        email: 'invitee@airmanager.local',
        roles: ['PILOT'],
        locale: 'it',
        personId: null,
      });

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ passwordHash: null, isActive: true }) }),
      );
      expect(enqueueMock).toHaveBeenCalledWith(prisma, 'user_1', 'INVITE');
      expect(result.passwordSet).toBe(false);
    });

    it('throws ConflictError when the email is already taken', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);

      await expect(
        createUser(adminActor(), {
          email: 'invitee@airmanager.local',
          roles: ['PILOT'],
          locale: 'it',
          personId: null,
        }),
      ).rejects.toThrow(ConflictError);
      expect(createMock).not.toHaveBeenCalled();
    });

    it('throws NotFoundError when personId does not exist', async () => {
      userFindUnique.mockResolvedValue(null);
      personFindUnique.mockResolvedValue(null);

      await expect(
        createUser(adminActor(), {
          email: 'invitee@airmanager.local',
          roles: ['PILOT'],
          locale: 'it',
          personId: 'ghost_person',
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('throws ConflictError when personId is already linked to a different user', async () => {
      userFindUnique.mockResolvedValue(null);
      personFindUnique.mockResolvedValue({ id: 'person_2', user: { id: 'other_user' } });

      await expect(
        createUser(adminActor(), {
          email: 'invitee@airmanager.local',
          roles: ['PILOT'],
          locale: 'it',
          personId: 'person_2',
        }),
      ).rejects.toThrow(ConflictError);
    });

    it('propagates an enqueue failure to the transaction instead of creating an unreachable account', async () => {
      userFindUnique.mockResolvedValue(null);
      userCreate.mockResolvedValue(SELECTED_USER);
      enqueueMock.mockRejectedValue(new Error('fixture storage unavailable'));
      await expect(createUser(adminActor(), { email: 'x@example.test', roles: ['PILOT'], locale: 'it' })).rejects.toThrow('fixture storage unavailable');
    });
  });

  describe('updateUser', () => {
    it('throws NotFoundError for a missing user', async () => {
      userFindUnique.mockResolvedValue(null);
      await expect(updateUser(adminActor(), 'missing', { isActive: false })).rejects.toThrow(NotFoundError);
    });

    describe('administrative handover with the email trial off', () => {
      const email = 'successor@fixture.invalid';
      const ready = { id: 'successor', email, isActive: true, roles: ['ADMIN'], passwordHash: 'fixture-set', emailVerification: null };
      const verified = { email, verifiedAt: new Date('2026-01-01T12:00:00Z') };
      const findMany = vi.mocked(prisma.user.findMany);
      const candidates = findMany as unknown as { mockResolvedValue(rows: UserFixture[]): void };

      beforeEach(() => {
        vi.mocked(prisma.$queryRaw).mockClear();
        findMany.mockClear();
        countMock.mockResolvedValue(1); // Each fixture contains one other active ADMIN.
        userFindUnique.mockResolvedValue({ ...SELECTED_USER, roles: ['ADMIN'] });
        userUpdate.mockResolvedValue({ ...SELECTED_USER, roles: ['PILOT'] });
      });

      it.each([
        ['pending password invitation', { ...ready, passwordHash: null }],
        ['enrollment pending verification', { ...ready, emailVerification: { email, verifiedAt: null } }],
        ['verification of a former address', { ...ready, emailVerification: { ...verified, email: 'former@fixture.invalid' } }],
        ['stored spelling unreachable by password sign-in', { ...ready, email: 'OldCase@fixture.invalid' }],
      ] as const)('preserves the active administrator with only a %s as successor', async (_label, candidate) => {
        candidates.mockResolvedValue([candidate]);
        for (const patch of [{ roles: ['PILOT'] as ['PILOT'] }, { isActive: false }]) {
          await expect(updateUser(adminActor(), 'current', patch)).rejects.toThrow(ConflictError);
        }
        expect(updateMock).not.toHaveBeenCalled();
      });

      it.each([
        ['legacy password', ready],
        ['verified offline fallback', { ...ready, emailVerification: verified }],
      ] as const)('accepts an active successor with a %s', async (_label, candidate) => {
        candidates.mockResolvedValue([candidate]);
        await expect(updateUser(adminActor(), 'current', { roles: ['PILOT'] })).resolves.toMatchObject({ roles: ['PILOT'] });
        expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
          id: { not: 'current' }, isActive: true, roles: { has: 'ADMIN' },
        } }));
        expect(transactionMock).toHaveBeenCalledOnce();
        const raw = vi.mocked(prisma.$queryRaw);
        const [statement] = raw.mock.calls[0];
        expect(String(statement)).toContain('pg_advisory_xact_lock');
        expect(raw).toHaveBeenCalledBefore(findUniqueMock);
        expect(findUniqueMock).toHaveBeenCalledBefore(findMany);
        expect(findMany).toHaveBeenCalledBefore(updateMock);
        expect(updateMock).toHaveBeenCalledOnce();
      });
    });

    it('deactivates a user (AC 2)', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      userUpdate.mockResolvedValue({ ...SELECTED_USER, isActive: false });

      const result = await updateUser(adminActor(), 'user_1', { isActive: false });

      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'user_1' }, data: { isActive: false, adminPasswordVersion: { increment: 1 } } }),
      );
      expect(result.isActive).toBe(false);
    });

    it('allows unlinking the person (personId: null) without a Person lookup — and ends the sessions (story 16.7, R-16-f)', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      userUpdate.mockResolvedValue(SELECTED_USER);

      await updateUser(adminActor(), 'user_1', { personId: null });

      expect(personFindUniqueMock).not.toHaveBeenCalled();
      // ONE write carrying both fields: the bump cannot land without the unlink, or the reverse.
      expect(updateMock).toHaveBeenCalledTimes(1);
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ data: { personId: null, tokenVersion: { increment: 1 } } }));
    });

    it('throws ConflictError when re-linking to a person already linked elsewhere', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      personFindUnique.mockResolvedValue({ id: 'person_2', user: { id: 'someone_else' } });

      await expect(updateUser(adminActor(), 'user_1', { personId: 'person_2' })).rejects.toThrow(ConflictError);
    });

    // Story 16.7 (ops F8, R-16-f): a re-link or an unlink is a change of
    // identity — `tokenVersion` advances in the same write, and
    // `applyActiveRecheck` ends every session issued before it.
    it('re-linking to another person bumps tokenVersion in the SAME update call', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      personFindUnique.mockResolvedValue({ id: 'person_2', user: null });
      userUpdate.mockResolvedValue(SELECTED_USER);

      await updateUser(adminActor(), 'user_1', { personId: 'person_2' });

      expect(updateMock).toHaveBeenCalledTimes(1);
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user_1' }, data: { personId: 'person_2', tokenVersion: { increment: 1 } } }));
    });

    it('re-sending the SAME personId is not a change: no bump', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      personFindUnique.mockResolvedValue({ id: 'person_1', user: { id: 'user_1' } });
      userUpdate.mockResolvedValue(SELECTED_USER);

      await updateUser(adminActor(), 'user_1', { personId: 'person_1' });

      const data = updateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
      expect(data).toEqual({ personId: 'person_1' });
      expect(data.tokenVersion).toBeUndefined();
    });

    it('a patch that does not touch personId (roles, locale, isActive) never bumps — a role change stays a permission change, propagated by the recheck', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      userUpdate.mockResolvedValue(SELECTED_USER);

      await updateUser(adminActor(), 'user_1', { roles: ['STUDENT'], locale: 'en', isActive: true });

      const data = updateMock.mock.calls[0]?.[0]?.data as Record<string, unknown>;
      expect(data).toEqual({ roles: ['STUDENT'], locale: 'en', isActive: true, adminPasswordVersion: { increment: 1 } });
      expect(data.tokenVersion).toBeUndefined();
    });
  });

  describe('resendInvite', () => {
    it('throws NotFoundError for a missing user', async () => {
      userFindUnique.mockResolvedValue(null);
      await expect(resendInvite(adminActor(), 'missing')).rejects.toThrow(NotFoundError);
    });

    it('throws ConflictError when the user already set a password', async () => {
      userFindUnique.mockResolvedValue({ ...SELECTED_USER, passwordHash: 'argon2id$...' });
      await expect(resendInvite(adminActor(), 'user_1')).rejects.toThrow(ConflictError);
    });

    it('re-sends the invite for a user who has not set a password yet', async () => {
      userFindUnique.mockResolvedValue(SELECTED_USER);
      enqueueMock.mockResolvedValue({ id: 'intent', state: 'QUEUED' });

      await resendInvite(adminActor(), 'user_1');

      expect(prisma.credentialMail.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'user_1', purpose: 'INVITE' }) }));
    });
  });
});

it('refuses an unavailable invitation destination before creating the account', async () => {
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', '1');
  const input = { email: 'outside@fixture.invalid', roles: ['PILOT'] as ['PILOT'], locale: 'it' as const };
  try {
    const { createUserCore } = await import('./users.service');
    createMock.mockClear(); enqueueMock.mockClear();
    await expect(createUserCore(prisma, input)).rejects.toMatchObject({ code: 'INVITE_DESTINATION_UNAVAILABLE' });
    expect(createMock).not.toHaveBeenCalled();
    expect(enqueueMock).not.toHaveBeenCalled();
  } finally { vi.unstubAllEnvs(); }
});
