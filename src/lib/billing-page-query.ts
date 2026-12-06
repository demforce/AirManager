import { bookTypeSchema } from './schemas/transactions';

export type BillingFilters = {
  dateFrom: string; dateTo: string; bookType: string; categoryId: string; personQuery: string; unattributed: boolean;
};

export function billingSelection(params: Pick<URLSearchParams, 'getAll'>) {
  const value = (key: string) => {
    const values = params.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  const filters: BillingFilters = {
    // Repeated date bounds cannot identify an export period. Keep them
    // invalid and editable rather than widening the ledger to all dates.
    dateFrom: params.getAll('dateFrom').join(','),
    dateTo: params.getAll('dateTo').join(','),
    bookType: bookTypeSchema.safeParse(value('bookType')).data ?? '',
    categoryId: value('categoryId')?.trim() || '',
    personQuery: value('personQuery')?.trim() || '',
    unattributed: value('unattributed') === 'true',
  };
  const page = Math.max(1, Number.parseInt(value('page') ?? '1', 10) || 1);
  return { filters, page };
}

export function buildFilterQuery(filters: BillingFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.dateFrom) query.dateFrom = filters.dateFrom;
  if (filters.dateTo) query.dateTo = filters.dateTo;
  if (filters.bookType) query.bookType = filters.bookType;
  if (filters.categoryId) query.categoryId = filters.categoryId;
  if (filters.personQuery.trim()) query.personQuery = filters.personQuery.trim();
  if (filters.unattributed) query.unattributed = 'true';
  return query;
}

export function billingFilterQuery(filters: BillingFilters): URLSearchParams {
  const { dateFrom, dateTo, ...other } = buildFilterQuery(filters);
  const query = new URLSearchParams();
  if (dateFrom) query.set('from', dateFrom);
  if (dateTo) query.set('to', dateTo);
  for (const [key, value] of Object.entries(other)) query.set(key, value);
  return query;
}

export function billingPageQuery(filters: BillingFilters, page: number): URLSearchParams {
  const query = billingFilterQuery(filters);
  query.set('page', String(page));
  return query;
}
