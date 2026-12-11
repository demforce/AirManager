import { getTranslations } from 'next-intl/server';
import { apiRoute } from '@/lib/api/handler';
import { visibleTransactionsQuerySchema } from '@/lib/schemas/billing-live';
import { xlsxResponse } from '@/server/adapters/excel/response';
import { pdfResponse } from '@/server/adapters/pdf/response';
import { exportVisibleTransactions } from '@/server/services/exports.service';

export function visibleTransactionDownload(format: 'pdf' | 'xlsx') {
  return apiRoute({
    querySchema: visibleTransactionsQuerySchema,
    handle: async ({ actor, query }) => {
      const file = await exportVisibleTransactions(actor, query, format);
      if (!file) {
        const t = await getTranslations({ locale: query.locale, namespace: 'BillingPage.exportMenu' });
        return new Response(t('stale'), { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
      }
      const response = format === 'pdf' ? pdfResponse(file.buffer, file.filename) : xlsxResponse(file.buffer, file.filename);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    },
  });
}
