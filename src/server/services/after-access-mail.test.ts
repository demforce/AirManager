import { afterEach, expect, it, vi } from 'vitest';
import { after } from 'next/server';
import { scheduleIssuedAccessMail } from './after-access-mail';
import { attemptIssuedAccessMail } from './immediate-access-mail';

vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('./immediate-access-mail', () => ({ attemptIssuedAccessMail: vi.fn() }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

it('registers exactly the issued id for the response lifecycle without waiting for delivery', async () => {
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', '1');
  scheduleIssuedAccessMail('specific-intent');
  expect(after).toHaveBeenCalledTimes(1);
  expect(attemptIssuedAccessMail).not.toHaveBeenCalled();
  const callback = vi.mocked(after).mock.calls[0]![0] as () => Promise<void>;
  await callback();
  expect(attemptIssuedAccessMail).toHaveBeenCalledExactlyOnceWith('specific-intent');
});

it('leaves the committed intent to the worker if registering the task fails', () => {
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', '1');
  vi.mocked(after).mockImplementationOnce(() => { throw new Error('fixture'); });
  expect(() => scheduleIssuedAccessMail('specific-intent')).not.toThrow();
  expect(attemptIssuedAccessMail).not.toHaveBeenCalled();
});

it('does not register work outside the selected mode', () => {
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', '0');
  scheduleIssuedAccessMail('specific-intent');
  expect(after).not.toHaveBeenCalled();
});
