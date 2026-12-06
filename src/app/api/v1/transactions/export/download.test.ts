import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';

vi.mock('@/server/auth/session', () => ({ getSessionActor: vi.fn() }));
vi.mock('@/server/db/prisma', () => ({ prisma: {} }));
vi.mock('@/server/services/exports.service', () => ({ exportFilteredTransactions: vi.fn() }));

const { getSessionActor } = await import('@/server/auth/session');
const { exportFilteredTransactions } = await import('@/server/services/exports.service');
const { filteredTransactionDownload } = await import('./download');

it.each(['pdf', 'xlsx'] as const)('streams a complete large %s attachment in bounded chunks', async format => {
  vi.mocked(getSessionActor).mockResolvedValue({ userId: 'fixture', roles: ['ADMIN'], email: null, personId: null });
  const buffer = Buffer.alloc(4_600_019);
  for (let index = 0; index < buffer.length; index++) buffer[index] = index % 251;
  vi.mocked(exportFilteredTransactions).mockResolvedValue({ buffer, filename: 'transactions.' + format });
  const response = await filteredTransactionDownload(format)(new NextRequest('http://localhost/export?locale=it'), { params: Promise.resolve({}) });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-disposition')).toContain('transactions.' + format);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const reader = response.body!.getReader();
  const received = createHash('sha256');
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    expect(value.byteLength).toBeLessThanOrEqual(64 * 1024);
    bytes += value.byteLength;
    received.update(value);
  }
  expect(bytes).toBe(buffer.length);
  expect(received.digest('hex')).toBe(createHash('sha256').update(buffer).digest('hex'));
});
