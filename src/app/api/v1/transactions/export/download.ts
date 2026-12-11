import { getTranslations } from 'next-intl/server';
import { apiRoute } from '@/lib/api/handler';
import { EXPORT_MAX_ROWS, PDF_EXPORT_MAX_ROWS } from '@/lib/export-caps';
import { filteredTransactionsQuerySchema } from '@/lib/schemas/billing-live';
import { xlsxResponse } from '@/server/adapters/excel/response';
import { pdfResponse } from '@/server/adapters/pdf/response';
import { ValidationError } from '@/server/services/errors';
import { exportFilteredTransactions } from '@/server/services/exports.service';

// The file is complete before headers are sent. Pull bounded slices so large
// attachments can use the host's streaming response path with backpressure.
function attachmentStream(file: Buffer) {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset === file.length) {
        controller.close();
        return;
      }
      const chunk = file.subarray(offset, offset + 64 * 1024);
      offset += chunk.length;
      controller.enqueue(chunk);
    },
  });
}

export function filteredTransactionDownload(format: 'pdf' | 'xlsx') {
  return apiRoute({
    querySchema: filteredTransactionsQuerySchema,
    handle: async ({ actor, query }) => {
      try {
        const file = await exportFilteredTransactions(actor, query, format);
        const body = attachmentStream(file.buffer);
        const response = format === 'pdf' ? pdfResponse(body, file.filename) : xlsxResponse(body, file.filename);
        response.headers.set('Cache-Control', 'private, no-store');
        return response;
      } catch (error) {
        if (!(error instanceof ValidationError) || error.code !== 'EXPORT_TOO_LARGE') throw error;
        const t = await getTranslations({ locale: query.locale, namespace: 'BillingPage.exportMenu' });
        throw new ValidationError(t('tooManyRows', {
          format: format === 'pdf' ? 'PDF' : 'Excel',
          max: format === 'pdf' ? PDF_EXPORT_MAX_ROWS : EXPORT_MAX_ROWS,
        }), undefined, error.code);
      }
    },
  });
}
