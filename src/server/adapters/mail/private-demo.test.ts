import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SmtpMailSender } from './smtp-mail-sender';
import { submitObservedMail } from './observed-smtp';

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  connection: vi.fn().mockImplementation(function () { throw Error('SMTP connection attempted'); }),
  transport: vi.fn().mockImplementation(() => { throw Error('SMTP connection attempted'); }),
}));
vi.mock('airmanager-smtp', () => ({ default: { createTransport: mocks.transport } }));
vi.mock('airmanager-smtp/lib/smtp-connection', () => ({ default: mocks.connection }));
vi.mock('@/lib/env', () => ({ env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: 1025, MAIL_FROM: 'demo@example.invalid' } }));
vi.mock('@/server/services/app-settings.service', () => ({ getSmtpSettingsForMailer: mocks.settings }));

const message = { to: 'tester@example.invalid', subject: 'synthetic', text: 'fixture' };
const config = { host: 'relay.example.invalid', port: 587, secure: false, requireTLS: true, from: 'demo@example.invalid', auth: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings.mockResolvedValue({ host: config.host, port: config.port });
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  ['VERCEL', '1'],
  ['VERCEL_ENV', 'preview'],
  ['VERCEL_PROJECT_ID', 'synthetic-project'],
  ['AIRMANAGER_DEMO_MAIL_DISABLED', '1'],
  ['DATABASE_URL', 'postgresql://app:fixture@ep-fixture-pooler.eu-central-1.aws.neon.tech/airmanager_demo?sslmode=verify-full'],
  ['DATABASE_URL', 'postgresql://app:fixture@127.0.0.1:6432/airmanager%5Fdemo'],
  ['PGDATABASE', 'airmanager_demo'],
  ['PGDATABASE', 'airmanager_email_stage'],
  ['DATABASE_URL', 'postgresql://app:fixture@127.0.0.1:6432/airmanager_email_stage'],
  ['DATABASE_URL', 'socket:/var/run/postgresql?db=airmanager_email_stage'],
  ['DATABASE_URL', 'postgresql://owner:fixture@ep-fixture.eu-central-1.aws.neon.tech/airmanager_demo'],
])('blocks both SMTP transports before opening a socket when %s identifies the closed demo', async (key, value) => {
  vi.stubEnv(key, value);
  const onSubmit = vi.fn();
  await expect(new SmtpMailSender().send({ ...message, onSubmit })).rejects.toThrow('Private demo SMTP is disabled.');
  expect(await submitObservedMail(config, message)).toEqual({ outcome: 'CONFIGURATION', phase: 'CONFIG', channel: true });
  expect(mocks.settings).not.toHaveBeenCalled();
  expect(mocks.transport).not.toHaveBeenCalled();
  expect(mocks.connection).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});
