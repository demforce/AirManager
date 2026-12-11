import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSmtpTestEmail } from '@/server/adapters/mail/templates';
import { POST, GET } from '@/app/api/v1/settings/smtp/test-email/route';

const f = vi.hoisted(() => ({
  actor: vi.fn(),
  legacy: vi.fn(),
  health: vi.fn(),
  query: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  committed: vi.fn(),
  provider: vi.fn(),
}));
vi.mock('@/server/auth/session', () => ({ getSessionActor: f.actor }));
vi.mock('@/server/db/prisma', () => ({ prisma: {
  $transaction: f.transaction, idempotencyRecord: { update: f.update },
} }));
vi.mock('@/server/services/smtp-test-email.service', () => ({
  readMailHealth: f.health, sendSmtpTestEmail: f.legacy,
}));

vi.mock(import('@/server/adapters/mail/templates'), async importOriginal => {
  const original = await importOriginal();
  return { ...original, buildSmtpTestEmail: vi.fn(original.buildSmtpTestEmail) };
});

const url = 'https://fixture-immutable.vercel.app';
const path = '/api/v1/settings/smtp/test-email';
const key = '371cf377-4ea3-4797-b947-0f5db7d3937e';
const recipient = ['synthetic.probe+test', 'gmail.com'].join('@');
const apiKey = 're_synthetic_fixture_only';
const demo: Record<string, string> = {
  VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: 'fixture-project',
  AIRMANAGER_DEMO_PROJECT_ID: 'fixture-project', VERCEL_URL: new URL(url).hostname,
  VERCEL_PROJECT_PRODUCTION_URL: 'fixture-production.vercel.app',
  AIRMANAGER_DEMO_MAIL_DISABLED: '1', AIRMANAGER_DEMO_MAIL_PROBE: '1',
  AIRMANAGER_DEMO_MAIL_TO: recipient, AIRMANAGER_DEMO_RESEND_API_KEY: apiKey,
};
function request(options: { url?: string; origin?: string | null; body?: string; key?: string | null } = {}) {
  const headers = new Headers();
  if (options.origin !== null) headers.set('Origin', options.origin ?? url);
  if (options.key !== null) headers.set('Idempotency-Key', options.key ?? key);
  return new NextRequest(options.url ?? url + path, { method: 'POST', headers, body: options.body });
}
describe('manual closed Preview email at the Settings boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const [name, value] of Object.entries(demo)) vi.stubEnv(name, value);
    for (const name of ['APP_URL', 'AUTH_URL', 'NEXTAUTH_URL', 'AIRMANAGER_EMAIL_TRIAL', 'AIRMANAGER_DEMO_PREVIEW_HOST', 'VERCEL_TARGET_ENV', 'TEST_DATABASE_URL', 'NODE_TLS_REJECT_UNAUTHORIZED']) vi.stubEnv(name, undefined);
    f.actor.mockResolvedValue({ userId: 'fixture-admin', roles: ['ADMIN'], personId: null });
    f.legacy.mockResolvedValue({ sent: true, outcome: 'LEGACY' });
    f.health.mockResolvedValue({ waiting: 0 });
    f.query.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValue([{ epochMs: Date.parse('2026-01-01T10:00:00Z') }]);
    f.findUnique.mockResolvedValue(null);
    f.findFirst.mockResolvedValue(null);
    f.create.mockImplementation(async ({ data }) => ({ id: data.id }));
    f.transaction.mockImplementation(async work => {
      const result = await work({
        $queryRaw: f.query,
        idempotencyRecord: { findUnique: f.findUnique, findFirst: f.findFirst, create: f.create },
      });
      f.committed();
      return result;
    });
    f.provider.mockResolvedValue(Response.json({ id: key }));
    vi.stubGlobal('fetch', f.provider);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(['resend-staging', '0', undefined])('closes the manual probe on the isolated email database even with inherited settings (%s)', async mode => {
    vi.stubEnv('DATABASE_URL', 'postgresql://airmanager_email_stage_app:fixture@localhost/airmanager_email_stage');
    vi.stubEnv('AIRMANAGER_DEMO_ACCESS_TRANSPORT', mode);
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('keeps the SMTP test closed when a Preview operator has not enabled the probe', async () => {
    vi.stubEnv('AIRMANAGER_DEMO_MAIL_PROBE', undefined);
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(f.legacy).not.toHaveBeenCalled();
    expect(f.provider).not.toHaveBeenCalled();
  });

  it.each([
    ['AIRMANAGER_DEMO_MAIL_PROBE', 'true'],
    ['AIRMANAGER_DEMO_MAIL_DISABLED', undefined],
    ['AIRMANAGER_EMAIL_TRIAL', '1'],
    ['AIRMANAGER_EMAIL_TRIAL', 'false'],
    ['VERCEL_PROJECT_ID', 'different-project'],
    ['VERCEL_PROJECT_ID', undefined],
    ['VERCEL', undefined],
    ['VERCEL_URL', undefined],
    ['VERCEL_ENV', 'production'],
    ['VERCEL_TARGET_ENV', 'custom'],
    ['TEST_DATABASE_URL', 'postgresql://fixture@localhost/test'],
    ['NODE_TLS_REJECT_UNAUTHORIZED', '0'],
    ['VERCEL_PROJECT_PRODUCTION_URL', new URL(url).hostname],
    ['AIRMANAGER_DEMO_RESEND_API_KEY', undefined],
    ['AIRMANAGER_DEMO_RESEND_API_KEY', 're_with space'],
    ['AIRMANAGER_DEMO_MAIL_TO', undefined],
    ['AIRMANAGER_DEMO_MAIL_TO', 'Example <' + recipient + '>'],
    ['AIRMANAGER_DEMO_MAIL_TO', recipient + ', other@example.test'],
    ['AIRMANAGER_DEMO_MAIL_TO', recipient.toUpperCase()],
    ['AIRMANAGER_DEMO_MAIL_TO', ' ' + recipient],
    ['AIRMANAGER_DEMO_MAIL_TO', recipient + '\n'],
    ['AIRMANAGER_DEMO_MAIL_TO', 'synthetic@example.test'],
    ['AIRMANAGER_DEMO_MAIL_TO', 'test..probe@gmail.com'],
  ])('closes the manual path for incomplete or invalid setting %s', async (name, value) => {
    vi.stubEnv(name, value);
    expect((await POST(request())).status).toBe(403);
    expect(f.transaction).not.toHaveBeenCalled();
    expect(f.legacy).not.toHaveBeenCalled();
    expect(f.provider).not.toHaveBeenCalled();
  });

  it('requires the immutable host even if the configured branch alias is a valid private Preview origin', async () => {
    vi.stubEnv('VERCEL_BRANCH_URL', 'fixture-branch.vercel.app');
    vi.stubEnv('AIRMANAGER_DEMO_PREVIEW_HOST', 'fixture-branch.vercel.app');
    expect((await POST(request())).status).toBe(403);
    expect(f.provider).not.toHaveBeenCalled();
  });

  it.each([
    [{ origin: null }, 403],
    [{ origin: 'https://other.vercel.app' }, 403],
    [{ url: 'https://other.vercel.app' + path }, 403],
    [{ url: url + path + '?to=fixture' }, 422],
    [{ body: '{}' }, 422],
    [{ body: '{"subject":"other","from":"other","to":"other","token":"other"}' }, 422],
    [{ key: null }, 422],
    [{ key: 'string' }, 422],
  ] as const)('requires a same-origin POST with only a click UUID', async (options, status) => {
    expect((await POST(request(options))).status).toBe(status);
    expect(f.transaction).not.toHaveBeenCalled();
    expect(f.provider).not.toHaveBeenCalled();
  });

  it('requires an admin session, and reading health produces no attempt', async () => {
    await GET(new NextRequest(url + path));
    expect(f.health).toHaveBeenCalledTimes(1);
    f.actor.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(401);
    f.actor.mockResolvedValueOnce({ userId: 'fixture-pilot', roles: ['PILOT'], personId: null });
    expect((await POST(request())).status).toBe(403);
    expect(f.transaction).not.toHaveBeenCalled();
    expect(f.provider).not.toHaveBeenCalled();
  });

  it('leaves the click and quota unused if the local template cannot be prepared', async () => {
    vi.mocked(buildSmtpTestEmail).mockRejectedValueOnce(new Error('private-template-fixture'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await POST(request());
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain('private-template-fixture');
      expect(log).not.toHaveBeenCalled();
      expect(f.transaction).not.toHaveBeenCalled();
      expect(f.provider).not.toHaveBeenCalled();
      expect(await (await POST(request())).json()).toEqual({ outcome: 'ACCEPTED' });
    } finally {
      log.mockRestore();
    }
  });

  it('uses the configured literal address and the link-free bilingual template once after reserving', async () => {
    const response = await POST(request());
    expect(await response.json()).toEqual({ outcome: 'ACCEPTED' });
    expect(f.provider).toHaveBeenCalledTimes(1);
    const [target, init] = f.provider.mock.calls[0];
    const record = f.create.mock.calls[0][0].data;
    expect(target).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe(record.id);
    expect(record.id).not.toBe(key);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + apiKey);
    const body = JSON.parse(init.body);
    expect(Object.keys(body).sort()).toEqual(['from', 'html', 'subject', 'text', 'to']);
    expect(body.to).toEqual([recipient]);
    expect(body.from).toBe('onboarding@resend.dev');
    for (const part of [body.html, body.text, body.subject]) {
      expect(part).toMatch(/Email di prova/);
      expect(part).toMatch(/Test email/i);
      expect(part).not.toMatch(/href=|https?:\/\/|SMTP/i);
    }
    expect(f.legacy).not.toHaveBeenCalled();
    const persisted = JSON.stringify([f.create.mock.calls, f.update.mock.calls]);
    expect(persisted).not.toContain(recipient);
    expect(persisted).not.toContain(apiKey);
    expect(persisted).not.toContain(body.text);
  });

  it('reserves on the shared singleton under read committed, then releases it before HTTPS', async () => {
    await POST(request());
    expect(f.transaction.mock.calls[0][1]).toEqual({ isolationLevel: 'ReadCommitted' });
    expect(f.query.mock.calls[0][0].join('')).toMatch(/FROM "MailChannel" WHERE "id" = 1 FOR UPDATE/i);
    expect(f.query.mock.calls[1][0].join('')).toContain('clock_timestamp()');
    const order = [
      f.query.mock.invocationCallOrder[0], f.findUnique.mock.invocationCallOrder[0],
      f.query.mock.invocationCallOrder[1], f.findFirst.mock.invocationCallOrder[0],
      f.create.mock.invocationCallOrder[0], f.committed.mock.invocationCallOrder[0],
      f.provider.mock.invocationCallOrder[0], f.update.mock.invocationCallOrder[0],
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it.each([
    [400, 'REJECTED'], [401, 'REJECTED'], [403, 'REJECTED'], [422, 'REJECTED'],
    [429, 'REJECTED'], [408, 'UNCERTAIN'], [409, 'UNCERTAIN'], [500, 'UNCERTAIN'],
    [503, 'UNCERTAIN'], [204, 'UNCERTAIN'],
  ])('normalizes provider status %i without returning the body or sending again', async (status, outcome) => {
    f.provider.mockResolvedValueOnce(new Response(status === 204 ? null : 'private-fixture-response', { status: Number(status) }));
    expect(await (await POST(request())).json()).toEqual({ outcome });
    expect(f.provider).toHaveBeenCalledTimes(1);
  });

  it('accepts an acknowledgement from Resend with an opaque provider ID', async () => {
    f.provider.mockResolvedValueOnce(Response.json({ id: '0195bf33-9276-731d-bcda-fc4d970d4d09' }));
    expect(await (await POST(request())).json()).toEqual({ outcome: 'ACCEPTED' });
  });

  it.each([{}, { id: '' }, { id: '   ' }, { id: 200 }])('treats a missing provider ID as uncertain', async body => {
    f.provider.mockResolvedValueOnce(Response.json(body));
    expect(await (await POST(request())).json()).toEqual({ outcome: 'UNCERTAIN' });
  });

  it('normalizes a lost response without a retry', async () => {
    f.provider.mockRejectedValueOnce(new Error('private-fixture-response'));
    expect(await (await POST(request())).json()).toEqual({ outcome: 'UNCERTAIN' });
    expect(f.provider).toHaveBeenCalledTimes(1);
  });

  it.each([['ACCEPTED', 'ACCEPTED'], ['REJECTED', 'REJECTED'], [null, 'UNCERTAIN']])(
    'replays a durable reservation including an abandoned claim', async (stored, outcome) => {
      f.findUnique.mockResolvedValueOnce({ responseBody: stored });
      expect(await (await POST(request())).json()).toEqual({ outcome });
      expect(f.findFirst).not.toHaveBeenCalled();
      expect(f.create).not.toHaveBeenCalled();
      expect(f.provider).not.toHaveBeenCalled();
    });

  it('limits distinct clicks across every actor before creating a new record', async () => {
    f.findFirst.mockResolvedValueOnce({ id: 'another-admin-record' });
    expect((await POST(request())).status).toBe(429);
    expect(f.findFirst.mock.calls[0][0].where).toEqual({
      endpoint: expect.any(String), createdAt: { gt: new Date('2026-01-01T09:45:00Z') },
    });
    expect(f.create).not.toHaveBeenCalled();
    expect(f.provider).not.toHaveBeenCalled();
  });

  it.each([
    [899_999, 429], [900_000, 200],
  ])('applies the 15-minute window to a stored click %i ms ago', async (ageMs, status) => {
    const now = Date.parse('2026-03-29T01:05:00Z'); // The preceding 15 minutes cross the Rome DST jump.
    f.query.mockResolvedValue([{ epochMs: now }]);
    f.findFirst.mockImplementation(async ({ where }) => now - ageMs > where.createdAt.gt.getTime() ? { id: 'previous' } : null);
    expect((await POST(request())).status).toBe(status);
    expect(f.provider).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    if (status === 200) expect(f.create.mock.calls[0][0].data.createdAt).toEqual(new Date(now));
  });

  it('does not dispatch if the serialization row is unavailable', async () => {
    f.query.mockReset().mockResolvedValueOnce([]);
    expect((await POST(request())).status).toBe(403);
    expect(f.provider).not.toHaveBeenCalled();
  });

  it('preserves the original SMTP action outside the demo', async () => {
    for (const name of Object.keys(demo)) vi.stubEnv(name, undefined);
    vi.stubEnv('DATABASE_URL', 'postgresql://fixture@localhost/ordinary_fixture');
    expect(await (await POST(request({ key: null, origin: null }))).json()).toEqual({ sent: true, outcome: 'LEGACY' });
    expect(f.legacy).toHaveBeenCalledTimes(1);
    expect(f.provider).not.toHaveBeenCalled();
  });
});
