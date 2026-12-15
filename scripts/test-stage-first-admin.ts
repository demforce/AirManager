// Standalone integration check for the isolated lab documented in the runbook.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertDemoOperator } from '../src/server/db/demo-operator-identity';
import { prisma } from '../src/server/db/prisma';
import { getPerson, listPeople, updatePerson } from '../src/server/services/people.service';
import { listPeopleQuerySchema } from '../src/lib/schemas/people';
import { createUserCore, updateUser } from '../src/server/services/users.service';
import { enqueueCredential } from '../src/server/services/credential-mail.service';
import { bootstrapFirstStageAdmin } from '../src/server/services/bootstrap-email-admin';

async function main() {
  const lab = process.env.R;
  assert.ok(lab && lab.startsWith('/dev/shm/airmanager-ops-audit-'));
  const target = {
    readyState: 'READY' as const,
    projectId: 'prj_qasynthonly',
    deploymentId: 'dpl_opsfixture',
    origin: 'https://qa-access-immutable.vercel.app',
  };
  assert.equal(process.env.VERCEL_PROJECT_ID, target.projectId);
  assert.equal(process.env.VERCEL_DEPLOYMENT_ID, target.deploymentId);
  assert.equal(process.env.VERCEL_URL, new URL(target.origin).hostname);
  assert.equal(process.env.AIRMANAGER_DEMO_NEON_HOST, 'ep-secondary-qa.eu-central-1.aws.neon.tech');
  assert.match(process.env.NODE_OPTIONS ?? '', /mirror-network\.cjs/);
  const mailbox = await readFile(join(lab, 'fixture-mailbox'), 'utf8');
  const key = await readFile(join(lab, 'fixture-provider-key'), 'utf8');
  assert.ok(/^qa[0-9a-f]{28}@gmail\.com$/.test(mailbox) && mailbox === process.env.AIRMANAGER_DEMO_MAIL_TO);
  assert.ok(/^re_[0-9a-f]{40}$/.test(key) && key === process.env.AIRMANAGER_DEMO_RESEND_API_KEY);
  const captures = () => readdir(join(lab, 'fake')).then(files => files.filter(file => file.endsWith('.json')));
  await prisma.$transaction(async tx => {
    const peer = await tx.$queryRaw<{ local: boolean }[]>`SELECT COALESCE(inet_server_addr() IN ('127.0.0.1'::inet, '::1'::inet), false) AS local`;
    assert.equal(peer[0]?.local, true);
    await assertDemoOperator(tx, 'airmanager_email_stage');
  });
  if (process.argv[2] === '--after-login') {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: 'stage:first-admin' }, include: { emailVerification: true } });
    assert.ok(user.email === mailbox && user.passwordHash && user.emailVerification?.verifiedAt);
    const before = (await captures()).length;
    assert.equal(await bootstrapFirstStageAdmin(target), 'ready');
    const actor = { userId: user.id, personId: user.personId, roles: user.roles };
    const historical = 'historical@fixture.invalid';
    const person = user.personId ? await prisma.person.findUniqueOrThrow({ where: { id: user.personId } }) :
      await prisma.person.create({ data: { firstName: 'Stage', lastName: 'Fixture', email: historical } });
    if (!user.personId) await updateUser(actor, user.id, { personId: person.id });
    const detail = await getPerson(actor, person.id);
    assert.ok(detail.email === mailbox && detail.emailReadOnly, 'linked person canonical address');
    const search = (q: string) => listPeople(actor, listPeopleQuerySchema.parse({ q }));
    assert.equal((await search(mailbox)).total, 1);
    assert.equal((await search(historical)).total, 0);
    await assert.rejects(updatePerson(actor, person.id, { email: 'separate@fixture.invalid' }), /cannot be edited/);
    const raw = await prisma.person.findUniqueOrThrow({ where: { id: person.id } });
    assert.equal(raw.email, historical);
    assert.equal((await captures()).length, before);
    console.log('Completed seed reread is idempotent. Linked Person shows and searches the one registered email, separate address refused.');
    return;
  }
  assert.equal((await captures()).length, 0);
  assert.equal(await prisma.user.count(), 0);
  for (const other of [
    { ...target, projectId: 'another' },
    { ...target, deploymentId: 'dpl_other' },
    { ...target, origin: 'https://other.invalid' },
  ]) {
    await assert.rejects(bootstrapFirstStageAdmin(other), /target/i);
  }
  assert.equal(await prisma.user.count(), 0);
  await assert.rejects(bootstrapFirstStageAdmin({ ...target, readyState: 'BUILDING' as 'READY' }), /target/i);
  const other = await prisma.user.create({ data: { email: 'other@fixture.invalid', roles: ['PILOT'] } });
  await assert.rejects(bootstrapFirstStageAdmin(target), /empty/i);
  assert.equal(await prisma.credentialMail.count(), 0);
  await prisma.user.delete({ where: { id: other.id } });

  // The normal account path still creates a seven-day invitation. It never
  // inherits the first-account exception merely by sharing the configured email.
  const rollback = new Error('End of disposable fixture');
  await assert.rejects(prisma.$transaction(async tx => {
    const { user, inviteId } = await createUserCore(tx, { email: mailbox, roles: ['ADMIN'], locale: 'it' });
    assert.ok(inviteId);
    const invite = await tx.credentialMail.findUniqueOrThrow({ where: { id: inviteId } });
    assert.equal(invite.purpose, 'VERIFY_EMAIL');
    assert.equal(+invite.expiresAt - +invite.createdAt, 7 * 86_400_000);
    assert.equal(await enqueueCredential(tx, user.id, 'LOGIN_LINK', undefined, mailbox), null);
    throw rollback;
  }), error => error === rollback);
  const results = await Promise.all([bootstrapFirstStageAdmin(target), bootstrapFirstStageAdmin(target)]);
  assert.deepEqual(results.sort(), ['created', 'prepared']);
  assert.equal(await bootstrapFirstStageAdmin(target), 'prepared');
  assert.equal(await prisma.user.count(), 1);
  const user = await prisma.user.findFirstOrThrow({ include: { emailVerification: true } });
  assert.deepEqual(user.roles, ['ADMIN']);
  assert.equal(user.passwordHash, null);
  assert.ok(user.email === mailbox && user.emailVerification?.email === mailbox);
  assert.equal(user.emailVerification.verifiedAt, null);
  assert.equal(user.isActive, true);
  assert.equal(await prisma.credentialMail.count(), 0);
  assert.equal(await prisma.authToken.count(), 0);
  assert.equal(await prisma.mailAttempt.count(), 0);
  assert.equal((await captures()).length, 0);
  console.log('Concurrent seeds created exactly one active unverified admin. Zero tokens, intents, attempts or provider calls.');
}

main().catch(error => {
  console.error('Stage job fixture failed', error.name,
    error.message === 'linked person canonical address' ? 'linked person canonical address' : '');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
