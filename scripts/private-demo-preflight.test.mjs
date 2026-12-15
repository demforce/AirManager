import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readResendAccessConfig } from '../src/lib/resend-access.mjs';
import { demoDatabase, emailStageDatabase, referencesPrivateDatabase } from '../src/lib/private-demo-database.mjs';
import { checkPrivatePreview } from './private-demo-preflight.mjs';

const host = 'ep-fixture-123.c-2.eu-central-1.aws.neon.tech';
const preview = 'demo-git-fixture-team.vercel.app';
const config = {
  AIRMANAGER_EMAIL_STAGE_PROJECT_ID: 'synthetic-project', AIRMANAGER_DEMO_PROJECT_ID: 'synthetic-project', VERCEL_URL: preview, VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: 'synthetic-project',
  VERCEL_PROJECT_PRODUCTION_URL: 'demo.vercel.app', AIRMANAGER_DEMO_PREVIEW_HOST: preview,
  APP_URL: 'https://' + preview, AUTH_URL: 'https://' + preview, AUTH_SECRET: 'synthetic-only-fixture-repeated-for-length',
  AIRMANAGER_DEMO_MAIL_DISABLED: '1', AIRMANAGER_DEMO_NEON_HOST: host, DATABASE_POOL_MAX: '2',
  DATABASE_URL: 'postgresql://airmanager_demo_app:fixture@' + host.replace('.', '-pooler.') + '/airmanager_demo?sslmode=verify-full',
};
test('accepts a closed Frankfurt pooled Preview fixture without opening a connection', () => {
  assert.deepEqual(checkPrivatePreview(config), []);
});
test('first manual Preview can use the provider-issued immutable host before a URL exists in settings', () => {
  assert.deepEqual(checkPrivatePreview({ ...config, AIRMANAGER_DEMO_PREVIEW_HOST: undefined, APP_URL: undefined, AUTH_URL: undefined }), []);
});
for (const [name, override] of Object.entries({
  production: { VERCEL_ENV: 'production' }, missingPin: { AIRMANAGER_DEMO_PROJECT_ID: undefined }, emptyProjectPin: { AIRMANAGER_DEMO_PROJECT_ID: '' }, otherProject: { VERCEL_PROJECT_ID: 'other' },
  wrongOrigin: { APP_URL: 'https://other.vercel.app' }, authOrigin: { AUTH_URL: 'http://localhost' },
  substitutedOrigin: { AIRMANAGER_DEMO_PREVIEW_HOST: 'other.vercel.app', APP_URL: 'https://other.vercel.app', AUTH_URL: 'https://other.vercel.app' },
  missingProviderMetadata: { VERCEL_PROJECT_PRODUCTION_URL: undefined }, legacyAuthUrl: { NEXTAUTH_URL: 'https://other.vercel.app' },
  productionAlias: { VERCEL_PROJECT_PRODUCTION_URL: preview }, emptyPin: { AIRMANAGER_DEMO_PREVIEW_HOST: '' },
  directConnection: { DATABASE_URL: config.DATABASE_URL.replace('-pooler.', '.') },
  unpinnedDatabase: { AIRMANAGER_DEMO_NEON_HOST: 'ep-other.eu-central-1.aws.neon.tech' },
  user: { DATABASE_URL: config.DATABASE_URL.replace('airmanager_demo_app', 'owner') },
  database: { DATABASE_URL: config.DATABASE_URL.replace('/airmanager_demo?', '/other?') },
  TLS: { DATABASE_URL: config.DATABASE_URL.replace('verify-full', 'disable') },
  addressOverride: { DATABASE_URL: config.DATABASE_URL + '&host=other.invalid' },
  environmentOverride: { PGOPTIONS: 'something' }, bypassTLS: { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  access: { AIRMANAGER_EMAIL_ACCESS: '1' }, accessMailbox: { AIRMANAGER_ACCESS_MAILBOX: 'holder@fixture.invalid' },
  multipleAccess: { AIRMANAGER_ACCESS_TEST_MAILBOXES: 'other@fixture.invalid' },
  trial: { AIRMANAGER_EMAIL_TRIAL: '1' }, sourceOfTests: { TEST_DATABASE_URL: config.DATABASE_URL },
  smtp: { AIRMANAGER_DEMO_MAIL_DISABLED: '0' }, credentials: { SEED_ADMIN_PASSWORD: 'private-fixture' },
  session: { AUTH_SECRET: 'short' }, limit: { DATABASE_POOL_MAX: '10' }, jobs: { JOBS_SECRET: 'fixture' },
})) {
  test('refuses ' + name + ' without returning inputs', () => {
    const errors = checkPrivatePreview({ ...config, ...override });
    assert.ok(errors.length);
    assert.doesNotMatch(errors.join(' '), /fixture|postgresql:|password=|token=/i);
  });
}

const emailDatabase = 'postgresql://airmanager_email_stage_app:fixture@' + host.replace('.', '-pooler.') + '/airmanager_email_stage?sslmode=verify-full';
const stageSecret = 'synthetic-independent-stage-session-secret-for-tests';
const productMail = {
  AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: stageSecret, AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN: 'mail.fixture.test',
  VERCEL: '1', AIRMANAGER_DEMO_ACCESS_TRANSPORT: 'resend-staging',
  AIRMANAGER_DEMO_MAIL_TO: 'fixture@gmail.com', AIRMANAGER_DEMO_RESEND_API_KEY: 're_synthetic',
};
test('staged product delivery requires the dedicated database and role together', () => {
  assert.deepEqual(checkPrivatePreview({ ...config, ...productMail, DATABASE_URL: emailDatabase }), []);
  for (const db of [config.DATABASE_URL, emailDatabase.replace('airmanager_email_stage_app:', 'airmanager_demo_app:'),
    emailDatabase.replace('/airmanager_email_stage?', '/airmanager_demo?')]) {
    assert.ok(checkPrivatePreview({ ...config, ...productMail, DATABASE_URL: db }).length);
  }
});
test('the staged database can roll back its selector while remaining distinct', () => {
  assert.deepEqual(checkPrivatePreview({ ...config, VERCEL: '1', DATABASE_URL: emailDatabase, AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: stageSecret }), []);
  assert.ok(checkPrivatePreview({ ...config, DATABASE_URL: emailDatabase.replace('airmanager_email_stage_app:', 'airmanager_demo_app:') }).length);
});

test('a local disposable SMTP database may still use the original lab role', () => {
  const local = { DATABASE_URL: 'postgresql://airmanager_demo_app:fixture@127.0.0.1:6432/airmanager_test' };
  assert.equal(referencesPrivateDatabase(local, demoDatabase), false);
  assert.equal(referencesPrivateDatabase(local, emailStageDatabase), false);
});

test('the email target requires its own session secret even when ordinary settings are inherited', () => {
  for (const selector of ['0', 'resend-staging']) {
    for (const key of [undefined, '', config.AUTH_SECRET]) {
      assert.ok(checkPrivatePreview({ ...config, ...productMail, AIRMANAGER_DEMO_ACCESS_TRANSPORT: selector,
        DATABASE_URL: emailDatabase, AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: key }).length);
    }
  }
});
test('operator-only environment values close the email Preview during onboarding and rollback', () => {
  for (const selector of ['0', 'resend-staging']) {
    const staged = { ...config, ...productMail, DATABASE_URL: emailDatabase, AIRMANAGER_DEMO_ACCESS_TRANSPORT: selector };
    for (const field of ['SEED_ADMIN_PASSWORD','JOBS_SECRET','DEMO_BOOTSTRAP_ACCOUNTS','DIRECT_URL']) {
      assert.ok(checkPrivatePreview({ ...staged, [field]: 'synthetic' }).length);
    }
    assert.deepEqual(checkPrivatePreview({ ...staged, AUTH_SECRET: undefined }), []);
  }
});

test('release build requires the independent stage project pin and the isolated database', () => {
  const stage = { ...config, ...productMail, DATABASE_URL: emailDatabase };
  const stationery = JSON.stringify({ name: 'Club', legalName: 'Test Club', address: 'Fixture address', contact: 'Test contact' });
  stage.AIRMANAGER_PDF_STATIONERY_JSON = stationery;
  assert.deepEqual(checkPrivatePreview(stage, { emailStageOnly: true }), []);
  assert.ok(checkPrivatePreview({ ...stage, AIRMANAGER_DEMO_ACCESS_TRANSPORT: undefined }, { emailStageOnly: true }).length);
  assert.deepEqual(checkPrivatePreview({ ...stage, AIRMANAGER_DEMO_ACCESS_TRANSPORT: '0',
    AIRMANAGER_DEMO_RESEND_API_KEY: undefined }, { emailStageOnly: true }), []);
  for (const raw of [undefined, '{}', '{']) {
    assert.ok(checkPrivatePreview({ ...stage, AIRMANAGER_PDF_STATIONERY_JSON: raw }, { emailStageOnly: true }).length);
  }
  for (const env of [config, { ...stage, VERCEL_ENV: 'production' },
    { ...stage, AIRMANAGER_EMAIL_STAGE_PROJECT_ID: undefined }, { ...stage, AIRMANAGER_EMAIL_STAGE_PROJECT_ID: 'other-project' }]) {
    assert.ok(checkPrivatePreview(env, { emailStageOnly: true }).length);
  }
});
test('stage sender is a fixed no-reply mailbox on the configured single ASCII domain', () => {
  const stage = { ...config, ...productMail, DATABASE_URL: emailDatabase };
  assert.equal(readResendAccessConfig(stage)?.from, 'AirManager <no-reply@mail.fixture.test>');
  for (const domain of [undefined, '', 'invalid', 'user@fixture.test', 'a.test,b.test', 'Mail.Test', 'mail.test\n', '-bad.test']) {
    assert.equal(readResendAccessConfig({ ...stage, AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN: domain }), null);
  }
});

const gitSource = {
  VERCEL_TARGET_ENV: 'preview', VERCEL_GIT_PROVIDER: 'github', VERCEL_GIT_REPO_ID: '1289172179',
  VERCEL_GIT_REPO_OWNER: 'demforce', VERCEL_GIT_REPO_SLUG: 'AirManager',
  VERCEL_GIT_COMMIT_REF: 'develop', VERCEL_GIT_COMMIT_SHA: 'abc12345'.repeat(5),
};
const pausedStage = {
  ...config, VERCEL: '1', DATABASE_URL: emailDatabase, AIRMANAGER_EMAIL_STAGE_AUTH_SECRET: stageSecret,
  AIRMANAGER_DEMO_ACCESS_TRANSPORT: '0',
  AIRMANAGER_PDF_STATIONERY_JSON: JSON.stringify({ name: 'Club', legalName: 'Club', address: 'Test', contact: 'Fixture' }),
};
const gitOptions = { emailStageOnly: true, githubDevelop: true };

test('Vercel opts in only develop and validates the Git source before the stage build', () => {
  const settings = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(settings.git.deploymentEnabled, { '**': false, develop: true });
  assert.equal(settings.ignoreCommand, undefined);
  assert.equal(settings.buildCommand, 'node scripts/private-demo-preflight.mjs --email-stage --github-develop && npm run build');
});

test('Git build requires the complete original source and both Preview indicators', () => {
  const stage = { ...pausedStage, ...gitSource };
  assert.deepEqual(checkPrivatePreview(stage, gitOptions), []);
  assert.deepEqual(checkPrivatePreview({ ...stage, VERCEL_GIT_PULL_REQUEST_ID: '42' }, gitOptions), []);
  assert.deepEqual(checkPrivatePreview({ ...stage, ...productMail }, gitOptions), []);
  assert.ok(checkPrivatePreview(stage, { githubDevelop: true }).length);
  for (const key of Object.keys(gitSource)) {
    assert.ok(checkPrivatePreview({ ...stage, [key]: undefined }, gitOptions).length, key);
  }
  for (const override of [
    { VERCEL_ENV: 'production' }, { VERCEL_TARGET_ENV: 'production' }, { VERCEL_TARGET_ENV: 'custom' },
    { VERCEL_GIT_PROVIDER: 'gitlab' }, { VERCEL_GIT_REPO_ID: '999' }, { VERCEL_GIT_REPO_SLUG: 'Other' },
    { VERCEL_GIT_REPO_OWNER: 'fork', VERCEL_GIT_PULL_REQUEST_ID: '42' },
    { VERCEL_GIT_COMMIT_SHA: 'abc1234' }, { VERCEL_GIT_COMMIT_SHA: '0'.repeat(40) },
    ...['main', 'dev', 'topic/develop', 'refs/pull/42/head'].map(VERCEL_GIT_COMMIT_REF => ({ VERCEL_GIT_COMMIT_REF })),
  ]) {
    assert.ok(checkPrivatePreview({ ...stage, ...override }, gitOptions).length, Object.keys(override)[0]);
  }
});

test('successive Git Previews derive separate immutable origins and reject stale or branch pins', () => {
  const first = {
    ...pausedStage, ...productMail, ...gitSource,
    AIRMANAGER_DEMO_PREVIEW_HOST: undefined, APP_URL: undefined, AUTH_URL: undefined,
    VERCEL_URL: 'demo-first-team.vercel.app', VERCEL_BRANCH_URL: 'demo-git-develop-team.vercel.app',
  };
  const next = { ...first, VERCEL_URL: 'demo-second-team.vercel.app', VERCEL_GIT_COMMIT_SHA: 'b'.repeat(40) };
  for (const env of [first, next]) {
    assert.deepEqual(checkPrivatePreview(env, gitOptions), []);
    assert.equal(readResendAccessConfig(env)?.origin, 'https://' + env.VERCEL_URL);
  }
  for (const host of [first.VERCEL_URL, next.VERCEL_BRANCH_URL, next.VERCEL_PROJECT_PRODUCTION_URL]) {
    assert.ok(checkPrivatePreview({ ...next, AIRMANAGER_DEMO_PREVIEW_HOST: host }, gitOptions).length);
    assert.ok(checkPrivatePreview({ ...next, APP_URL: 'https://' + host }, gitOptions).length);
  }
});

test('CLI rejects missing or incorrect Git metadata without leaking it, keeping the manual preflight separate', () => {
  const run = (env, ...args) => spawnSync(process.execPath, ['scripts/private-demo-preflight.mjs', '--email-stage', ...args],
    { cwd: new URL('../', import.meta.url), env, encoding: 'utf8' });
  assert.equal(run(pausedStage).status, 0);
  assert.equal(run({ ...pausedStage, ...gitSource }, '--github-develop').status, 0);
  for (const source of [{}, { ...gitSource, VERCEL_GIT_REPO_OWNER: 'private-fixture' }]) {
    const result = run({ ...pausedStage, ...source }, '--github-develop');
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /fixture|postgresql:|password=|token=/i);
  }
});
