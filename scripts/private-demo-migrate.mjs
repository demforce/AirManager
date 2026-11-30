// Operator entry point for the pinned synthetic database. Never run by install or build.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const appRole = 'airmanager_demo_app';
const marker = 'AirManager private demo synthetic only';
const sequences = ['Expiry_notificationCycle_seq', 'CredentialMail_generation_seq', 'MailAttempt_sequence_seq'];

export function directUrl(env) {
  const host = env.AIRMANAGER_DEMO_NEON_HOST ?? '';
  if (!/^ep-[a-z0-9-]+\.(?:[a-z0-9-]+\.)*eu-central-1\.aws\.neon\.tech$/.test(host) || host.split('.')[0].endsWith('-pooler'))
    throw new Error('Invalid endpoint pin');
  const u = new URL(env.DATABASE_URL);
  if (u.protocol !== 'postgresql:' || u.hostname !== host || (u.port && u.port !== '5432') ||
      u.pathname !== '/airmanager_demo' || !u.username || u.username === appRole || !u.password || u.hash ||
      u.searchParams.getAll('sslmode').join() !== 'verify-full' ||
      [...u.searchParams].some(([k,v]) => k !== 'sslmode' && !(k === 'channel_binding' && v === 'require')) ||
      Object.keys(env).some(k => /^PG[A-Z]/.test(k) && env[k]) || env.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    throw new Error('Invalid owner connection');
  return u.href;
}

function requireCondition(ok, reason) {
  if (!ok) throw new Error(reason);
}

async function checkLedger(client) {
  const dir = 'prisma/migrations';
  const names = readdirSync(dir, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort();
  const { rows } = await client.query('SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count FROM public."_prisma_migrations" ORDER BY migration_name COLLATE "C"');
  requireCondition(names.length === 73 && rows.length === names.length, 'Unexpected migration count');
  names.forEach((name, i) => {
    const digest = createHash('sha256').update(readFileSync(dir + '/' + name + '/migration.sql')).digest('hex');
    const row = rows[i];
    requireCondition(row.migration_name === name && row.checksum === digest && row.finished_at &&
      !row.rolled_back_at && row.applied_steps_count === 1, 'Unexpected migration ledger');
  });
}

export async function prepareMarkedDatabase(db, migrate) {
  // The client is a single connection. Its session lock is released when the caller closes it.
  await db.query('SET search_path TO pg_catalog, public');
  const { rows: [id] } = await db.query(`SELECT current_database() AS name, current_user = pg_get_userbyid(datdba) AS owner,
    shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`);
  requireCondition(id?.name === 'airmanager_demo' && id.marker === marker && id.owner, 'Wrong database, marker or owner');
  const {rows:[role]} = await db.query(`SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
    OR has_database_privilege(oid,current_database(),'CREATE') OR has_schema_privilege(oid,'public','CREATE')
    OR EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)) AND rolcanlogin AS limited
    FROM pg_roles r WHERE rolname=$1`, [appRole]);
  requireCondition(role?.limited, 'Runtime role is absent or elevated');
  const {rows:[lock]} = await db.query('SELECT pg_try_advisory_lock(928119,2) AS acquired');
  requireCondition(lock.acquired, 'Another initialization is in progress');
  const {rows:[state]} = await db.query(`SELECT to_regclass('public."_prisma_migrations"') IS NOT NULL AS ledger,
    EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace) OR
    EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace) OR
    EXISTS (SELECT FROM pg_type WHERE typnamespace='public'::regnamespace) AS occupied`);
  if (state.ledger) await checkLedger(db);
  else requireCondition(!state.occupied, 'Database is not empty');
  migrate();
  await checkLedger(db);

  // This exact source tree uses unremapped Prisma model/table names and these three sequences.
  const tables = [...readFileSync('prisma/schema.prisma','utf8').matchAll(/^model (\w+) \{/gm)].map(m => m[1]);
  const objects = names => names.map(n => 'public."' + n + '"').join(', ');
  await db.query('BEGIN');
  try {
    await db.query('GRANT USAGE ON SCHEMA public TO airmanager_demo_app');
    await db.query('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ' + objects(tables) + ' TO airmanager_demo_app');
    await db.query('GRANT USAGE, SELECT ON SEQUENCE ' + objects(sequences) + ' TO airmanager_demo_app');
    await db.query('REVOKE ALL ON TABLE public."_prisma_migrations" FROM airmanager_demo_app');
    const {rows:[access]} = await db.query(`SELECT has_table_privilege($1,'public."_prisma_migrations"','INSERT,UPDATE,DELETE,TRUNCATE') AS writable`, [appRole]);
    requireCondition(!access.writable, 'Runtime role can still modify the ledger');
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const url = directUrl(process.env);
  const db = new pg.Client({connectionString:url, connectionTimeoutMillis:10000});
  try {
    await db.connect();
    await prepareMarkedDatabase(db, () => {
      const opts = {env:{PATH:process.env.PATH, HOME:process.env.HOME, DATABASE_URL:url}, stdio:'ignore', timeout:180000};
      execFileSync('node_modules/.bin/prisma', ['migrate','deploy'], opts);
      execFileSync('node_modules/.bin/prisma', ['migrate','status'], opts);
    });
  } finally { await db.end(); }
  console.log('Verified 73 migrations and runtime grants on the marked demo database.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  main().catch(() => { console.error('Demo migration or privilege check failed. Check the destination and ledger before retrying.'); process.exitCode=1; });
