// Synthetic PostgreSQL integration. Inject a loopback client before loading the stage
// configuration and a fake HTTP transport before calling any application service.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

test('single-recipient stage tick, isolated PostgreSQL, provider mock', async t => {
  const local = new URL(process.env.DATABASE_URL ?? '');
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(local.hostname, '127.0.0.1');
  assert.equal(local.username, 'airmanager_email_stage_app');
  assert.ok(local.port && local.port !== '5432' && !local.search && local.pathname === '/airmanager_email_stage');
  assert.ok(!['PGHOSTADDR','PGHOST','PGSERVICE','PGOPTIONS','VERCEL','AIRMANAGER_DEMO_RESEND_API_KEY'].some(k => process.env[k]));
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: local.href, max: 2 }) });
  t.after(() => prisma.$disconnect());
  const [localDb] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT inet_server_addr() = '127.0.0.1' AND
    current_database() = 'airmanager_email_stage' AND current_user = 'airmanager_email_stage_app' AS ok`;
  assert.equal(localDb.ok, true);
  assert.equal(await prisma.user.count(), 0, 'Start with empty synthetic database.');
  (globalThis as typeof globalThis & { prisma: PrismaClient }).prisma = prisma;
  const host = 'qa-quarter-hour-synthetic.vercel.app';
  const target = { projectId: 'prj_tick_fixture', deploymentId: 'dpl_tick_fixture', origin: 'https://' + host };
  const mailbox = 'qa' + randomBytes(16).toString('hex') + '@gmail.com';
  const previous = { ...process.env };
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in previous)) delete process.env[k]; Object.assign(process.env, previous); });
  Object.assign(process.env, {
    VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_TARGET_ENV: 'preview', VERCEL_URL: host,
    VERCEL_PROJECT_PRODUCTION_URL: 'qa-quarter-hour-prod.vercel.app', VERCEL_PROJECT_ID: target.projectId,
    AIRMANAGER_EMAIL_STAGE_PROJECT_ID: target.projectId, AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN: 'mail.fixture.test',
    VERCEL_DEPLOYMENT_ID: target.deploymentId, AIRMANAGER_DEMO_PROJECT_ID: target.projectId,
    AIRMANAGER_DEMO_MAIL_DISABLED: '1', AIRMANAGER_DEMO_ACCESS_TRANSPORT: 'resend-staging',
    AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: randomBytes(32).toString('hex'), AIRMANAGER_DEMO_MAIL_TO: mailbox,
    AIRMANAGER_DEMO_RESEND_API_KEY: 're_' + randomBytes(32).toString('hex'),
    AIRMANAGER_DEMO_NEON_HOST: 'ep-tick-fixture.eu-central-1.aws.neon.tech', DATABASE_POOL_MAX: '2',
    DATABASE_URL: 'postgresql://airmanager_email_stage_app:fixture@ep-tick-fixture-pooler.eu-central-1.aws.neon.tech/airmanager_email_stage?sslmode=verify-full',
  });
  let response: 'accept' | 'limit' | 'lost' = 'limit';
  let captures = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.deepEqual(JSON.parse(String(init.body)).to, [mailbox]);
    captures++;
    if (response === 'lost') throw new Error('Synthetic uncertain handoff');
    return Response.json(response === 'limit' ? { name: 'rate_limit_exceeded' } : { id: 'fixture' },
      { status: response === 'limit' ? 429 : 200 });
  });
  const { enqueueCredential, databaseNow } = await import('@/server/services/credential-mail.service');
  const { attemptIssuedAccessMail } = await import('@/server/services/immediate-access-mail');
  const { runQuarterHourTick } = await import('@/server/services/quarter-hour-tick');
  const { beginHandoff, reserveMail, DEFAULT_SCAN_MS } = await import('@/server/services/credential-mail-worker');
  const { assertDemoOperator } = await import('@/server/db/demo-operator-identity');
  await assertDemoOperator(prisma, 'airmanager_email_stage');
  const actor = await prisma.user.create({ data: { email: mailbox, roles: ['ADMIN'], emailVerification: { create: { email: mailbox } } } });
  const other = await prisma.user.create({ data: { email: 'other@fixture.invalid', roles: ['PILOT'] } });
  const invite = await prisma.$transaction(tx => enqueueCredential(tx, actor.id, 'VERIFY_EMAIL', undefined, mailbox, true));
  assert.ok(invite);
  await attemptIssuedAccessMail(invite.id);
  const intent = await prisma.credentialMail.findUniqueOrThrow({ where: { id: invite.id } });
  assert.equal(captures, 1);
  assert.equal(intent.reason, 'TEMPORARY'); assert.equal(intent.attempts, 1);
  await prisma.credentialMail.update({ where: { id: invite.id }, data: { nextAt: new Date(0) } });
  const now = await databaseNow(prisma);
  const negative = async (data: { purpose?: 'VERIFY_EMAIL' | 'LOGIN_LINK' | 'PASSWORD_RESET'; userId?: string;
    attempts?: number; state?: string; expiresAt?: Date; nextAt?: Date; revokedAt?: Date }, origin = 'ACCESS_HTTPS', phase = 'FINAL') => {
    const row = await prisma.credentialMail.create({ data: { userId: actor.id, purpose: 'LOGIN_LINK', state: 'QUEUED',
      attempts: 1, reason: 'TEMPORARY', nextAt: new Date(0), expiresAt: new Date(+now + 600_000), ...data } });
    if (row.attempts) await prisma.mailAttempt.create({ data: { intentId: row.id, origin, config: 1, number: row.attempts,
      phase, outcome: row.state === 'UNCERTAIN' ? 'UNCERTAIN' : 'TEMPORARY', finishedAt: now,
      startedAt: new Date(+now - 300_000), leaseUntil: now } });
    return row.id;
  };
  const untouched = await Promise.all([
    negative({ attempts: 0 }), negative({ state: 'UNCERTAIN' }), negative({ expiresAt: new Date(+now - 1) }),
    negative({ expiresAt: new Date(+now + 110_000) }), negative({ attempts: 3 }),
    negative({ revokedAt: now }), negative({ nextAt: new Date(+now + 600_000) }),
    negative({ purpose: 'PASSWORD_RESET' }), negative({ userId: other.id }), negative({}, 'CREDENTIAL'), negative({}, 'ACCESS_HTTPS', 'CONFIG'),
  ]);
  const negativeSnapshot = () => prisma.credentialMail.findMany({ where: { id: { in: untouched } },
    orderBy: { id: 'asc' }, select: { id: true, state: true, attempts: true, attemptId: true, observedAt: true, tokenId: true } });
  const unchanged = await negativeSnapshot();
  assert.equal((await runQuarterHourTick(target, now)).status, 'disabled');
  process.env.AIRMANAGER_SCHEDULE_MODE = 'stage-retry';
  assert.equal((await runQuarterHourTick(target, now)).status, 'disabled');
  const pin = await prisma.appSetting.create({ data: { key: 'ops.schedule.target', value: JSON.stringify(target) } });
  for (const wrong of [{ ...target, projectId: 'other' }, { ...target, deploymentId: 'other' }, { ...target, origin: 'https://other.invalid' }]) {
    assert.equal((await runQuarterHourTick(wrong, now)).status, 'disabled');
  }
  await prisma.appSetting.update({ where: { id: pin.id }, data: { value: JSON.stringify({ ...target, deploymentId: 'different' }) } });
  assert.equal((await runQuarterHourTick(target, now)).status, 'disabled');
  await prisma.appSetting.update({ where: { id: pin.id }, data: { value: JSON.stringify(target) } });
  assert.equal((await runQuarterHourTick(target, new Date(+now - 31 * 60_000))).status, 'stale');
  assert.equal(await prisma.appSetting.count({ where: { key: 'ops.schedule.slot' } }), 0);
  assert.equal(captures, 1);
  // A crash after a genuine rejection but before the next handoff releases its
  // unopened lease. An abandoned HANDOFF is uncertain and cannot be replayed.
  const crashed = await reserveMail(false, DEFAULT_SCAN_MS, invite.id);
  assert.ok(crashed);
  await prisma.mailAttempt.update({ where: { id: crashed.id }, data: { leaseUntil: new Date(0) } });
  const accepted = await prisma.credentialMail.create({ data: { purpose: 'VERIFY_EMAIL', userId: actor.id, expiresAt: intent.expiresAt } });
  const abandoned = await reserveMail(false, DEFAULT_SCAN_MS, accepted.id);
  assert.ok(abandoned && await beginHandoff(abandoned));
  await prisma.mailAttempt.update({ where: { id: abandoned.id }, data: { leaseUntil: new Date(0) } });
  response = 'accept';
  const earlier = new Date(+now - 15 * 60_000);
  const runs = await Promise.all([runQuarterHourTick(target, earlier), runQuarterHourTick(target, earlier)]);
  assert.deepEqual(runs.map(r => r.status).sort(), ['duplicate', 'ran']);
  const ran = runs.find(r => r.status === 'ran');
  assert.deepEqual(ran?.expiry, { status: 'disabled' });
  assert.deepEqual(ran?.retry, { status: 'ran', reservations: 1 });
  assert.equal((await runQuarterHourTick(target, earlier)).status, 'duplicate');
  assert.equal(captures, 2);
  const saved = await prisma.credentialMail.findUniqueOrThrow({ where: { id: invite.id } });
  assert.equal(saved.state, 'ACCEPTED'); assert.equal(saved.attempts, 2);
  assert.equal(+saved.expiresAt, +intent.expiresAt);
  assert.equal((await prisma.credentialMail.findUniqueOrThrow({ where: { id: accepted.id } })).state, 'UNCERTAIN');
  assert.equal(await prisma.sentAlert.count(), 0);
  assert.equal((await prisma.mailChannel.findUniqueOrThrow({ where: { id: 1 } })).heartbeatAt, null);
  assert.deepEqual(await negativeSnapshot(), unchanged);
  // In a fresh slot a temporary login rejection can be recovered only inside its original window.
  await prisma.emailVerification.update({ where: { userId: actor.id }, data: { verifiedAt: now } });
  const login = await prisma.$transaction(tx => enqueueCredential(tx, actor.id, 'LOGIN_LINK', undefined, mailbox));
  assert.ok(login);
  response = 'limit'; await attemptIssuedAccessMail(login.id);
  const loginForm = await prisma.credentialMail.findUniqueOrThrow({ where: { id: login.id } });
  assert.equal(loginForm.reason, 'TEMPORARY');
  await prisma.credentialMail.update({ where: { id: login.id }, data: { nextAt: new Date(0) } });
  response = 'lost';
  const loginRun = await runQuarterHourTick(target, now);
  assert.ok(loginRun.status === 'ran');
  assert.deepEqual(loginRun.retry, { status: 'ran', reservations: 1 });
  const lost = await prisma.credentialMail.findUniqueOrThrow({ where: { id: login.id } });
  assert.equal(lost.state, 'UNCERTAIN');
  assert.equal(+lost.expiresAt, +loginForm.expiresAt);
  assert.equal((await runQuarterHourTick(target, earlier)).status, 'duplicate');
  // Independent new-slot fixture: the prior rejection has turned uncertain.
  await prisma.appSetting.delete({ where: { key: 'ops.schedule.slot' } });
  const afterUncertain = await runQuarterHourTick(target, now);
  assert.ok(afterUncertain.status === 'ran');
  assert.deepEqual(afterUncertain.retry, { status: 'ran', reservations: 0 });
  assert.equal(captures, 4);
});
