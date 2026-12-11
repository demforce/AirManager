import { afterEach, expect, it, vi } from 'vitest';
import { attemptIssuedAccessMail } from './immediate-access-mail';
import * as worker from './credential-mail-worker';

vi.mock('@/server/auth/email-access-mode', () => ({ accessMailbox: () => 'test@fixture.invalid' }));
// Vitest 4 can skip an async module factory on a concurrent dynamic import. Keep the
// same worker namespace and replace its I/O methods for both callers.
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/server/db/prisma', () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());

it('does not deliver another record or retry when the targeted intent is already claimed', async () => {
  const one = { id: 'reserved-attempt' } as NonNullable<Awaited<ReturnType<typeof worker.reserveMail>>>;
  const reserveMail = vi.spyOn(worker, 'reserveMail').mockResolvedValueOnce(one).mockResolvedValueOnce(null);
  const processMailAttempt = vi.spyOn(worker, 'processMailAttempt').mockResolvedValue(null);
  await Promise.all([attemptIssuedAccessMail('one-intent'), attemptIssuedAccessMail('one-intent')]);
  expect(vi.mocked(reserveMail).mock.calls).toEqual([[false, 30000, 'one-intent'], [false, 30000, 'one-intent']]);
  expect(processMailAttempt).toHaveBeenCalledExactlyOnceWith(one, undefined, true);
});
