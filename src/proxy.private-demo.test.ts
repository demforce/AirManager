import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next-intl/middleware', () => ({ default: () => vi.fn() }));
vi.mock('@/lib/env', () => ({ env: { APP_URL: 'https://fixture-commit.vercel.app' } }));
vi.mock('next-auth/jwt', () => ({ getToken: vi.fn(async () => null) }));
import proxy from './proxy';

afterEach(() => vi.unstubAllEnvs());
it('serves Auth.js only on the exact demo HTTPS origin in the dedicated project', async () => {
  vi.stubEnv('VERCEL_PROJECT_ID', 'synthetic-project');
  for (const origin of ['https://fixture-production.vercel.app', 'http://fixture-commit.vercel.app']) {
    const response = await proxy(new NextRequest(origin + '/api/auth/session'));
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  }
  const response = await proxy(new NextRequest('https://fixture-commit.vercel.app/api/auth/session'));
  expect(response.headers.get('x-middleware-next')).toBe('1');
});
