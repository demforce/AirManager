// One-time synthetic fixture for the closed password-only Preview; never called by build, seed or the app.
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Role } from '../src/generated/prisma/client';
import { acceptableAdminPassword } from '../src/server/auth/admin-password-policy';
import { hashPassword } from '../src/server/auth/password';

const roles: Role[] = ['ADMIN', 'STUDENT', 'STUDENT'];

export async function bootstrapFixture(db: PrismaClient, settings: NodeJS.ProcessEnv) {
  const accounts: unknown = JSON.parse(settings.DEMO_BOOTSTRAP_ACCOUNTS ?? 'null');
  if (!Array.isArray(accounts) || accounts.length !== roles.length)
    throw new Error('Three synthetic accounts are required.');
  const hashes: { role: Role; email: string; passwordHash: string }[] = [];
  const passwords = new Set<string>();
  const emails = new Set<string>();
  for (const [index, entry] of accounts.entries()) {
    const email = entry?.email;
    const password = entry?.password;
    if (typeof email !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,62}@[a-z0-9-]{1,63}\.invalid$/.test(email) ||
        emails.has(email) || typeof password !== 'string' || passwords.has(password) || !acceptableAdminPassword(password, email))
      throw new Error('Three distinct synthetic addresses and strong passwords are required.');
    passwords.add(password);
    emails.add(email);
    hashes.push({ role: roles[index], email, passwordHash: await hashPassword(password) });
  }
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(928119, 1)`;
    const identity = await tx.$queryRaw<{ db: string; role: string; marker: string | null; elevated: boolean }[]>`
      SELECT current_database() AS db, current_user::text AS role,
        shobj_description(oid, 'pg_database') AS marker,
        (has_database_privilege(current_database(), 'CREATE') OR has_schema_privilege('public', 'CREATE')
         OR has_table_privilege('"_prisma_migrations"', 'INSERT,UPDATE,DELETE,TRUNCATE')
         OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolcreaterole OR rolcreatedb)))
        AS elevated FROM pg_database WHERE datname = current_database()`;
    if (identity[0]?.db !== 'airmanager_demo' || identity[0].role !== 'airmanager_demo_app' ||
        identity[0].elevated || identity[0].marker !== 'AirManager private demo synthetic only')
      throw new Error('Disposable database identity or operator marker mismatch.');
    if (await tx.user.count() || await tx.person.count()) throw new Error('The fixture requires empty user and person tables.');
    // The demo does not run the ordinary seed. Respect an existing category's active state.
    await tx.cashCategory.upsert({ where: { name: 'Ricariche' }, create: { name: 'Ricariche' }, update: {} });
    for (const [index, { role, email, passwordHash }] of hashes.entries()) {
      await tx.user.create({ data: {
        email, passwordHash, roles: [role], isActive: true,
        person: { create: { firstName: 'Demo', lastName: String(index + 1), email } },
      } });
    }
  });
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== '--apply' || process.env.VERCEL || process.env.AIRMANAGER_DEMO_MAIL_DISABLED !== '1'
    || process.env.AIRMANAGER_EMAIL_TRIAL === '1')
    throw new Error('Closed demo operator invocation required.');
  // Validate this operator's connection independently. The deployment metadata is checked only in the actual Preview build.
  const { checkDemoDatabase } = await import('./private-demo-preflight.mjs');
  if (checkDemoDatabase(process.env).length) throw new Error('Invalid pinned demo runtime connection.');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 }) });
  try { await bootstrapFixture(db, process.env); }
  finally { await db.$disconnect(); }
  console.log('Three synthetic demo accounts prepared.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Private demo bootstrap refused or unavailable. No credentials logged.'); process.exitCode = 1; });
}
