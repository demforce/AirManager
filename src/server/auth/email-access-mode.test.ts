import { afterEach, expect, it, vi } from 'vitest';
import { accessMailbox, accessRecipientAllowed, emailAccessSelected } from './email-access-mode';
afterEach(() => vi.unstubAllEnvs());
function configure() {
  const db = 'postgresql://fixture@127.0.0.1:55492/airmanager_test';
  for (const [key, value] of Object.entries({ AIRMANAGER_EMAIL_ACCESS: '1', AIRMANAGER_EMAIL_TRIAL: '1',
    APP_URL: 'http://127.0.0.1:3000', DATABASE_URL: db, TEST_DATABASE_URL: db,
    AIRMANAGER_ACCESS_MAILBOX: 'primary@fixture.invalid', AIRMANAGER_ACCESS_TEST_MAILBOXES: 'second@fixture.invalid' })) vi.stubEnv(key, value);
}
it('matches each test account exactly without substitution, and never admits hosted configuration', () => {
  configure();
  expect(accessMailbox()).toBe('primary@fixture.invalid');
  expect(accessRecipientAllowed('second@fixture.invalid')).toBe(true);
  expect(accessRecipientAllowed('other@fixture.invalid')).toBe(false);
  vi.stubEnv('VERCEL', '1');
  expect(accessMailbox()).toBeNull();
});
it('fails closed on malformed opt-in and invalid list entries', () => {
  configure();
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', 'true');
  expect(emailAccessSelected()).toBe(true);
  expect(accessMailbox()).toBeNull();
  vi.stubEnv('AIRMANAGER_EMAIL_ACCESS', '1');
  vi.stubEnv('AIRMANAGER_ACCESS_TEST_MAILBOXES', 'second@fixture.invalid,');
  expect(accessMailbox()).toBeNull();
});
