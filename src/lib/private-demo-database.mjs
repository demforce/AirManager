export const demoDatabase = Object.freeze({ name: 'airmanager_demo', role: 'airmanager_demo_app', marker: 'AirManager private demo synthetic only' });
export const emailStageDatabase = Object.freeze({ name: 'airmanager_email_stage', role: 'airmanager_email_stage_app', marker: 'AirManager isolated email acceptance only' });

// The dedicated stage role belongs to only that target. The original role is also used by the loopback SMTP lab.
// Connection validation separately requires the correct name AND role together and the pinned TLS endpoint.
export function referencesPrivateDatabase(env, profile) {
  if (env.PGDATABASE === profile.name || (profile === emailStageDatabase && env.PGUSER === profile.role)) return true;
  const url = URL.parse(env.DATABASE_URL ?? '');
  if (!url) return false;
  try {
    if (profile === emailStageDatabase && decodeURIComponent(url.username) === profile.role) return true;
    const name = url.protocol === 'socket:' ? url.searchParams.get('db')
      : decodeURIComponent(url.pathname.slice(1)) || decodeURIComponent(url.username) || env.PGUSER;
    return name === profile.name;
  } catch { return true; }
}

export function checkDemoDatabase(env, emailStage = false) {
  const profile = emailStage ? emailStageDatabase : demoDatabase;
  const failures = [];
  const db = URL.parse(env.DATABASE_URL ?? '');
  const directHost = env.AIRMANAGER_DEMO_NEON_HOST ?? '';
  const pooled = directHost.replace('.', '-pooler.');
  const validEndpoint = /^ep-[a-z0-9-]+\.(?:[a-z0-9-]+\.)*eu-central-1\.aws\.neon\.tech$/.test(directHost)
    && !directHost.split('.')[0].endsWith('-pooler');
  if (!validEndpoint || !db || !['postgres:', 'postgresql:'].includes(db.protocol) ||
      !db.password || db.username !== profile.role || db.pathname !== '/' + profile.name ||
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
