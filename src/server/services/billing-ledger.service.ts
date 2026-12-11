import type { ListTransactionsQuery } from '@/lib/schemas/transactions';
import type { Actor } from '@/server/auth/rbac';
import { billingExportFingerprint } from './billing-export-fingerprint';
import { listTransactions } from './transactions.service';

/** The same finance.manage reader, page clamp and ordered export projection for every Billing view. */
export async function readBillingLedgerPage(actor: Actor, query: ListTransactionsQuery) {
  let result = await listTransactions(actor, query);
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
  if (query.page > lastPage) result = await listTransactions(actor, { ...query, page: lastPage });
  return { ...result, fingerprint: billingExportFingerprint(result.items) };
}
