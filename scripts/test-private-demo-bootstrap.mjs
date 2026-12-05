// Manual integration test for a fresh, marked, loopback-only PostgreSQL database with migrated schema.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { verifyPassword } from '../src/server/auth/password.ts';
import { bootstrapFixture } from './private-demo-bootstrap.ts';

test('three independent synthetic principals, one successful bootstrap, no mail or automatic verification', async () => {
  const url = URL.parse(process.env.TEST_DATABASE_URL ?? '');
  assert.ok(url && process.env.NODE_ENV === 'test' && process.env.TEST_DATABASE_URL === process.env.DATABASE_URL &&
    url.protocol === 'postgresql:' && url.hostname === '127.0.0.1' && url.port && url.port !== '5432' &&
    !url.search && url.pathname === '/airmanager_demo' && url.username === 'airmanager_demo_app' &&
    !Object.keys(process.env).some(key => /^PG[A-Z]+$/.test(key)), 'Dedicated local fixture required.');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
  const generate = () => randomBytes(32).toString('base64url');
  const entries = [1, 2, 3].map(i => ({ email: 'fixture' + i + '@qa.invalid', password: generate() }));
  const vars = { DEMO_BOOTSTRAP_ACCOUNTS: JSON.stringify(entries) };
  try {
    await assert.rejects(bootstrapFixture(db, { DEMO_BOOTSTRAP_ACCOUNTS: JSON.stringify([entries[0], entries[0], entries[2]]) }), /distinct/);
    assert.equal(await db.user.count(), 0);
    // Run on clean installations and on installations with an operator-configured category.
    const priorCategory = await db.cashCategory.findUnique({ where: { name: 'Ricariche' } });
    const results = await Promise.allSettled([bootstrapFixture(db, vars), bootstrapFixture(db, vars)]);
    assert.deepEqual(results.map(x => x.status).sort(), ['fulfilled', 'rejected']);
    const category = await db.cashCategory.findUniqueOrThrow({ where: { name: 'Ricariche' } });
    assert.equal(category.isActive, priorCategory?.isActive ?? true);
    if (priorCategory) assert.equal(category.id, priorCategory.id);
    const accounts = await db.user.findMany({ orderBy: { email: 'asc' }, include: { emailVerification: true } });
    assert.deepEqual(accounts.map(u => u.roles), [['ADMIN'], ['STUDENT'], ['STUDENT']]);
    assert.ok(accounts.every(u => u.isActive && !u.emailVerification));
    for (const [index, { password }] of entries.entries()) {
      assert.equal(await verifyPassword(accounts[index].passwordHash, password), true);
    }
    await db.cashCategory.update({ where: { id: category.id }, data: { isActive: false } });
    await assert.rejects(bootstrapFixture(db, vars), /empty/);
    assert.equal((await db.cashCategory.findUniqueOrThrow({ where: { id: category.id } })).isActive, false);
    assert.equal(await db.user.count(), 3);
    assert.equal(await db.credentialMail.count(), 0);
  } finally {
    await db.$disconnect();
  }
});
