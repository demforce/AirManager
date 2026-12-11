import { PICKER_LIMIT } from '@/lib/picker';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { BILLING_PAGE_SIZE } from '@/lib/schemas/billing-live';
import { readBillingLedgerPage } from '@/server/services/billing-ledger.service';
import { billingSelection } from '@/lib/billing-page-query';
import type { BookTypeDto } from '@/lib/schemas/transactions';
import { billingPeriodError, projectBillingCompensation, projectBillingNegativeBalances } from '@/lib/billing-live';
import { hasPermission } from '@/server/auth/rbac';
import { getSessionActor } from '@/server/auth/session';
import { getNegativeBalanceSummary } from '@/server/services/accounts.service';
import { getBillingSummary } from '@/server/services/billing-summary.service';
import { listCashCategories } from '@/server/services/cash.service';
import { getCompensationSummary } from '@/server/services/instructor-compensation.service';
import { listPeople } from '@/server/services/people.service';
import { BillingConsole } from './billing-console';
import { BillingPanels } from './billing-panels';
import { BillingLiveProvider, BillingPageSub } from './billing-live';

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Contabilità (epic 12, story 12.9; reworked story Billing-2) — AirOps-
 * native, port of `docs/design-reference/airops/src/BillingView.jsx`,
 * replacing the legacy `/dashboard/finance` + `/dashboard/finance/report`
 * (deleted by story 12.9). `finance.manage` only (ADMIN-only, story 14.9) — no
 * own-access face, unlike logbook/bookings (the titolare's own estratto
 * conto stays on `people/[id]/account`, untouched — AC 7).
 *
 * Story Billing-2, AC 1: the old 5-tile `.kpi-row` (`getBillingKpis`,
 * ratifica D1, DELETED) is replaced by the three riquadri
 * (`billing-panels.tsx`) fed by ONE `getBillingSummary` call — Risultato
 * (the CURRENT Europe/Rome calendar month, always, independent of the
 * table's own filters — same "never re-derived from the filtered page"
 * invariant `getBillingKpis` had), Liquidità (a running balance, NOT
 * month-scoped), Acconti piloti (all-time account balances).
 *
 * The single "Tipo" filter (AC 2) is now `bookType` (the coarse
 * ricavo/costo/acconto/giroconto classification) — a SEPARATE, single-
 * purpose "Categoria" filter (`categoryId`, cash categories only) replaces
 * the old combined kind/category select. The old `movementType` param has
 * no UI control anymore (Dev Notes) — still valid at the schema/service
 * level, just unused by this page.
 */
export default async function BillingPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const actor = await getSessionActor();
  if (!actor) {
    redirect({ href: '/login', locale });
    return;
  }
  if (!hasPermission(actor, 'finance.manage')) {
    redirect({ href: '/dashboard', locale });
    return;
  }

  const { filters, page } = billingSelection({ getAll: key => {
    const value = sp[key];
    return typeof value === 'string' ? [value] : value ?? [];
  } });
  const { dateFrom, dateTo, bookType, categoryId, personQuery, unattributed } = filters;

  const peopleResult = await listPeople(actor, { page: 1, pageSize: PICKER_LIMIT + 1, profile: 'pilot-or-student', includeArchived: false });
  const personOptions = peopleResult.items.map((person) => ({ id: person.id, firstName: person.firstName, lastName: person.lastName }));

  const cashCategories = await listCashCategories(actor, { includeInactive: false });
  const categoryOptions = cashCategories.map((category) => ({ id: category.id, name: category.name }));

  const asOf = new Date();
  const summary = await getBillingSummary(actor, asOf);
  const compensation = await getCompensationSummary(actor);
  const negativeBalances = await getNegativeBalanceSummary(actor);

  const result = billingPeriodError(dateFrom, dateTo) ? null : await readBillingLedgerPage(actor, {
    page, pageSize: BILLING_PAGE_SIZE, from: dateFrom || undefined, to: dateTo || undefined,
    bookType: (bookType || undefined) as BookTypeDto | undefined,
    categoryId: categoryId || undefined, personQuery: personQuery || undefined, unattributed,
  });
  const displayLocale = locale === 'en' ? 'en' : 'it';
  const t = await getTranslations('BillingPage');

  return (
    <main className="page fold-billing">
      <BillingLiveProvider
        key={JSON.stringify({ page, filters })}
        initial={{ asOf: asOf.toISOString(), transactions: result, summary, compensation: projectBillingCompensation(compensation), negativeBalances: { count: negativeBalances.count, top: projectBillingNegativeBalances(negativeBalances.top) } }}
        filters={filters} page={page}
      >
      <div className="page-head">
        <div className="page-title-block">
          <h1 className="fold-duplicate-title">{t('title')}</h1>
          <BillingPageSub locale={displayLocale} />
        </div>
      </div>

      <BillingPanels
        moneyLocale={displayLocale}
        locale={displayLocale}
        unattributedHref={{ pathname: '/dashboard/billing', query: { unattributed: 'true' } }}
        labels={{
          result: { title: t('panels.result.title'), revenue: t('panels.result.revenue'), cost: t('panels.result.cost'), net: t('panels.result.net') },
          treasury: {
            title: t('panels.treasury.title'),
            cash: t('panels.treasury.cash'),
            bank: t('panels.treasury.bank'),
            deposits: t('panels.treasury.deposits'),
            available: t('panels.treasury.available'),
            unattributed: t('panels.treasury.unattributed', { count: summary.treasury.unattributedCount }),
          },
          deposits: {
            title: t('panels.deposits.title'),
            total: t('panels.deposits.total'),
            exposure: t('panels.deposits.exposure'),
            inRed: t('panels.deposits.inRed'),
            detailLink: t('panels.deposits.detailLink'),
          },
        }}
        mobileLabels={{
          kpiResult: t('mobile.kpiResult'),
          kpiAvailable: t('mobile.kpiAvailable'),
          kpiDeposits: t('mobile.kpiDeposits'),
          openPanel: t('mobile.openPanel'),
          treasurySub: t('mobile.treasurySub'),
          depositsSub: t('mobile.depositsSub'),
          close: t('mobile.close'),
        }}
      />

      <BillingConsole
        personOptions={personOptions}
        categoryOptions={categoryOptions}
        moneyLocale={displayLocale}
        locale={displayLocale}
        labels={{
          newTransaction: t('newTransaction'),
          byCategory: {
            title: t('byCategory.title'),
            empty: t('byCategory.empty'),
            in: t('byCategory.in'),
            out: t('byCategory.out'),
            net: t('byCategory.net'),
          },
          instructorCompensation: { title: t('instructorCompensation.title'), sub: t('instructorCompensation.sub'), noRate: t('instructorCompensation.noRate'), empty: t('instructorCompensation.empty') },
          negativeBalances: {
            title: t('negativeBalances.title'),
            count: t('negativeBalances.count', { count: negativeBalances.count }),
            preview: t('negativeBalances.preview', { count: negativeBalances.top.length }),
            link: t('negativeBalances.link'),
          },
          exportMenu: { label: t('exportMenu.label'), xlsLabel: t('exportMenu.xlsLabel'), pdfLabel: t('exportMenu.pdfLabel') },
          table: {
            cardTitle: t('table.cardTitle'),
            date: t('table.date'),
            pilot: t('table.pilot'),
            type: t('table.type'),
            description: t('table.description'),
            method: t('table.method'),
            entrate: t('table.entrate'),
            uscite: t('table.uscite'),
            status: t('table.status'),
            actions: t('table.actions'),
            noValue: t('table.noValue'),
            empty: t('table.empty'),
            statusOptions: { registered: t('table.statusOptions.registered'), reversed: t('table.statusOptions.reversed'), reversal: t('table.statusOptions.reversal') },
            kinds: {
              TOP_UP: t('table.kinds.TOP_UP'),
              ADJUSTMENT: t('table.kinds.ADJUSTMENT'),
              PACKAGE_PURCHASE: t('table.kinds.PACKAGE_PURCHASE'),
              FLIGHT_CHARGE: t('table.kinds.FLIGHT_CHARGE'),
            },
            methods: { CASH: t('table.methods.CASH'), BANK_TRANSFER: t('table.methods.BANK_TRANSFER'), POS: t('table.methods.POS') },
            bookTypes: {
              REVENUE: t('table.bookTypes.REVENUE'),
              COST: t('table.bookTypes.COST'),
              DEPOSIT: t('table.bookTypes.DEPOSIT'),
              TRANSFER: t('table.bookTypes.TRANSFER'),
            },
            noResultImpact: t('table.noResultImpact'),
          },
          filters: {
            dateFrom: t('filters.dateFrom'),
            dateTo: t('filters.dateTo'),
            bookType: t('filters.bookType'),
            allBookTypes: t('filters.allBookTypes'),
            category: t('filters.category'),
            allCategories: t('filters.allCategories'),
            pilot: t('filters.pilot'),
            personSearchPlaceholder: t('filters.personSearchPlaceholder'),
            reset: t('filters.reset'),
            unattributedChip: t('filters.unattributedChip'),
            unattributedChipDismiss: t('filters.unattributedChipDismiss'),
          },
          pagination: { prev: '←', next: '→' },
          actions: {
            adjust: t('actions.adjust'),
            reverse: t('actions.reverse'),
            reclassifyPlaceholder: t('actions.reclassifyPlaceholder'),
            reclassifySuccess: t('actions.reclassifySuccess'),
            reclassifyError: t('actions.reclassifyError'),
          },
          adjustModal: {
            title: t('adjustModal.title'),
            linkedTo: t.raw('adjustModal.linkedTo') as string,
            amount: t('adjustModal.amount'),
            amountHint: t('adjustModal.amountHint'),
            reason: t('adjustModal.reason'),
            submit: t('adjustModal.submit'),
            cancel: t('adjustModal.cancel'),
            invalidAmount: t('adjustModal.invalidAmount'),
            requiredReason: t('adjustModal.requiredReason'),
            conflictError: t('adjustModal.conflictError'),
            genericError: t('adjustModal.genericError'),
            success: t('adjustModal.success'),
          },
          reverseModal: {
            title: t('reverseModal.title'),
            reason: t('reverseModal.reason'),
            confirm: t('reverseModal.confirm'),
            cancel: t('reverseModal.cancel'),
            requiredReason: t('reverseModal.requiredReason'),
            conflictError: t('reverseModal.conflictError'),
            genericError: t('reverseModal.genericError'),
            success: t('reverseModal.success'),
          },
          newTransactionForm: {
            title: t('newTransactionForm.title'),
            subtitle: t('newTransactionForm.subtitle'),
            closeLabel: t('newTransactionForm.closeLabel'),
            kind: t('newTransactionForm.kind'),
            kinds: { payment: t('newTransactionForm.kinds.payment'), adjustment: t('newTransactionForm.kinds.adjustment'), cash: t('newTransactionForm.kinds.cash') },
            fields: {
              pilot: t('newTransactionForm.fields.pilot'),
              amount: t('newTransactionForm.fields.amount'),
              method: t('newTransactionForm.fields.method'),
              methods: {
                CASH: t('newTransactionForm.fields.methods.CASH'),
                BANK_TRANSFER: t('newTransactionForm.fields.methods.BANK_TRANSFER'),
                POS: t('newTransactionForm.fields.methods.POS'),
              },
              date: t('newTransactionForm.fields.date'),
              description: t('newTransactionForm.fields.description'),
              reason: t('newTransactionForm.fields.reason'),
              category: t('newTransactionForm.fields.category'),
              direction: t('newTransactionForm.fields.direction'),
              directionIn: t('newTransactionForm.fields.directionIn'),
              directionOut: t('newTransactionForm.fields.directionOut'),
            },
            submit: t('newTransactionForm.submit'),
            cancel: t('newTransactionForm.cancel'),
            requiredField: t('newTransactionForm.requiredField'),
            invalidAmount: t('newTransactionForm.invalidAmount'),
            conflictError: t('newTransactionForm.conflictError'),
            genericError: t('newTransactionForm.genericError'),
            futureDateError: t('newTransactionForm.futureDateError'),
            result: { title: t('newTransactionForm.result.title'), newBalance: t('newTransactionForm.result.newBalance'), close: t('newTransactionForm.result.close') },
            picker: { placeholder: t('newTransactionForm.picker.placeholder'), noResults: t('newTransactionForm.picker.noResults') },
          },
          mobile: {
            bookTypeAll: t('mobile.bookTypeAll'),
            unattributedChip: t('filters.unattributedChip'),
            filters: t('mobile.filters'),
            // Placeholder filled client-side (the count is client state) — `t.raw`, per the convention.
            filtersCount: t.raw('mobile.filtersCount') as string,
            moreActions: t('mobile.moreActions'),
            filtersTitle: t('mobile.filtersTitle'),
            apply: t('mobile.apply'),
            close: t('mobile.close'),
            back: t('mobile.back'),
            openDetail: t('mobile.openDetail'),
            empty: t('mobile.empty'),
            source: t('mobile.source'),
            sourceAccount: t('mobile.sourceAccount'),
            sourceCash: t('mobile.sourceCash'),
            reference: t('mobile.reference'),
            id: t('mobile.id'),
            reclassify: t('mobile.reclassify'),
            reclassifyConfirm: t('mobile.reclassifyConfirm'),
            unattributedMethod: t('mobile.unattributedMethod'),
          },
        }}
      />
      </BillingLiveProvider>
    </main>
  );
}
