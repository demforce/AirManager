// Offline build preflight for the closed Preview. Never contact a provider or print environment values.
import { pathToFileURL } from 'node:url';
import { readResendAccessConfig, resendAccessSelected } from '../src/lib/resend-access.mjs';
import { previewBuildProfile, stageRuntimeReady } from '../src/lib/private-preview-profile.mjs';
import { checkDemoDatabase } from '../src/lib/private-demo-database.mjs';
export { checkDemoDatabase };
import { readPdfStationery } from '../src/lib/pdf-stationery.mjs';
import { privatePreviewOrigin } from '../src/lib/private-demo.mjs';

export function checkPrivatePreview(env, { emailStageOnly = false, githubDevelop = false } = {}) {
  const failures = [];
  // A push to the original branch can also have an associated PR. Its number is not proof of origin.
  if (githubDevelop && (!emailStageOnly || env.VERCEL_TARGET_ENV !== 'preview' ||
      env.VERCEL_GIT_PROVIDER !== 'github' || env.VERCEL_GIT_REPO_ID !== '1289172179' ||
      env.VERCEL_GIT_REPO_OWNER !== 'demforce' || env.VERCEL_GIT_REPO_SLUG !== 'AirManager' ||
      env.VERCEL_GIT_COMMIT_REF !== 'develop' || !/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA) ||
      env.VERCEL_GIT_COMMIT_SHA === '0'.repeat(40)))
    failures.push('Expected a GitHub develop build for the isolated Preview.');
  if (env.VERCEL_ENV !== 'preview' || !env.AIRMANAGER_DEMO_PROJECT_ID || env.VERCEL_PROJECT_ID !== env.AIRMANAGER_DEMO_PROJECT_ID)
    failures.push('Expected the dedicated Vercel Preview project.');
  if (env.AIRMANAGER_DEMO_MAIL_DISABLED !== '1' || ![undefined, '0'].includes(env.AIRMANAGER_EMAIL_TRIAL) || env.TEST_DATABASE_URL)
    failures.push('Closed Preview requires disabled SMTP and email trial, without a test database override.');
  if (![undefined, '0'].includes(env.AIRMANAGER_EMAIL_ACCESS) || env.AIRMANAGER_ACCESS_MAILBOX !== undefined
    || env.AIRMANAGER_ACCESS_TEST_MAILBOXES !== undefined)
    failures.push('Email access and its local configuration are unavailable on this Preview.');
  if (resendAccessSelected(env) && !readResendAccessConfig(env)) failures.push('Invalid protected access transport configuration.');
  const emailStage = previewBuildProfile(env) === 'email-stage';
  if (emailStageOnly) {
    if (!['0', 'resend-staging'].includes(env.AIRMANAGER_DEMO_ACCESS_TRANSPORT))
      failures.push('Select the access transport or explicitly pause it for the stage build.');
    try {
      readPdfStationery(env.AIRMANAGER_PDF_STATIONERY_JSON ?? '', '');
    } catch {
      failures.push('Stage PDF stationery is missing or invalid.');
    }
  }
  if (emailStageOnly && !emailStage) failures.push('Build requires the isolated email Preview.');
  if (emailStage && !stageRuntimeReady(env)) failures.push('Isolated email Preview requires its own session key and restricted configuration.');
  if (!emailStage && (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32 || env.AUTH_SECRET === 'replace-with-a-random-32-byte-secret'))
    failures.push('A dedicated session secret is required.');
  if (['SEED_ADMIN_PASSWORD', 'JOBS_SECRET', 'DEMO_BOOTSTRAP_ACCOUNTS', 'DIRECT_URL'].some(key => env[key]))
    failures.push('Seed and scheduled jobs credentials do not belong in the closed Preview.');

  if (!privatePreviewOrigin(env))
    failures.push('Use the protected HTTPS Preview origin supplied by this project.');
  // Rollback may disable the transport while keeping the isolated database attached.
  return failures.concat(checkDemoDatabase(env, emailStage));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = checkPrivatePreview(process.env, {
    emailStageOnly: process.argv.includes('--email-stage'),
    githubDevelop: process.argv.includes('--github-develop'),
  });
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else console.log('Closed Preview configuration accepted. Provider privacy, database identity and email latency still require independent verification.');
}
