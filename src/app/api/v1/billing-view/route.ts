import { apiRoute } from '@/lib/api/handler';
import { billingLiveQuerySchema, type BillingLiveResponseDto } from '@/lib/schemas/billing-live';
import { getBillingSummary } from '@/server/services/billing-summary.service';
import { getCompensationSummary } from '@/server/services/instructor-compensation.service';
import { getNegativeBalanceSummary } from '@/server/services/accounts.service';
import { readBillingLedgerPage } from '@/server/services/billing-ledger.service';
import { projectBillingCompensation, projectBillingNegativeBalances } from '@/lib/billing-live';

/** Reuse the page's authorized readers to reconcile all ledger surfaces after a write. */
export const GET = apiRoute({
  querySchema: billingLiveQuerySchema,
  handle: async ({ actor, query }): Promise<BillingLiveResponseDto> => {
    const asOf = new Date();
    const [transactions, summary, compensation, negativeBalances] = await Promise.all([
      readBillingLedgerPage(actor, query),
      getBillingSummary(actor, asOf),
      getCompensationSummary(actor),
      getNegativeBalanceSummary(actor),
    ]);
    return {
      asOf: asOf.toISOString(),
      transactions,
      summary,
      compensation: projectBillingCompensation(compensation),
      negativeBalances: { count: negativeBalances.count, top: projectBillingNegativeBalances(negativeBalances.top) },
    };
  },
});
