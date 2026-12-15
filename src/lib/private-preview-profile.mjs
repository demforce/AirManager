import { isHostedDemo, privatePreviewOrigin } from './private-demo.mjs';
import { checkDemoDatabase, emailStageDatabase, referencesPrivateDatabase } from './private-demo-database.mjs';

export function resendAccessSelected(vars = process.env) {
  return vars.AIRMANAGER_DEMO_ACCESS_TRANSPORT !== undefined && vars.AIRMANAGER_DEMO_ACCESS_TRANSPORT !== '0';
}

export function previewBuildProfile(vars) {
  if (resendAccessSelected(vars) || referencesPrivateDatabase(vars, emailStageDatabase)) return 'email-stage';
  return isHostedDemo(vars) ? 'ordinary' : 'local';
}

export function stageSessionSecret(vars) {
  const key = vars.AIRMANAGER_EMAIL_STAGE_AUTH_SECRET;
  if (!key || key.length < 32 || key !== key.trim() || key === 'replace-with-a-random-32-byte-secret' ||
      key === vars.AUTH_SECRET || key === vars.NEXTAUTH_SECRET) return null;
  return key;
}

export function stageRuntimeReady(vars) {
  return Boolean(vars.AIRMANAGER_EMAIL_STAGE_PROJECT_ID && vars.AIRMANAGER_EMAIL_STAGE_PROJECT_ID === vars.VERCEL_PROJECT_ID &&
    stageSessionSecret(vars) && vars.VERCEL === '1' && privatePreviewOrigin(vars) === 'https://' + vars.VERCEL_URL &&
    vars.AIRMANAGER_DEMO_MAIL_DISABLED === '1' && [undefined, 'preview'].includes(vars.VERCEL_TARGET_ENV) &&
    [undefined, '0'].includes(vars.AIRMANAGER_EMAIL_TRIAL) && [undefined, '0'].includes(vars.AIRMANAGER_EMAIL_ACCESS) &&
    vars.AIRMANAGER_ACCESS_MAILBOX === undefined && vars.AIRMANAGER_ACCESS_TEST_MAILBOXES === undefined &&
    vars.TEST_DATABASE_URL === undefined && !['SEED_ADMIN_PASSWORD','JOBS_SECRET','DEMO_BOOTSTRAP_ACCOUNTS','DIRECT_URL'].some(k => vars[k]) &&
    !checkDemoDatabase(vars, true).length);
}
