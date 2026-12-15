import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';
import { EXPORT_MAX_ROWS, PDF_EXPORT_MAX_ROWS } from '@/lib/export-caps';
import { buildExportHref, buildPdfExportHref } from '@/lib/export-href';
import { resolveStatementPeriod } from '@/lib/statement-period';
import { hasPermission } from '@/server/auth/rbac';
import { getAccountOverview, listAccountMovements } from '@/server/services/accounts.service';
import { AccountSection, type AccountSectionLabels } from '../account-section';
import { DossierView } from '../dossier-reference';
import { dossierReadError, getDossier, getDossierActor } from '../dossier-read';

type PageProps = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ page?: string; from?: string | string[]; to?: string | string[] }>;
};

const ACCOUNT_PAGE_SIZE = 20;

export default async function PersonStatementPage({ params, searchParams }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const actor = await getDossierActor(locale, id);
  const { page: pageParam, from, to } = await searchParams;
  let accountPage = Math.max(1, Number.parseInt(pageParam ?? '1', 10) || 1);
  const period = resolveStatementPeriod({ from, to });
  const query = { pageSize: ACCOUNT_PAGE_SIZE, from: period.from, to: period.to };
  const [dossier, overview, firstPage] = await Promise.all([
    getDossier(locale, id), getAccountOverview(actor, id), listAccountMovements(actor, id, { ...query, page: accountPage }),
  ]).catch(error => dossierReadError(error, locale));
  let statement = firstPage;
  const lastPage = Math.max(1, Math.ceil(statement.total / ACCOUNT_PAGE_SIZE));
  if (accountPage > lastPage) {
    accountPage = lastPage;
    statement = await listAccountMovements(actor, id, { ...query, page: accountPage }).catch(error => dossierReadError(error, locale));
  }
  const canManageFinance = hasPermission(actor, 'finance.manage');
  const showActor = hasPermission(actor, 'people.read');
  const displayLocale = locale === 'en' ? 'en' : 'it';
  const [t, tAccount, tPilots, tExport] = await Promise.all([
    getTranslations('PersonDetailPage'), getTranslations('AccountStatementPage'), getTranslations('PilotsPage'), getTranslations('Export'),
  ]);
  const accountLabels: AccountSectionLabels = {
    heading: tAccount('kicker'),
    balanceLabel: t('accountPanel.balanceLabel'),
    noAccount: t('accountPanel.noAccount'),
    empty: tAccount('table.empty'),
    emptyPeriod: tAccount('table.emptyPeriod'),
    pagination: { prev: tPilots('pagination.prev'), next: tPilots('pagination.next') },
    table: {
      date: tAccount('table.date'),
      type: tAccount('table.type'),
      description: tAccount('table.description'),
      amount: tAccount('table.amount'),
      balance: tAccount('table.balance'),
      recordedBy: tAccount('table.recordedBy'),
      actions: tAccount('table.actions'),
      noValue: tAccount('table.noValue'),
    },
    movementType: {
      topUp: tAccount('movementType.topUp'),
      adjustment: tAccount('movementType.adjustment'),
      packagePurchase: tAccount('movementType.packagePurchase'),
      flightCharge: tAccount('movementType.flightCharge'),
    },
    // `t.raw`: these carry a literal `{date}` placeholder the CLIENT fills in
    // (the original movement's date lives in the row data, the period's
    // bounds in the props) — `t()` would fail on the missing ICU value server-side.
    adjustmentBadge: { ofDate: tAccount.raw('adjustmentBadge.ofDate') as string },
    openingRow: tAccount('openingRow'),
    period: {
      label: tAccount('period.label'),
      from: tAccount('period.from'),
      to: tAccount('period.to'),
      apply: tAccount('period.apply'),
      reset: tAccount('period.reset'),
      required: tAccount('period.required'),
      invalidRange: tAccount('period.invalidRange'),
      openingAt: tAccount.raw('period.openingAt') as string,
      closingAt: tAccount.raw('period.closingAt') as string,
    },
    mobile: {
      empty: tAccount('mobile.empty'),
      emptyPeriod: tAccount('mobile.emptyPeriod'),
      openDetail: tAccount('mobile.openDetail'),
      close: tAccount('mobile.close'),
    },
    topUp: {
      action: t('accountPanel.topUp.action'),
      title: t('accountPanel.topUp.title'),
      amount: t('accountPanel.topUp.amount'),
      paymentMethod: t('accountPanel.topUp.paymentMethod'),
      paymentMethods: {
        cash: t('accountPanel.topUp.paymentMethods.cash'),
        bankTransfer: t('accountPanel.topUp.paymentMethods.bankTransfer'),
        pos: t('accountPanel.topUp.paymentMethods.pos'),
      },
      effectiveDate: t('accountPanel.topUp.effectiveDate'),
      description: t('accountPanel.topUp.description'),
      submit: t('accountPanel.topUp.submit'),
      cancel: t('accountPanel.topUp.cancel'),
      invalidAmount: t('accountPanel.topUp.invalidAmount'),
      requiredField: t('accountPanel.topUp.requiredField'),
      genericError: t('accountPanel.topUp.genericError'),
      futureDateError: t('accountPanel.topUp.futureDateError'),
    },
    adjustments: {
      action: tAccount('adjustments.action'),
      rowAction: tAccount('adjustments.rowAction'),
      title: tAccount('adjustments.title'),
      linkedTo: tAccount.raw('adjustments.linkedTo') as string,
      amount: tAccount('adjustments.amount'),
      amountHint: tAccount('adjustments.amountHint'),
      reason: tAccount('adjustments.reason'),
      submit: tAccount('adjustments.submit'),
      cancel: tAccount('adjustments.cancel'),
      invalidAmount: tAccount('adjustments.invalidAmount'),
      requiredReason: tAccount('adjustments.requiredReason'),
      conflictError: tAccount('adjustments.conflictError'),
      flightChargeError: tAccount('adjustments.flightChargeError'),
      genericError: tAccount('adjustments.genericError'),
      success: tAccount('adjustments.success'),
    },
  };

  // Story 19.11 (AD-7/AD-8): the exports cover the period on screen — the
  // default one too, since the API without a period is the whole history —
  // and an export the server would refuse over its cap is announced in the
  // menu instead of linked.
  const exportPeriod = { from: period.from, to: period.to };
  const exportHref = buildExportHref(`/api/v1/people/${id}/account/movements`, exportPeriod, locale);
  const exportPdfHref = buildPdfExportHref(`/api/v1/people/${id}/account/pdf`, exportPeriod, locale);

  return (
    <DossierView scope={dossier.scope} version={dossier.version}>
      <AccountSection
        personId={id}
        locale={locale as AppLocale}
        moneyLocale={displayLocale}
        hasAccount={overview.account !== null}
        balanceCents={overview.balanceCents}
        rows={statement.items}
        period={{ ...period, openingBalanceCents: statement.openingBalanceCents, closingBalanceCents: statement.closingBalanceCents }}
        page={accountPage}
        totalPages={Math.max(1, Math.ceil(statement.total / ACCOUNT_PAGE_SIZE))}
        showActor={showActor}
        canManageFinance={canManageFinance}
        exportHref={exportHref}
        exportPdfHref={exportPdfHref}
        exportXlsUnavailable={statement.total > EXPORT_MAX_ROWS ? tExport('xlsTooLarge', { max: EXPORT_MAX_ROWS }) : undefined}
        exportPdfUnavailable={statement.total > PDF_EXPORT_MAX_ROWS ? tExport('pdfTooLarge', { max: PDF_EXPORT_MAX_ROWS }) : undefined}
        exportLabels={{ label: tExport('button'), xls: tAccount('exportMenu.xlsLabel'), pdf: tAccount('exportMenu.pdfLabel') }}
        labels={accountLabels}
      />
    </DossierView>
  );
}
