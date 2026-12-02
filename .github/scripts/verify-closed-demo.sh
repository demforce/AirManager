#!/usr/bin/env bash
set -euo pipefail
phase=toolchain
trap 'echo "Verification failed during ${phase}."' ERR
node --version
npm --version
phase=install
npm ci --strict-peer-deps --no-audit --no-fund >/dev/null 2>&1
export DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:59999/ci
export AUTH_SECRET=synthetic-verification-only-fixture-00000000
phase=lint
npm run lint >/dev/null 2>&1
phase=typecheck
npm run typecheck >/dev/null 2>&1
phase=poppler-check
if ! command -v pdftotext >/dev/null; then
  sudo apt-get update >/dev/null 2>&1
  sudo apt-get install -y poppler-utils >/dev/null 2>&1
fi
command -v pdftotext >/dev/null
phase=unit-tests
npm run test:quiet >/dev/null 2>&1
phase=preview-config-tests
node --test scripts/private-demo-preflight.test.mjs >/dev/null 2>&1
export VERCEL_ENV=preview VERCEL_URL=synthetic-immutable.vercel.app VERCEL_PROJECT_PRODUCTION_URL=synthetic-production.vercel.app
export VERCEL_PROJECT_ID=synthetic-project AIRMANAGER_DEMO_PROJECT_ID=synthetic-project
export AIRMANAGER_DEMO_NEON_HOST=ep-fixture.eu-central-1.aws.neon.tech AIRMANAGER_DEMO_MAIL_DISABLED=1 DATABASE_POOL_MAX=2
export DATABASE_URL="postgresql://airmanager_demo_app:fixture@${AIRMANAGER_DEMO_NEON_HOST/./-pooler.}/airmanager_demo?sslmode=verify-full"
phase=preview-preflight
node scripts/private-demo-preflight.mjs >/dev/null 2>&1
phase=build
npm run build >/dev/null 2>&1
