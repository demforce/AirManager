import { billingSelection } from '../billing-page-query';
import { billingPeriodError } from '../billing-live';
import { describe, expect, it } from 'vitest';
import { billingLedgerQuerySchema, billingLiveQuerySchema, visibleTransactionsQuerySchema } from './billing-live';

describe('billingLiveQuerySchema', () => {
  it('accepts only the Billing page filters and rejects export or unrelated ledger options', () => {
    expect(billingLiveQuerySchema.safeParse({ page: '2', pageSize: '20', categoryId: 'test', unattributed: 'true' }).success).toBe(true);
    expect(billingLiveQuerySchema.safeParse({ format: 'xlsx' }).success).toBe(false);
    expect(billingLiveQuerySchema.safeParse({ movementType: 'TOP_UP' }).success).toBe(false);
  });
});

describe('visibleTransactionsQuerySchema', () => {
  const query = { page: '2', locale: 'en', fingerprint: 'a'.repeat(64), bookType: 'REVENUE' };
  it('fixes the page size on the server and rejects an invalid fingerprint or inverted applied period', () => {
    expect(visibleTransactionsQuerySchema.parse(query).page).toBe(2);
    expect(visibleTransactionsQuerySchema.safeParse({ ...query, pageSize: 99 }).success).toBe(false);
    expect(visibleTransactionsQuerySchema.safeParse({ ...query, fingerprint: '' }).success).toBe(false);
    expect(visibleTransactionsQuerySchema.safeParse({ ...query, from: '2026-02-01', to: '2026-01-01' }).success).toBe(false);
  });
});


it('rejects non-calendar dates in bookmarks using the export date validator', () => {
  expect(billingPeriodError('2025-02-29')).toBe('invalidDate');
  expect(billingPeriodError('2024-02-29')).toBeNull();
});

describe('billingLedgerQuerySchema', () => {
  it('keeps the visible page size fixed and rejects inverted dates and unrelated options', () => {
    expect(billingLedgerQuerySchema.parse({ page: '2', personQuery: ' Rossi ' })).toMatchObject({ page: 2, pageSize: 20, personQuery: 'Rossi' });
    expect(billingLedgerQuerySchema.safeParse({ pageSize: '20' }).success).toBe(true);
    expect(billingLedgerQuerySchema.safeParse({ pageSize: '21' }).success).toBe(false);
    expect(billingLedgerQuerySchema.safeParse({ from: '2026-04-02', to: '2026-04-01' }).success).toBe(false);
    expect(billingLedgerQuerySchema.safeParse({ format: 'xlsx' }).success).toBe(false);
  });
});

it('ignores ambiguous repeated deep-link values and preserves independent filters', () => {
  const params = new URLSearchParams('personQuery=A&personQuery=B&page=2&page=3&bookType=DEPOSIT');
  expect(billingSelection(params)).toMatchObject({ page: 1, filters: { personQuery: '', bookType: 'DEPOSIT' } });
});

it('keeps a repeated date in a deep link invalid until the user edits the period', () => {
  const { filters } = billingSelection(new URLSearchParams('dateFrom=2026-01-01&dateFrom=2026-02-01'));
  expect(billingPeriodError(filters.dateFrom, filters.dateTo)).toBe('invalidDate');
});
