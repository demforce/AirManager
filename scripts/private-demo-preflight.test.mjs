import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPrivatePreview } from './private-demo-preflight.mjs';

const host = 'ep-fixture-123.c-2.eu-central-1.aws.neon.tech';
const preview = 'demo-git-fixture-team.vercel.app';
const config = {
  AIRMANAGER_DEMO_PROJECT_ID: 'synthetic-project', VERCEL_URL: preview, VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: 'synthetic-project',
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
