// Offline build preflight for the closed Preview. Never contact a provider or print environment values.
import { pathToFileURL } from 'node:url';
import { privatePreviewOrigin } from '../src/lib/private-demo.mjs';

export function checkPrivatePreview(env) {
  const failures = [];
  if (env.VERCEL_ENV !== 'preview' || !env.AIRMANAGER_DEMO_PROJECT_ID || env.VERCEL_PROJECT_ID !== env.AIRMANAGER_DEMO_PROJECT_ID)
    failures.push('Expected the dedicated Vercel Preview project.');
  if (env.AIRMANAGER_DEMO_MAIL_DISABLED !== '1' || ![undefined, '0'].includes(env.AIRMANAGER_EMAIL_TRIAL) || env.TEST_DATABASE_URL)
    failures.push('Closed Preview requires disabled SMTP and email trial, without a test database override.');
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32 || env.AUTH_SECRET === 'replace-with-a-random-32-byte-secret')
    failures.push('A dedicated session secret is required.');
  if (['SEED_ADMIN_PASSWORD', 'JOBS_SECRET', 'DEMO_BOOTSTRAP_ACCOUNTS', 'DIRECT_URL'].some(key => env[key]))
    failures.push('Seed and scheduled jobs credentials do not belong in the closed Preview.');

  if (!privatePreviewOrigin(env))
    failures.push('Use the protected HTTPS Preview origin supplied by this project.');
  return failures.concat(checkDemoDatabase(env));
}

export function checkDemoDatabase(env) {
  const failures = [];
  const db = URL.parse(env.DATABASE_URL ?? '');
  const directHost = env.AIRMANAGER_DEMO_NEON_HOST ?? '';
  const pooled = directHost.replace('.', '-pooler.');
  const validEndpoint = /^ep-[a-z0-9-]+\.(?:[a-z0-9-]+\.)*eu-central-1\.aws\.neon\.tech$/.test(directHost)
    && !directHost.split('.')[0].endsWith('-pooler');
  if (!validEndpoint || !db || !['postgres:', 'postgresql:'].includes(db.protocol) ||
      !db.password || db.username !== 'airmanager_demo_app' || db.pathname !== '/airmanager_demo' ||
      db.hostname !== pooled || db.hash || (db.port && db.port !== '5432') ||
      db.searchParams.getAll('sslmode').length !== 1 || db.searchParams.get('sslmode') !== 'verify-full' ||
      [...db.searchParams].some(([key, value]) => key !== 'sslmode' && !(key === 'channel_binding' && value === 'require')))
    failures.push('Use the pinned Frankfurt pooled endpoint, runtime role, demo database and verified TLS.');
  if (['PGHOST','PGHOSTADDR','PGPORT','PGDATABASE','PGUSER','PGPASSWORD','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGSSLMODE','PGSSLCERT','PGSSLKEY','PGSSLROOTCERT'].some(k => env[k])
      || env.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    failures.push('Remove connection overrides.');
  if (!['1','2'].includes(env.DATABASE_POOL_MAX)) failures.push('Select one or two runtime pool connections.');
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = checkPrivatePreview(process.env);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else console.log('Closed Preview configuration accepted. Provider privacy, database identity and email latency still require independent verification.');
}
