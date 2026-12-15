import { apiRoute } from '@/lib/api/handler';
import { billingLedgerQuerySchema } from '@/lib/schemas/billing-live';
import { readBillingLedgerPage } from '@/server/services/billing-ledger.service';

export const GET = apiRoute({
  querySchema: billingLedgerQuerySchema,
  handle: ({ actor, query }) => readBillingLedgerPage(actor, query),
});
