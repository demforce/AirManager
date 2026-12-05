'use client';

import { useTranslations } from 'next-intl';
import { parseApiError } from './api-field-errors';

/** Both top-up endpoints return the same domain errors. Transport failures are handled by the submitter. */
export function useTransactionErrorMessage() {
  const t = useTranslations('CashTopUp');
  return async (response: Response, labels: { futureDateError: string; genericError: string; conflictError?: string }) => {
    const { code } = await parseApiError(response);
    if (code === 'TOP_UP_CATEGORY_UNAVAILABLE') return t('categoryUnavailable');
    if (code === 'EFFECTIVE_DATE_IN_FUTURE') return labels.futureDateError;
    if (response.status === 409 && labels.conflictError) return labels.conflictError;
    return labels.genericError;
  };
}
