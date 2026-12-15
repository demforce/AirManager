import { demoDatabase, emailStageDatabase, referencesPrivateDatabase } from './private-demo-database.mjs';

// This branch is dedicated to the closed Preview. Missing project pins fail closed on Vercel.
export function isHostedDemo(vars) {
  return Boolean(vars.VERCEL || vars.VERCEL_ENV || vars.VERCEL_URL || vars.VERCEL_PROJECT_ID || vars.AIRMANAGER_DEMO_PROJECT_ID);
}

export function privateDemoMailDisabled() {
  if (isHostedDemo(process.env) || process.env.AIRMANAGER_DEMO_MAIL_DISABLED === '1') return true;
  if (process.env.AIRMANAGER_DEMO_ACCESS_TRANSPORT !== undefined && process.env.AIRMANAGER_DEMO_ACCESS_TRANSPORT !== '0') return true;
  return referencesPrivateDatabase(process.env, demoDatabase) || referencesPrivateDatabase(process.env, emailStageDatabase);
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
