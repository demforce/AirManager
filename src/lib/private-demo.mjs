// This branch is dedicated to the closed Preview. Missing project pins fail closed on Vercel.
export function isHostedDemo(vars) {
  return Boolean(vars.VERCEL || vars.VERCEL_ENV || vars.VERCEL_URL || vars.VERCEL_PROJECT_ID || vars.AIRMANAGER_DEMO_PROJECT_ID);
}

export function privateDemoMailDisabled() {
  if (isHostedDemo(process.env) || process.env.AIRMANAGER_DEMO_MAIL_DISABLED === '1') return true;
  // A separately launched worker sees the DB URL but may lack Vercel's metadata and the web process environment.
  const db = URL.parse(process.env.DATABASE_URL ?? '');
  if (process.env.PGDATABASE === 'airmanager_demo') return true;
  if (!db) return false;
  try {
    if (db.protocol === 'socket:') return db.searchParams.get('db') === 'airmanager_demo';
    const database = decodeURI(db.pathname.slice(1)) || decodeURIComponent(db.username) || process.env.PGUSER;
    return database === 'airmanager_demo';
  } catch {
    return true;
  }
}

// Manual CLI Previews have an immutable host even without an associated Git branch.
export function privatePreviewOrigin(vars) {
  if (!vars.AIRMANAGER_DEMO_PROJECT_ID || vars.VERCEL_PROJECT_ID !== vars.AIRMANAGER_DEMO_PROJECT_ID || vars.VERCEL_ENV !== 'preview') return null;
  const host = vars.AIRMANAGER_DEMO_PREVIEW_HOST ?? vars.VERCEL_URL;
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/.test(host) || !vars.VERCEL_PROJECT_PRODUCTION_URL ||
      host === vars.VERCEL_PROJECT_PRODUCTION_URL || ![vars.VERCEL_URL, vars.VERCEL_BRANCH_URL].includes(host)) return null;
  const origin = 'https://' + host;
  if ([vars.APP_URL, vars.AUTH_URL, vars.NEXTAUTH_URL].some(value => value !== undefined && value !== origin)) return null;
  return origin;
}
