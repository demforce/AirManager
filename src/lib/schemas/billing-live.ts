import { z } from './zod-with-openapi';
import { negativeBalanceItemSchema } from './accounts';
import { cashReportResponseSchema } from './cash';
import { instructorCompensationSummaryItemSchema } from './instructor-compensation';
import { listTransactionsQuerySchema, transactionListResponseSchema } from './transactions';

/** The Billing page uses this subset of the ledger query and always returns JSON. */
const ledgerQuery = listTransactionsQuerySchema.shape;
export const billingLiveQuerySchema = z.object({
  page: ledgerQuery.page,
  pageSize: ledgerQuery.pageSize,
  from: ledgerQuery.from,
  to: ledgerQuery.to,
  bookType: ledgerQuery.bookType,
  categoryId: ledgerQuery.categoryId,
  personQuery: ledgerQuery.personQuery,
  unattributed: ledgerQuery.unattributed,
}).strict();

export const BILLING_PAGE_SIZE = 20;
export const billingLedgerQuerySchema = billingLiveQuerySchema.extend({
  pageSize: z.coerce.number().int().min(BILLING_PAGE_SIZE).max(BILLING_PAGE_SIZE).default(BILLING_PAGE_SIZE),
}).refine(query => !query.from || !query.to || query.from <= query.to, {
  message: 'from must not be after to',
  path: ['to'],
});
export const filteredTransactionsQuerySchema = billingLiveQuerySchema.omit({ page: true, pageSize: true }).extend({
  locale: z.enum(['it', 'en']),
}).refine(query => !query.from || !query.to || query.from <= query.to, {
  message: 'from must not be after to',
  path: ['to'],
});
export type FilteredTransactionsQuery = z.infer<typeof filteredTransactionsQuerySchema>;

const fingerprintSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const billingLedgerPageSchema = transactionListResponseSchema.extend({ fingerprint: fingerprintSchema });
export const visibleTransactionsQuerySchema = billingLiveQuerySchema.omit({ pageSize: true }).extend({
  locale: z.enum(['it', 'en']),
  fingerprint: fingerprintSchema,
}).refine(query => !query.from || !query.to || query.from <= query.to, {
  message: 'from must not be after to',
  path: ['to'],
});
export type VisibleTransactionsQuery = z.infer<typeof visibleTransactionsQuerySchema>;

/** GET /api/v1/billing-view: the same authorized readers as the Billing page, projected to its visible fields. */
export const billingLiveSnapshotSchema = z.object({
  asOf: z.iso.datetime(),
  transactions: billingLedgerPageSchema,
  summary: z.object({
    result: z.object({ revenueCents: z.number().int(), costCents: z.number().int(), netCents: z.number().int() }),
    treasury: z.object({
      cashCents: z.number().int(),
      bankCents: z.number().int(),
      unattributedCents: z.number().int(),
      unattributedCount: z.number().int().min(0),
      availableCents: z.number().int(),
    }),
    deposits: z.object({ totalCents: z.number().int(), exposureCents: z.number().int(), inRedCount: z.number().int().min(0) }),
    byCategory: cashReportResponseSchema,
  }),
  compensation: z.array(instructorCompensationSummaryItemSchema.pick({
    personId: true, firstName: true, lastName: true, mtdMinutes: true, payoutRateCents: true, owedMtdCents: true,
  })),
  negativeBalances: z.object({
    count: z.number().int().min(0),
    top: z.array(negativeBalanceItemSchema.pick({ personId: true, firstName: true, lastName: true, balanceCents: true })).max(20),
  }),
});

export type BillingLiveResponseDto = z.infer<typeof billingLiveSnapshotSchema>;
