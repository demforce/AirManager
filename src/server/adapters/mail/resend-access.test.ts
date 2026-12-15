import { describe, expect, it, vi } from 'vitest';
import { DemoIdentityMismatch } from '@/server/db/demo-operator-identity';
import { submitResendAccess } from './resend-access';
import { accessCallbackAllowed, readResendAccessConfig } from '@/lib/resend-access.mjs';
const host = 'ep-test-000.eu-central-1.aws.neon.tech';
const preview = 'test-project-example.vercel.app';
const variables = {
  NODE_ENV: 'test' as const,
  AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: 'synthetic-independent-stage-session-secret-for-tests',
  AIRMANAGER_DEMO_ACCESS_TRANSPORT: 'resend-staging', AIRMANAGER_DEMO_MAIL_DISABLED: '1',
  AIRMANAGER_EMAIL_STAGE_PROJECT_ID: 'test-project', AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN: 'mail.fixture.test',
  AIRMANAGER_DEMO_PROJECT_ID: 'test-project', VERCEL_PROJECT_ID: 'test-project', VERCEL: '1',
  VERCEL_ENV: 'preview', VERCEL_URL: preview, VERCEL_PROJECT_PRODUCTION_URL: 'test-project.vercel.app',
  AIRMANAGER_DEMO_NEON_HOST: host, DATABASE_POOL_MAX: '1',
  DATABASE_URL: 'postgresql://airmanager_email_stage_app:fixture@' + host.replace('.', '-pooler.') + '/airmanager_email_stage?sslmode=verify-full',
  AIRMANAGER_DEMO_MAIL_TO: 'synthetic.fixture@gmail.com', AIRMANAGER_DEMO_RESEND_API_KEY: 're_fixture',
};
const message = { to: variables.AIRMANAGER_DEMO_MAIL_TO, subject: 'fixture', text: 'plain fixture', html: '<p>fixture</p>' };
const attempt = '8171607c-d178-41d0-be39-6078ee061a2c';
describe('protected access delivery', () => {
  it('requires a dedicated staging selector, immutable origin, database pins and one canonical mailbox', () => {
    expect(readResendAccessConfig(variables)?.origin).toBe('https://' + preview);
    for (const patch of [{ AIRMANAGER_DEMO_ACCESS_TRANSPORT: undefined }, { AIRMANAGER_EMAIL_TRIAL: '1' },
      { AIRMANAGER_EMAIL_ACCESS: '1' }, { VERCEL_PROJECT_ID: 'different' }, { AIRMANAGER_DEMO_MAIL_TO: 'invalid' },
      { DATABASE_URL: undefined }, { VERCEL_ENV: 'production' }, { AIRMANAGER_DEMO_PREVIEW_HOST: 'other.vercel.app' }]) {
      expect(readResendAccessConfig({ ...variables, ...patch })).toBeNull();
    }
  });
  it('accepts browser login confirmation only from the configured immutable origin in staging', () => {
    expect(accessCallbackAllowed('https://' + preview, variables)).toBe(true);
    for (const other of [null, 'https://branch-alias.vercel.app', 'https://test-project.vercel.app']) {
      expect(accessCallbackAllowed(other, variables)).toBe(false);
    }
    expect(accessCallbackAllowed(null, { NODE_ENV: 'test' })).toBe(true);
  });
  const config = () => readResendAccessConfig(variables)!;
  it.each(['LOGIN_LINK', 'VERIFY_EMAIL'])('submits %s once with the stage sender and sole eligible recipient', async (purpose) => {
    const send = vi.fn(async () => Response.json({ id: 'opaque' }));
    expect((await submitResendAccess(config(), purpose, attempt, message, async () => true, send)).outcome).toBe('ACCEPTED');
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(send).mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.redirect).toBe('error');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe(attempt);
    expect(JSON.parse(String(init.body))).toEqual({ ...message, from: 'AirManager <no-reply@mail.fixture.test>', to: [message.to] });
    await submitResendAccess(config(), 'VERIFY_EMAIL', attempt, { ...message, to: 'other@fixture.invalid' }, async () => true, send);
    await submitResendAccess(config(), 'VERIFY_EMAIL', attempt, message, async () => false, send);
    await submitResendAccess(config(), 'PASSWORD_RESET', attempt, message, async () => true, send);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it.each([[429, 'rate_limit_exceeded', 'TEMPORARY'], [429, 'daily_quota_exceeded', 'PERMANENT'],
    [403, 'validation_error', 'PERMANENT'], [409, 'concurrent_idempotent_requests', 'UNCERTAIN'],
    [500, 'application_error', 'UNCERTAIN'], [408, 'timeout', 'UNCERTAIN']] as const)(
    'classifies a structured %d %s without retaining raw response data', async (status, name, expected) => {
      const send = async () => Response.json({ name }, { status });
      expect((await submitResendAccess(config(), 'LOGIN_LINK', attempt, message, async () => true, send)).outcome).toBe(expected);
    });
  it('never submits while the final database proof is unavailable; a pre-submit outage is safely retryable', async () => {
    const send = vi.fn(async () => Response.json({ id: 'fixture' }));
    const failedRead = async () => { throw Error('simulated database unavailable'); };
    expect((await submitResendAccess(config(), 'VERIFY_EMAIL', attempt, message, failedRead, send)).outcome).toBe('TEMPORARY');
    const wrongMarker = async () => { throw new DemoIdentityMismatch(); };
    expect((await submitResendAccess(config(), 'VERIFY_EMAIL', attempt, message, wrongMarker, send)).outcome).toBe('SUPPRESSED');
    expect(send).not.toHaveBeenCalled();
  });
  it('keeps lost or malformed acceptance uncertain', async () => {
    for (const send of [async () => { throw Error('fixture'); }, async () => Response.json({})]) {
      expect((await submitResendAccess(config(), 'LOGIN_LINK', attempt, message, async () => true, send)).outcome).toBe('UNCERTAIN');
    }
  });
});
