// Run only after replaying the migrations on a fresh local airmanager_test.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prisma } from '@/server/db/prisma';
import { getMailSender } from '@/server/adapters/mail';
import { runQuarterHourTasks } from '@/server/services/quarter-hour-work';
import { runExpiryAlertsJob } from '@/server/services/expiry-alerts.service';

test('operational tick, 201 expiries, concurrent claims and Europe/Rome dates at both DST changes', async t => {
  const db = new URL(process.env.DATABASE_URL ?? '');
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(db.hostname, '127.0.0.1');
  assert.ok(db.port && db.port !== '5432' && !db.search && db.pathname === '/airmanager_test');
  assert.ok(!['PGHOSTADDR','PGHOST','PGSERVICE','PGOPTIONS','VERCEL'].some(k => process.env[k]));
  const [local] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT inet_server_addr() = '127.0.0.1' AND current_database() = 'airmanager_test' AS ok`;
  assert.equal(local.ok, true);
  assert.equal(await prisma.user.count(), 0);
  t.after(() => prisma.$disconnect());
  const admin = await prisma.user.create({ data: { email: 'ops@fixture.invalid', roles: ['ADMIN'] } });
  const type = await prisma.expiryType.create({ data: { name: 'Tick QA', scope: 'ALL' } });
  const people = Array.from({ length: 201 }, (_, i) => ({ id: 'tick-person-' + i, firstName: 'Synthetic', lastName: String(i), email: 'holder-' + i + '@fixture.invalid' }));
  await prisma.person.createMany({ data: people });
  const observed: string[] = [];
  t.mock.method(getMailSender(), 'send', async (message: { to: string; onSubmit?: () => void }) => {
    assert.match(message.to, /@fixture\.invalid$/);
    observed.push(message.to);
    message.onSubmit?.();
  });
  // On March 29 22:10Z Rome is already March 30. The UTC cutoff would omit these entries.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-29T22:10:00Z') });
  await prisma.expiry.createMany({ data: people.map(person => ({ personId: person.id, actorUserId: admin.id,
    expiryTypeId: type.id, expiresAt: new Date('2026-05-29T00:00:00Z') })) });
  const jobs = { expiries: runExpiryAlertsJob };
  const first = await runQuarterHourTasks(jobs);
  assert.equal(first.expiry.result?.holderEmailsSent, 200);
  assert.equal(first.expiry.result?.digestEmailsSent, 1);
  assert.equal(first.expiry.result?.remaining, 1);
  const tail = await Promise.all([runQuarterHourTasks(jobs), runQuarterHourTasks(jobs)]);
  assert.equal(tail.reduce((n, r) => n + (r.expiry.result?.holderEmailsSent ?? 0), 0), 1);
  assert.equal(tail.reduce((n, r) => n + (r.expiry.result?.digestEmailsSent ?? 0), 0), 1);
  assert.equal(new Set(observed.filter(s => s.startsWith('holder-'))).size, 201);
  assert.equal((await runQuarterHourTasks(jobs)).expiry.result?.candidates, 0);
  // Install a new cycle on the synthetic dataset; October 25 22:30Z is still October 25 in Rome.
  await prisma.expiry.deleteMany({ where: { expiryTypeId: type.id } });
  await prisma.expiry.create({ data: { personId: people[0].id, actorUserId: admin.id, expiryTypeId: type.id,
    expiresAt: new Date('2026-12-25T00:00:00Z') } });
  t.mock.timers.setTime(Date.parse('2026-10-25T22:30:00Z'));
  assert.equal((await runQuarterHourTasks(jobs)).expiry.result?.candidates, 0);
  t.mock.timers.setTime(Date.parse('2026-10-25T23:10:00Z'));
  assert.equal((await runQuarterHourTasks(jobs)).expiry.result?.holderEmailsSent, 1);
});
