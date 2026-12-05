import { PICKER_LIMIT } from '@/lib/picker';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { KPI } from '@/components/ui/kpi';
import { Link, redirect } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { buildExportHref, buildPdfExportHref } from '@/lib/export-href';
import { EXPORT_MAX_ROWS, PDF_EXPORT_MAX_ROWS } from '@/lib/export-caps';
import { formatCents } from '@/lib/money';
import type { FlightTypeDto } from '@/lib/schemas/flights';
import { formatMinutes } from '@/lib/time';
import { canOfferBookingCreate } from '@/lib/booking-create-eligibility';
import { hasPermission } from '@/server/auth/rbac';
import { getSessionActor } from '@/server/auth/session';
import { NotFoundError } from '@/server/services/errors';
import { getAircraft, listAircraft } from '@/server/services/aircraft.service';
import { getAirfieldBranding } from '@/server/services/app-settings.service';
import { getFlightTotals, listFlights } from '@/server/services/flights.service';
import { listPeople } from '@/server/services/people.service';
import { getOwnInstructorProfileId } from '@/server/services/bookings.service';
import { getMe } from '@/server/services/me.service';
import { LogbookConsole, type LogbookFilters } from './logbook-console';

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    dateFrom?: string;
    dateTo?: string;
    aircraftId?: string;
    personId?: string;
    personQuery?: string;
    instructorPersonId?: string;
    flightType?: string;
  }>;
};


/** The registry's own page size (story 5.4, NFR-6; unchanged by story 12.8). */
const FLIGHTS_PAGE_SIZE = 20;

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FLIGHT_TYPES: readonly FlightTypeDto[] = ['TOURISM', 'SCHOOL'];

/** Hand-edited URL defense (same pattern as the legacy `flights/page.tsx#sanitizeDateParam`). */
function sanitizeDateParam(value: string | undefined): string | undefined {
  return value && DATE_ONLY_PATTERN.test(value) ? value : undefined;
}

function sanitizeFlightType(value: string | undefined): FlightTypeDto | undefined {
  return value && (FLIGHT_TYPES as readonly string[]).includes(value) ? (value as FlightTypeDto) : undefined;
}

/**
 * Logbook (story 12.8) — AirOps-native, replaces the legacy `/dashboard/flights`
 * (deleted by this story, hard, no redirect — ratifica utente 2). Same two
 * RBAC faces as before, decided by `flights.manage` (AD-5, `hasPermission`
 * here only decides what to RENDER — `listFlights` re-authorizes/re-scopes
 * regardless): an admin gets the full manager (filters, "Nuova voce",
 * Annulla/Modifica); everyone else gets a read-only own-access registry
 * (period/tipo only).
 *
 * KPI row + table "Totali" + header count (ratifica 3, review fix — MAJOR):
 * TRUE totals over the WHOLE filtered set, via
 * `flights.service.ts#getFlightTotals` (one aggregate query, same RBAC/WHERE
 * as `listFlights`) — NOT the current page's items (a page-scoped sum was
 * misleading: filtering to a month and landing on page 1 showed page 1's
 * totals, not the month's). The pagination/table itself still shows only the
 * current page's <=20 rows.
 */
export default async function LogbookPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const actor = await getSessionActor();
  if (!actor) {
    redirect({ href: '/login', locale });
    return;
  }
  const canManage = hasPermission(actor, 'flights.manage');
  if (!canManage && !hasPermission(actor, 'self.read')) {
    redirect({ href: '/dashboard', locale });
    return;
  }
  // Story 19.9 — `requirements.force` (ADMIN-only), the client-side mirror of
  // «Procedi comunque» (AD-5: the real check is server-side).
  const canForce = hasPermission(actor, 'requirements.force');

  const dateFrom = sanitizeDateParam(sp.dateFrom);
  const dateTo = sanitizeDateParam(sp.dateTo);
  const flightType = sanitizeFlightType(sp.flightType);
  const aircraftId = canManage ? (sp.aircraftId || undefined) : undefined;
  const personId = canManage ? (sp.personId || undefined) : undefined;
  const personQuery = canManage ? (sp.personQuery || undefined) : undefined;
  const instructorPersonIdParam = sp.instructorPersonId || undefined;
  const instructorPersonId = canManage
    ? instructorPersonIdParam
    : instructorPersonIdParam && instructorPersonIdParam === actor.personId
      ? instructorPersonIdParam
      : undefined;

  const branding = await getAirfieldBranding();

  let aircraftOptions: { id: string; registration: string; status: 'OPERATIONAL' | 'OUT_OF_SERVICE'; statusReason: string | null }[] = [];
  // Story 14.3, AC 2: `profiles` (active-only, pilot/student) travels with
  // the person picker's options so `FlightEditor` can force/lock Tipo volo
  // to SCHOOL for a person with only an active student profile.
  let personOptions: { id: string; firstName: string; lastName: string; profiles: { pilot: boolean; student: boolean } }[] = [];
  let instructorOptions: { id: string; firstName: string; lastName: string }[] = [];
  let aircraftFilterOptions: { id: string; registration: string; archived: boolean }[] = [];

  if (canManage) {
    const aircraftResult = await listAircraft(actor, { page: 1, pageSize: PICKER_LIMIT + 1, includeArchived: true });
    const pilotStudentResult = await listPeople(actor, { page: 1, pageSize: PICKER_LIMIT + 1, profile: 'pilot-or-student', includeArchived: false });
    const instructorResult = await listPeople(actor, { page: 1, pageSize: PICKER_LIMIT + 1, profile: 'instructor', includeArchived: false });

    const activeAircraft = await listAircraft(actor, { page: 1, pageSize: PICKER_LIMIT + 1, includeArchived: false });
    aircraftOptions = activeAircraft.items
      .filter((aircraft) => aircraft.archivedAt === null)
      // Story AOG-1a, AC 12: `status`/`statusReason` travel so the picker can NAME a grounded aircraft (still selectable — the deroga exists).
      .map((aircraft) => ({ id: aircraft.id, registration: aircraft.registration, status: aircraft.status, statusReason: aircraft.statusReason }));
    aircraftFilterOptions = aircraftResult.items.map((aircraft) => ({
      id: aircraft.id,
      registration: aircraft.registration,
      archived: aircraft.archivedAt !== null,
    }));
    if (aircraftId && !aircraftFilterOptions.some((option) => option.id === aircraftId)) {
      try {
        const current = await getAircraft(actor, aircraftId);
        aircraftFilterOptions.push({ id: current.id, registration: current.registration, archived: current.archivedAt !== null });
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
    personOptions = pilotStudentResult.items.map((person) => ({
      id: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      profiles: { pilot: person.profiles.pilot, student: person.profiles.student },
    }));
    instructorOptions = instructorResult.items.map((person) => ({ id: person.id, firstName: person.firstName, lastName: person.lastName }));
  }

  const flightsQuery = { pageSize: FLIGHTS_PAGE_SIZE, dateFrom, dateTo, aircraftId, personId, personQuery, instructorPersonId, flightType };
  let page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  let flightsResult = await listFlights(actor, { ...flightsQuery, page });
  const lastPage = Math.max(1, Math.ceil(flightsResult.total / FLIGHTS_PAGE_SIZE));
  if (page > lastPage) {
    page = lastPage;
    flightsResult = await listFlights(actor, { ...flightsQuery, page });
  }
  const totalPages = Math.max(1, Math.ceil(flightsResult.total / FLIGHTS_PAGE_SIZE));

  // The totals cover every matching flight, regardless of the requested page.
  const totals = await getFlightTotals(actor, { ...flightsQuery, page });

  // ISO-serialize (AD-8) — same fields as the legacy page.
  const items = flightsResult.items.map((flight) => ({
    ...flight,
    createdAt: flight.createdAt.toISOString(),
    updatedAt: flight.updatedAt.toISOString(),
    takeoffAt: flight.takeoffAt ? flight.takeoffAt.toISOString() : null,
    landingAt: flight.landingAt ? flight.landingAt.toISOString() : null,
    // Same ISO-serialize treatment as the other `Date` fields (API data, never shown — A10).
    forcedAt: flight.forcedAt ? flight.forcedAt.toISOString() : null,
  }));

  // The CTA is rendered only for an unfiltered empty registry. Keep its own
  // profile reads off the normal, populated Logbook path.
  const needsBookingOffer = items.length === 0 && !dateFrom && !dateTo && !aircraftId && !personId && !personQuery && !flightType && !instructorPersonId;
  const canManageAnyBooking = hasPermission(actor, 'bookings.manage.any');
  const canManageOwnBooking = hasPermission(actor, 'bookings.manage.own');
  const ownInstructorProfileId = needsBookingOffer && !canManageAnyBooking && canManageOwnBooking ? await getOwnInstructorProfileId(actor) : null;
  const ownMe = needsBookingOffer && !canManageAnyBooking && canManageOwnBooking && ownInstructorProfileId === null ? await getMe(actor) : null;
  const canBookFlight = canOfferBookingCreate({
    canManageAny: canManageAnyBooking,
    canManageOwn: canManageOwnBooking && needsBookingOffer,
    hasActivePilotProfile: ownMe?.person?.activePilotLicenseType != null,
    hasActiveInstructorProfile: ownInstructorProfileId !== null,
  });

  const filters: LogbookFilters = {
    dateFrom: dateFrom ?? '',
    dateTo: dateTo ?? '',
    aircraftId: aircraftId ?? '',
    personId: personId ?? '',
    personQuery: personQuery ?? '',
    flightType: flightType ?? '',
  };

  const baseFilterQuery = {
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(aircraftId ? { aircraftId } : {}),
    ...(personId ? { personId } : {}),
    ...(personQuery ? { personQuery } : {}),
    ...(flightType ? { flightType } : {}),
  };

  const displayLocale: 'it' | 'en' = locale === 'en' ? 'en' : 'it';
  const exportFilters = { ...baseFilterQuery, ...(instructorPersonId ? { instructorPersonId } : {}) };
  const exportHref = buildExportHref('/api/v1/flights', exportFilters, locale);
  const pdfExportHref = buildPdfExportHref('/api/v1/flights/pdf', exportFilters, locale);

  const t = await getTranslations('LogbookPage');
  const tExport = await getTranslations('Export');
  // Story AOG-1a, AC 12 — only for `form.outOfServiceSuffix`, reused verbatim from the booking form.
  const tBookings = await getTranslations('BookingsPage');

  return (
      <main className="page fold-logbook">
      <div className="page-head">
        <div className="page-title-block">
          <h1 className="fold-duplicate-title">{t('title')}</h1>
          <div className="sub">{canManage ? t('sub', { count: totals.count }) : t('subOwn', { count: totals.count })}</div>
        </div>
      </div>

      {instructorPersonId ? (
        <div
          style={{
            marginBottom: 16,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            border: '1px solid var(--border)',
            borderRadius: 8,
            background: 'var(--panel-2)',
            padding: '8px 14px',
            fontSize: 13,
          }}
          data-testid="flight-instructor-filter-banner"
        >
          <span>{t('filters.instructorActive')}</span>
          <Link href={{ pathname: '/dashboard/logbook', query: baseFilterQuery }} locale={locale as AppLocale} data-testid="flight-instructor-filter-clear" className="fld-label" style={{ textTransform: 'none', textDecoration: 'underline' }}>
            {t('filters.instructorClear')}
          </Link>
        </div>
      ) : null}

      <div className="kpi-row kpi-row-four">
        <KPI label={t('kpi.entries')} value={totals.count} />
        <KPI label={t('kpi.hours')} value={formatMinutes(totals.minutes)} />
        <KPI label={t('kpi.movements')} value={`${totals.takeoffs} / ${totals.landings}`} />
        <KPI label={t('kpi.revenue')} value={formatCents(totals.revenueCents, displayLocale)} />
      </div>

      <LogbookConsole
        key={JSON.stringify({ page, ...exportFilters })}
        canManage={canManage}
        canBookFlight={canBookFlight}
        studentOnly={actor.roles.includes('STUDENT') && !canBookFlight}
        canForce={canForce}
        items={items}
        totals={totals}
        page={page}
        totalPages={totalPages}
        filters={filters}
        instructorPersonId={instructorPersonId ?? ''}
        aircraftOptions={aircraftOptions}
        personOptions={personOptions}
        instructorOptions={instructorOptions}
        aircraftFilterOptions={aircraftFilterOptions}
        airfieldName={branding.name}
        moneyLocale={displayLocale}
        locale={displayLocale}
        exportHref={exportHref}
        pdfExportHref={pdfExportHref}
        exportPdfUnavailable={flightsResult.total > PDF_EXPORT_MAX_ROWS ? tExport('pdfRowsTooLarge', { max: PDF_EXPORT_MAX_ROWS }) : undefined}
        exportXlsUnavailable={flightsResult.total > EXPORT_MAX_ROWS ? tExport('xlsRowsTooLarge', { max: EXPORT_MAX_ROWS }) : undefined}
        labels={{
          cardTitle: t('cardTitle'),
          newEntry: t('newEntry'),
          empty: t('table.empty'),
          exportMenu: { label: t('exportMenu.label'), xlsLabel: t('exportMenu.xlsLabel'), pdfLabel: t('exportMenu.pdfLabel') },
          pagination: { prev: '←', next: '→' },
          flightTypes: { private: t('flightTypes.private'), school: t('flightTypes.school') },
          table: {
            date: t('table.date'),
            route: t('table.route'),
            pilot: t('table.pilot'),
            aircraft: t('table.aircraft'),
            type: t('table.type'),
            hours: t('table.hours'),
            takeoffs: t('table.takeoffs'),
            landings: t('table.landings'),
            amount: t('table.amount'),
            pic: t('table.pic'),
            actions: t('table.actions'),
            totals: t('table.totals'),
            soloSuffix: t('table.soloSuffix'),
            noInstructor: t('table.noInstructor'),
            noValue: t('table.noValue'),
            noCharge: t('table.noCharge'),
            cancelAction: t('table.cancelAction'),
            correctAction: t('table.correctAction'),
          },
          filters: {
            dateFrom: t('filters.dateFrom'),
            dateTo: t('filters.dateTo'),
            aircraft: t('filters.aircraft'),
            allAircraft: t('filters.allAircraft'),
            person: t('filters.person'),
            personSearchPlaceholder: t('filters.personSearchPlaceholder'),
            flightType: t('filters.flightType'),
            allTypes: t('filters.allTypes'),
            archivedSuffix: t('filters.archivedSuffix'),
            reset: t('filters.reset'),
          },
          editor: {
            newTitle: t('editor.newTitle'),
            newSubtitle: t('editor.newSubtitle'),
            correctTitle: t('editor.correctTitle'),
            closeLabel: t('editor.closeLabel'),
            cancel: t('editor.cancel'),
            submit: t('editor.submit'),
            correctSubmit: t('editor.correctSubmit'),
            conflictError: t('editor.conflictError'),
            notFoundError: t('editor.notFoundError'),
            concurrentEditError: t('editor.concurrentEditError'),
            requiredField: t('editor.requiredField'),
            invalidCycles: t('editor.invalidCycles'),
            fields: {
              aircraft: t('editor.fields.aircraft'),
              noAircraftAvailable: t('editor.fields.noAircraftAvailable'),
              person: t('editor.fields.person'),
              noPersonAvailable: t('editor.fields.noPersonAvailable'),
              instructor: t('editor.fields.instructor'),
              noInstructor: t('editor.fields.noInstructor'),
              flightDate: t('editor.fields.flightDate'),
              flightType: t('editor.fields.flightType'),
              soloMode: t('editor.fields.soloMode'),
              soloModes: { dual: t('editor.fields.soloModes.dual'), solo: t('editor.fields.soloModes.solo') },
              noCharge: t('editor.fields.noCharge'),
              noChargeModes: { charged: t('editor.fields.noChargeModes.charged'), noCharge: t('editor.fields.noChargeModes.noCharge') },
              chargeHint: t('editor.fields.chargeHint'),
              noChargeHint: t('editor.fields.noChargeHint'),
              studentOnlyHint: t('editor.fields.studentOnlyHint'),
              // `t.raw`: the {type} placeholder is filled CLIENT-side by the editor —
              // plain `t()` fails ICU formatting and renders the key path instead
              // (lezione fix post-epic-13, HANDOFF).
              studentOnlyCorrectionHint: t.raw('editor.fields.studentOnlyCorrectionHint'),
              departure: t('editor.fields.departure'),
              arrival: t('editor.fields.arrival'),
              takeoffTime: t('editor.fields.takeoffTime'),
              landingTime: t('editor.fields.landingTime'),
              computedDuration: t('editor.fields.computedDuration'),
              takeoffs: t('editor.fields.takeoffs'),
              landings: t('editor.fields.landings'),
            },
            flightTypes: { private: t('flightTypes.private'), school: t('flightTypes.school') },
            errors: {
              FLIGHT_TIMES_INVALID: t('editor.errors.FLIGHT_TIMES_INVALID'),
              NO_AIRCRAFT_RATE: t('editor.errors.NO_AIRCRAFT_RATE'),
              NO_INSTRUCTOR_RATE: t('editor.errors.NO_INSTRUCTOR_RATE'),
              SCHOOL_FLIGHT_REQUIRES_INSTRUCTOR: t('editor.errors.SCHOOL_FLIGHT_REQUIRES_INSTRUCTOR'),
              SOLO_REQUIRES_SCHOOL: t('editor.errors.SOLO_REQUIRES_SCHOOL'),
              STUDENT_FLIGHT_MUST_BE_SCHOOL: t('editor.errors.STUDENT_FLIGHT_MUST_BE_SCHOOL'),
              AIRCRAFT_ARCHIVED: t('editor.errors.AIRCRAFT_ARCHIVED'),
              PERSON_ARCHIVED: t('editor.errors.PERSON_ARCHIVED'),
              PERSON_NOT_PILOT_OR_STUDENT: t('editor.errors.PERSON_NOT_PILOT_OR_STUDENT'),
              INSTRUCTOR_NOT_FOUND: t('editor.errors.INSTRUCTOR_NOT_FOUND'),
              INSTRUCTOR_SAME_AS_PILOT: t('editor.errors.INSTRUCTOR_SAME_AS_PILOT'),
              FLIGHT_DATE_IN_FUTURE: t('editor.errors.FLIGHT_DATE_IN_FUTURE'),
              // Story 16.2, AC 18 — `{date}`/`{from}`/`{to}` filled CLIENT-side (the conflicting flight's own instants), same reasoning.
              FLIGHT_OVERLAP: t.raw('editor.errors.FLIGHT_OVERLAP'),
              generic: t('editor.errors.generic'),
            },
            result: {
              title: t('editor.result.title'),
              updatedTitle: t('editor.result.updatedTitle'),
              noCharge: t('editor.result.noCharge'),
              minutes: t('editor.result.minutes'),
              aircraftRate: t('editor.result.aircraftRate'),
              aircraftAmount: t('editor.result.aircraftAmount'),
              instructorRate: t('editor.result.instructorRate'),
              instructorAmount: t('editor.result.instructorAmount'),
              total: t('editor.result.total'),
              newBalance: t('editor.result.newBalance'),
              balanceAlert: t('editor.result.balanceAlert'),
            },
            // Story AOG-1a, AC 12: the SAME key the booking form uses — one string, so the two forms can never drift apart on the same fact.
            outOfServiceSuffix: tBookings.raw('form.outOfServiceSuffix') as string,
            picker: { placeholder: t('picker.placeholder'), noResults: t('picker.noResults') },
          },
          mobile: {
            openDetail: t('mobile.openDetail'),
            close: t('mobile.close'),
            back: t('mobile.back'),
            route: t('mobile.route'),
            instructor: t('mobile.instructor'),
            takeoffs: t('mobile.takeoffs'),
            landings: t('mobile.landings'),
            times: t('mobile.times'),
            // `t.raw`: the {name} placeholder is filled CLIENT-side, like `filtersCount` below.
            instructorLine: t.raw('mobile.instructorLine'),
            filters: t('mobile.filters'),
            // `t.raw`: the {count} placeholder is filled CLIENT-side (same
            // reasoning as `editor.fields.studentOnlyCorrectionHint` above).
            filtersCount: t.raw('mobile.filtersCount'),
            moreActions: t('mobile.moreActions'),
            filtersTitle: t('mobile.filtersTitle'),
            apply: t('mobile.apply'),
          },
          cancelModal: {
            title: t('cancelModal.title'),
            // `t.raw`: the {person} placeholder is filled CLIENT-side (same
            // reasoning as `editor.fields.studentOnlyCorrectionHint` above).
            warning: t.raw('cancelModal.warning') as string,
            submit: t('cancelModal.submit'),
            close: t('cancelModal.close'),
            conflictError: t('cancelModal.conflictError'),
            notFoundError: t('cancelModal.notFoundError'),
            genericError: t('cancelModal.genericError'),
            success: t('cancelModal.success'),
          },
        }}
      />
    </main>
  );
}
