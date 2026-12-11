import { getCurrencySettings, getMembershipFeeCents } from '@/server/services/app-settings.service';
import { getExpiryReference } from '@/server/services/registry-reference.service';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { buildExportHref, buildPdfExportHref } from '@/lib/export-href';
import { EXPORT_MAX_ROWS, PDF_EXPORT_MAX_ROWS } from '@/lib/export-caps';
import type { ExpiryItemDto, ExpiryWindowDto, RegistryCategoryDto } from '@/lib/schemas/expiries';
import { hasPermission } from '@/server/auth/rbac';
import { getRegistryActor } from '../registry-actor';
import { getExpiryTierCounts, getExpiryWindowCounts, listAllExpiries, listPersonExpiries, type ExpiryListItem } from '@/server/services/expiries.service';
import { MyExpiries } from './my-expiries';
import type { ScadenzeFilters } from './scadenze-console';
import { ScadenzeRegistry } from './scadenze-reference';

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    window?: string;
    category?: string;
    expiryTypeId?: string;
    personQuery?: string;
  }>;
};

const REGISTRY_PAGE_SIZE = 20;
const WINDOWS: readonly ExpiryWindowDto[] = ['60', '30', '7', 'expired'];

function sanitizeWindow(value: string | undefined): ExpiryWindowDto | 'all' {
  return value && (WINDOWS as readonly string[]).includes(value) ? (value as ExpiryWindowDto) : value === 'all' ? 'all' : '60';
}

const CATEGORIES: readonly RegistryCategoryDto[] = ['MEDICAL', 'RATING', 'MEMBERSHIP', 'CURRENCY'];

/** Story 19.7b (D-11): the Categoria filter; anything else in the URL is "every category". */
function sanitizeCategory(value: string | undefined): RegistryCategoryDto | '' {
  return value && (CATEGORIES as readonly string[]).includes(value) ? (value as RegistryCategoryDto) : '';
}

/** Same server-DTO-to-wire-DTO conversion as the pre-12.11 page (`pendingProposal.createdAt` Date -> ISO string) — `MyExpiries` receives its data as a plain server-component prop, but the DTO's own schema expects the wire shape. */
function toExpiryDto(item: ExpiryListItem): ExpiryItemDto {
  return {
    ...item,
    pendingProposal: item.pendingProposal ? { ...item.pendingProposal, createdAt: item.pendingProposal.createdAt.toISOString() } : null,
  };
}

/**
 * Scadenze (epic 6/7, epic 12 story 12.11) — AirOps-native, port of
 * `docs/design-reference/airops/src/ScadenzeView.jsx`. Two faces (Contesto,
 * unchanged since story 6.2): `expiries.manage` (ADMIN-only) gets the full
 * registry; everyone else (own-access, `self.read`) gets "Le mie scadenze".
 * Story 12.13 (ratifica utente 4b) retired the titolare-facing
 * propose/staff-decide queue this page used to also render.
 */
export default async function ExpiriesPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const actor = await getRegistryActor();
  if (!actor) {
    redirect({ href: '/login', locale });
    return;
  }

  const canManage = hasPermission(actor, 'expiries.manage');
  if (!canManage && !hasPermission(actor, 'self.read')) {
    redirect({ href: '/dashboard', locale });
    return;
  }

  const t = await getTranslations('ExpiriesPage');
  const tExport = await getTranslations('Export');
  const displayLocale: 'it' | 'en' = locale === 'en' ? 'en' : 'it';

  if (canManage) {
    const canTriggerReminders = hasPermission(actor, 'settings.manage');
    const canChargeMembershipFee = hasPermission(actor, 'finance.manage');

    const window = sanitizeWindow(sp.window);
    const category = sanitizeCategory(sp.category) || undefined;
    const expiryTypeId = sp.expiryTypeId || undefined;
    const personQuery = sp.personQuery || undefined;

    const registryQuery = {
      ...(window !== 'all' ? { window } : {}),
      category,
      expiryTypeId,
      personQuery,
      pageSize: REGISTRY_PAGE_SIZE,
    };
    let page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
    const currency = getCurrencySettings();
    const [firstPage, windowCounts, tierCounts, membershipFeeCents, reference] = await Promise.all([
      currency.then(settings => listAllExpiries(actor, { ...registryQuery, page }, settings)),
      currency.then(settings => getExpiryWindowCounts(actor, { category, expiryTypeId, personQuery, page: 1, pageSize: REGISTRY_PAGE_SIZE }, settings)),
      currency.then(settings => getExpiryTierCounts(actor, settings)),
      getMembershipFeeCents(actor),
      getExpiryReference(actor),
    ]);
    let registryResult = firstPage;
    const registryLastPage = Math.max(1, Math.ceil(registryResult.total / REGISTRY_PAGE_SIZE));
    if (page > registryLastPage) {
      page = registryLastPage;
      registryResult = await listAllExpiries(actor, { ...registryQuery, page }, await currency);
    }
    const registryTotalPages = Math.max(1, Math.ceil(registryResult.total / REGISTRY_PAGE_SIZE));

    // Story 15.7, ratifica R-15.7-k(1): the export now carries the SAME
    // filters as the list. It used to send `expiryTypeId` alone, so an admin
    // who had searched "Rossi" inside the ≤7 days window still downloaded
    // every scadenza of that type — a file that silently disagrees with the
    // screen it was exported from. `listAllExpiriesQuerySchema` already
    // accepts both fields; `window: 'all'` is not one of its values (it is
    // the ABSENCE of the filter), same shape as `registryQuery` above.
    const exportFilterQuery = { ...(window !== 'all' ? { window } : {}), category, expiryTypeId, personQuery, scope: undefined, status: undefined };
    const exportHref = buildExportHref('/api/v1/expiries', exportFilterQuery, locale);
    const exportPdfHref = buildPdfExportHref('/api/v1/expiries/pdf', exportFilterQuery, locale);

    const filters: ScadenzeFilters = { window, category: category ?? '', expiryTypeId: expiryTypeId ?? '', personQuery: personQuery ?? '' };

    // The currency row's "Certificato" (story 19.7b, AD-3): an ICU plural, so
    // it is resolved HERE, on the server, and handed over by row id.
    const currencyDetails = Object.fromEntries(
      registryResult.items.flatMap((item) =>
        item.currency === null ? [] : [[item.id, t('registry.currency.detail', { count: item.currency.flightsInWindow, days: item.currency.windowDays })]],
      ),
    );

    return (
        <ScadenzeRegistry
          userId={actor.userId}
          referenceVersion={reference.version}
          tierCounts={tierCounts}
          membershipFeeCents={membershipFeeCents}
          items={registryResult.items}
          currencyDetails={currencyDetails}
          page={page}
          totalPages={registryTotalPages}
          totalShown={registryResult.total}
          windowCounts={windowCounts}
          filters={filters}
          canTriggerReminders={canTriggerReminders}
          canForce={hasPermission(actor, 'requirements.force')}
          canChargeMembershipFee={canChargeMembershipFee}
          exportHref={exportHref}
          exportPdfHref={exportPdfHref}
          exportPdfUnavailable={registryResult.total > PDF_EXPORT_MAX_ROWS ? tExport('pdfRowsTooLarge', { max: PDF_EXPORT_MAX_ROWS }) : undefined}
          exportXlsUnavailable={registryResult.total > EXPORT_MAX_ROWS ? tExport('xlsRowsTooLarge', { max: EXPORT_MAX_ROWS }) : undefined}
          locale={displayLocale}
          labels={{
            cardTitle: t('registry.cardTitle'),
            segmented: {
              win60: t('registry.segmented.win60'),
              win30: t('registry.segmented.win30'),
              win7: t('registry.segmented.win7'),
              expired: t('registry.segmented.expired'),
              all: t('registry.segmented.all'),
            },
            filters: {
              categoryLabel: t('registry.filters.categoryLabel'),
              category: {
                all: t('registry.filters.category.all'),
                MEDICAL: t('registry.filters.category.MEDICAL'),
                RATING: t('registry.filters.category.RATING'),
                MEMBERSHIP: t('registry.filters.category.MEMBERSHIP'),
                CURRENCY: t('registry.filters.category.CURRENCY'),
              },
              allTypes: t('registry.filters.allTypes'),
              allPilots: t('registry.filters.allPilots'),
              pilot: t('registry.filters.pilot'),
              personSearchPlaceholder: t('registry.filters.personSearchPlaceholder'),
              reset: t('registry.filters.reset'),
            },
            table: {
              pilot: t('registry.table.pilot'),
              type: t('registry.table.type'),
              certificate: t('registry.table.certificate'),
              expiresAt: t('registry.table.expiresAt'),
              daysLeft: t('registry.table.daysLeft'),
              status: t('registry.table.status'),
              empty: t('registry.table.empty'),
            },
            category: {
              MEDICAL: t('registry.category.MEDICAL'),
              RATING: t('registry.category.RATING'),
              MEMBERSHIP: t('registry.category.MEMBERSHIP'),
              CURRENCY: t('registry.category.CURRENCY'),
            },
            statCards: {
              expired: t('registry.statCards.expired'),
              expiredNote: t('registry.statCards.expiredNote'),
              within7: t('registry.statCards.within7'),
              within7Note: t('registry.statCards.within7Note'),
              within30: t('registry.statCards.within30'),
              within30Note: t('registry.statCards.within30Note'),
              within60: t('registry.statCards.within60'),
              within60Note: t('registry.statCards.within60Note'),
            },
            status: {
              expired: t('registry.status.expired'),
              within7: t('registry.status.within7'),
              within30: t('registry.status.within30'),
              within60: t('registry.status.within60'),
              ok: t('registry.status.ok'),
            },
            daysAgoSuffix: t('registry.daysAgoSuffix'),
            daysSuffix: t('registry.daysSuffix'),
            exportMenu: { label: t('registry.exportMenu.label'), xlsLabel: t('registry.exportMenu.xlsLabel'), pdfLabel: t('registry.exportMenu.pdfLabel') },
            // `sent`: `t.raw` — result counts interpolated CLIENT-SIDE (same rationale as `shown` above).
            reminders: { disabled: t('registry.reminders.disabled'), changed: t('registry.reminders.changed'), button: t('registry.reminders.button'), sent: t.raw('registry.reminders.sent') as string, error: t('registry.reminders.error') },
            membershipFee: {
              button: t('registry.membershipFee.button'),
              disabledHint: t('registry.membershipFee.disabledHint'),
              modalTitle: t('registry.membershipFee.modalTitle'),
              pilot: t('registry.membershipFee.pilot'),
              amount: t('registry.membershipFee.amount'),
              amountHint: t('registry.membershipFee.amountHint'),
              submit: t('registry.membershipFee.submit'),
              cancel: t('registry.membershipFee.cancel'),
              requiredPilot: t('registry.membershipFee.requiredPilot'),
              invalidAmount: t('registry.membershipFee.invalidAmount'),
              // `t.raw`: `{balance}`/`{expires}` interpolated CLIENT-SIDE (same rationale as `shown` above).
              success: t.raw('registry.membershipFee.success') as string,
              genericError: t('registry.membershipFee.genericError'),
            },
            pagination: { prev: '←', next: '→' },
            mobile: {
              openDetail: t('registry.mobile.openDetail'),
              close: t('registry.mobile.close'),
              notes: t('registry.mobile.notes'),
              scopeLabel: t('registry.mobile.scopeLabel'),
              scope: {
                PILOTS: t('registry.mobile.scope.PILOTS'),
                STUDENTS: t('registry.mobile.scope.STUDENTS'),
                INSTRUCTORS: t('registry.mobile.scope.INSTRUCTORS'),
                ALL: t('registry.mobile.scope.ALL'),
              },
              openPerson: t('registry.mobile.openPerson'),
              filters: t('registry.mobile.filters'),
              // `t.raw`: `{count}` is interpolated CLIENT-SIDE (the number of
              // active panel filters), same rationale as `shown` above.
              filtersCount: t.raw('registry.mobile.filtersCount') as string,
              moreActions: t('registry.mobile.moreActions'),
              filtersTitle: t('registry.mobile.filtersTitle'),
              apply: t('registry.mobile.apply'),
              empty: t('registry.mobile.empty'),
              noValue: t('registry.mobile.noValue'),
            },
          }}
        />
    );
  }

  // Own-access — "Le mie scadenze" (AC 2). An actor with no linked
  // `personId` has nothing of their own: an empty page, never a query
  // (same rule as `listFlights`'s own-access branch, story 5.4).
  const myExpiries = actor.personId !== null ? await listPersonExpiries(actor, actor.personId) : [];

  return (
    <main className="page">
      <div className="page-head">
        <div className="page-title-block">
          <h1>{t('titleOwn')}</h1>
          <div className="sub">{t('descriptionOwn')}</div>
        </div>
      </div>

      <MyExpiries
        expiries={myExpiries.map(toExpiryDto)}
        labels={{
          empty: t('own.empty'),
          table: {
            type: t('own.table.type'),
            expiresAt: t('own.table.expiresAt'),
            notes: t('own.table.notes'),
            noNotes: t('own.table.noNotes'),
            statusHeader: t('own.table.statusHeader'),
            status: {
              ok: t('own.table.status.ok'),
              expiring: t('own.table.status.expiring'),
              expired: t('own.table.status.expired'),
            },
            pendingBadge: t('own.table.pendingBadge'),
          },
          mobile: { openDetail: t('own.mobile.openDetail'), close: t('own.mobile.close') },
        }}
      />
    </main>
  );
}
