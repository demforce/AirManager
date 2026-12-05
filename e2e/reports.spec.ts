// This spec WRITES a GLOBAL `sched.*` AppSetting row (the `fleetUtilization`
// test below) and runs in the `reports` Playwright project, serialized after
// `booking-window` (playwright.config.ts) — story 15.8b, R-15.8b-f. Until then
// it ran in the main `fullyParallel` project and left an 07:00-21:00 window
// behind: the TD registered since 14.4, aggravated by 15.4 (every `moveBooking`
// in the suite inherits that window, so the "today" fixtures of
// `mobile-planning` fall outside it when the suite runs before ~07:20 or after
// ~20:40 Rome). The `afterAll` below restores the same permissive window
// `settings.spec.ts` restores. Running this file alone locally:
// `npx playwright test reports.spec.ts --no-deps` (otherwise Playwright first
// runs its `chromium`/`settings`/`booking-window` dependencies).
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ensureValidSeedExpiries, todayRome } from './helpers';
import { seedAircraftRate, seedInstructorRate } from './db-fixtures';

/**
 * Statistiche / reports (epic 12, story 12.10, AC 4). `stats.service.ts`
 * aggregates over the WHOLE current Rome month/year, shared with every
 * other e2e spec run in the same CI window — a plain "register this fixture
 * then assert the ABSOLUTE KPI value" would be flaky under `fullyParallel`.
 * Every uniquely-identified row (fleet by registration, instructor/pilot by
 * a random-suffixed name) is asserted EXACTLY (no other spec can produce a
 * colliding registration/name); the shared aggregate KPIs (`kpis.*`,
 * `movementMix[].count`) are asserted as a BEFORE/AFTER DELTA instead — same
 * pattern `billing.spec.ts`'s "KPI row is the TRUE current-month aggregate"
 * test already uses for the identical shared-aggregate problem.
 */

const ADMIN_EMAIL = 'admin@airmanager.local';
const PILOT_EMAIL = 'pilot@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/reports.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example) — migrate + seed the DB first.');
}

const RATE_VALID_FROM = '2020-01-01';

async function loginExpectingDashboard(page: Page, email: string, password: string = SEED_PASSWORD!): Promise<void> {
  await page.goto('/it/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/it\/dashboard$/);
}

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function uniqueRegistration(prefix: string): string {
  return `I-${prefix}${uniqueSuffix().replace(/[^A-Za-z0-9]/g, '').slice(-6).toUpperCase()}`;
}

/** `YYYY-MM-DD` "today" in UTC — the same convention `flight-log.spec.ts#registerFlight` relies on (`T10:00:00.000Z`, comfortably clear of any midnight boundary). */
async function createPilotPerson(page: Page, tag: string): Promise<{ personId: string; firstName: string; lastName: string }> {
  const suffix = uniqueSuffix();
  const firstName = 'Reports';
  const lastName = `${tag}-${suffix}`;
  const personResponse = await page.request.post('/api/v1/people', { data: { firstName, lastName } });
  expect(personResponse.status()).toBe(201);
  const person = (await personResponse.json()) as { id: string };
  const profileResponse = await page.request.put(`/api/v1/people/${person.id}/profiles/pilot`, {
    data: { licenseNumber: `IT-PPL-${suffix}`, licenseType: 'PPL(A)' },
  });
  expect(profileResponse.status()).toBe(200);
  // Story 14.4 blast-radius fixture fix — see `ensureValidSeedExpiries`'s own doc-comment (e2e/helpers.ts).
  await ensureValidSeedExpiries(page, person.id, 'PILOTS');
  return { personId: person.id, firstName, lastName };
}

async function createInstructorPerson(page: Page, tag: string): Promise<{ personId: string; firstName: string; lastName: string }> {
  const suffix = uniqueSuffix();
  const firstName = 'Istruttore';
  const lastName = `Rep-${tag}-${suffix}`;
  const personResponse = await page.request.post('/api/v1/people', { data: { firstName, lastName } });
  expect(personResponse.status()).toBe(201);
  const person = (await personResponse.json()) as { id: string };
  const profileResponse = await page.request.put(`/api/v1/people/${person.id}/profiles/instructor`, { data: { ratings: 'FI(A)' } });
  expect(profileResponse.status()).toBe(200);
  // Story 14.4 blast-radius fixture fix — see `ensureValidSeedExpiries`'s own doc-comment (e2e/helpers.ts).
  await ensureValidSeedExpiries(page, person.id, 'INSTRUCTORS');
  return { personId: person.id, firstName, lastName };
}

async function createAircraftWithRate(page: Page, priceCents: number): Promise<{ id: string; registration: string }> {
  const registration = uniqueRegistration('RP');
  const aircraftResponse = await page.request.post('/api/v1/aircraft', {
    data: { registration, type: 'Ultraleggero 3 assi', model: 'Test Model' },
  });
  expect(aircraftResponse.status()).toBe(201);
  const aircraft = (await aircraftResponse.json()) as { id: string };
  await seedAircraftRate(aircraft.id, { studentPriceCents: priceCents, pilotPriceCents: priceCents, validFrom: RATE_VALID_FROM });
  return { id: aircraft.id, registration };
}

async function createInstructorRate(page: Page, instructorPersonId: string, priceCentsPerHour: number): Promise<void> {
  await seedInstructorRate(instructorPersonId, { priceCentsPerHour, validFrom: RATE_VALID_FROM });
}

type RegisterFlightParams = {
  aircraftId: string;
  personId: string;
  instructorPersonId?: string;
  flightType: 'TOURISM' | 'SCHOOL';
  minutes: number;
  /** Story 16.2 — the takeoff clock time (UTC, `HH:MM`); defaults to `10:00`, what every pre-existing call site used implicitly. The DAY deliberately stays "today": these KPIs are the CURRENT Rome month's, so only the HOUR may move to keep two flights on the same aircraft from overlapping. */
  takeoffTimeUtc?: string;
};

/** Same `takeoffAt`/`landingAt` wire shape as `flight-log.spec.ts#registerFlight` — `flightDate` is TODAY (UTC, `T10:00Z`), so the flight always lands in the CURRENT Rome month (`getStats`'s default `ref`). Charges live under `flight.breakdown.*` (`flights.service.ts#toListItem`); `instructorAmountCents` is OMITTED (not `null`) when there is no instructor, normalized here to `0`. */
async function registerFlight(page: Page, params: RegisterFlightParams): Promise<{ id: string; aircraftAmountCents: number; instructorAmountCents: number }> {
  const takeoffAt = `${todayRome()}T${params.takeoffTimeUtc ?? '10:00'}:00.000Z`;
  const landingAt = new Date(new Date(takeoffAt).getTime() + params.minutes * 60_000).toISOString();
  const response = await page.request.post('/api/v1/flights', {
    data: {
      aircraftId: params.aircraftId,
      personId: params.personId,
      ...(params.instructorPersonId ? { instructorPersonId: params.instructorPersonId } : {}),
      departureAirfield: 'Base Airfield',
      arrivalAirfield: 'Base Airfield',
      takeoffAt,
      landingAt,
      flightType: params.flightType,
      force: true,
    },
  });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { flight: { id: string; breakdown: { aircraftAmountCents: number; instructorAmountCents?: number } } };
  return {
    id: body.flight.id,
    aircraftAmountCents: body.flight.breakdown.aircraftAmountCents,
    instructorAmountCents: body.flight.breakdown.instructorAmountCents ?? 0,
  };
}

type StatsDto = {
  kpis: { revenueCents: number; flightMinutes: number; movements: number; fleetUtilization: number | null };
  series: { months: string[]; revenueCents: number[]; flightMinutes: number[] };
  movementMix: { key: 'SCHOOL' | 'TOURISM'; count: number }[];
  rankings: Record<string, { items: RankItem[]; total: number }>;

};

type RankItem = { key: string; label: string; minutes: number; cents: number | null };

async function findRankItem(page: Page, rank: string, key: string): Promise<RankItem | undefined> {
  for (let pageNumber = 1; ; pageNumber++) {
    const response = await page.request.get(`/api/v1/stats/rankings?period=month&rank=${rank}&pageSize=100&page=${pageNumber}`);
    expect(response.status()).toBe(200);
    const result = (await response.json()) as { items: RankItem[]; total: number };
    const item = result.items.find((row) => row.key === key);
    if (item || !result.items.length || pageNumber * 100 >= result.total) return item;
  }
}

async function fetchStats(page: Page, period: 'month' | 'year'): Promise<StatsDto> {
  const response = await page.request.get(`/api/v1/stats?period=${period}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as StatsDto;
}

function mixCount(stats: StatsDto, key: StatsDto['movementMix'][number]['key']): number {
  return stats.movementMix.find((m) => m.key === key)?.count ?? 0;
}

function formatCentsIt(cents: number): string {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(cents / 100);
}

function formatMinutesHm(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}`;
}

/** Same permissive baseline as `settings.spec.ts`/`booking-window.spec.ts`: a PUT has no unset, so restoring a maximally permissive window is the only way to neutralise the one the `fleetUtilization` test writes (story 15.8b, R-15.8b-f). */
const PERMISSIVE_SCHEDULING = { openTime: '00:00', closeTime: '23:59', minSlotMinutes: 30, turnaroundMinutes: 0, maxAdvanceDays: 3650 };

test.describe('Reports / Statistiche (story 12.10)', () => {
  test.afterAll(async ({ browser }) => {
    // Story 15.8b (R-15.8b-f): the `fleetUtilization` test needs `sched.*`
    // CONFIGURED, and until this story nothing ever put it back — read back
    // here, not assumed.
    const context = await browser.newContext();
    const page = await context.newPage();
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const put = await page.request.put('/api/v1/settings/scheduling', { data: PERMISSIVE_SCHEDULING });
    expect(put.status()).toBe(200);
    const readBack = await page.request.get('/api/v1/settings/scheduling');
    expect(await readBack.json()).toMatchObject(PERMISSIVE_SCHEDULING);
    await context.close();
  });

  test('a real fixture (2 flights) moves the KPIs/mix by EXACTLY the right delta, and populates fleet/instructor/topPilot rows exactly (AC 1/3/4)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const before = await fetchStats(page, 'month');

    const pilot = await createPilotPerson(page, 'Fixture');
    const instructor = await createInstructorPerson(page, 'Fixture');
    await createInstructorRate(page, instructor.personId, 4000); // 40,00 €/h
    const aircraft = await createAircraftWithRate(page, 15000); // 150,00 €/h

    // SCHOOL, 60 min: aircraft 15000c, instructor 4000c.
    const schoolFlight = await registerFlight(page, { aircraftId: aircraft.id, personId: pilot.personId, instructorPersonId: instructor.personId, flightType: 'SCHOOL', minutes: 60 });
    // TOURISM, 30 min: aircraft 7500c, no instructor. Story 16.2: takeoff at
    // 12:00 — same aircraft and same DAY as the SCHOOL flight above (the KPIs
    // asserted below are the current Rome month's, so the day must not move),
    // but 10:00->10:30 would now overlap its 10:00->11:00 (409
    // `FLIGHT_OVERLAP`).
    const tourismFlight = await registerFlight(page, {
      aircraftId: aircraft.id,
      personId: pilot.personId,
      flightType: 'TOURISM',
      minutes: 30,
      takeoffTimeUtc: '12:00',
    });

    const after = await fetchStats(page, 'month');

    const expectedFlightRevenue = schoolFlight.aircraftAmountCents + schoolFlight.instructorAmountCents + tourismFlight.aircraftAmountCents;
    expect(after.kpis.revenueCents - before.kpis.revenueCents).toBe(expectedFlightRevenue);
    expect(after.kpis.flightMinutes - before.kpis.flightMinutes).toBe(90);
    expect(after.kpis.movements - before.kpis.movements).toBe(2); // 2 flights
    expect(mixCount(after, 'SCHOOL') - mixCount(before, 'SCHOOL')).toBe(1);
    expect(mixCount(after, 'TOURISM') - mixCount(before, 'TOURISM')).toBe(1);
    expect(after.movementMix.map((mix) => mix.key)).toEqual(['SCHOOL', 'TOURISM']);

    // Uniquely-identified rows: exact assertions, no delta needed.
    const fleetRow = await findRankItem(page, 'fleet-hours', aircraft.id);
    expect(fleetRow).toEqual({ key: aircraft.id, label: aircraft.registration, minutes: 90, cents: schoolFlight.aircraftAmountCents + tourismFlight.aircraftAmountCents });

    const instructorName = `${instructor.firstName} ${instructor.lastName}`;
    const instructorRow = await findRankItem(page, 'instructor-hours', instructor.personId);
    // Story 16.5 (R-16-k): this instructor has no payout rate, so the flight froze 0 — an owed of 0, never null.
    expect(instructorRow).toEqual({ key: instructor.personId, label: instructorName, minutes: 60, cents: 0 });

    const pilotName = `${pilot.firstName} ${pilot.lastName}`;
    const topPilotRow = await findRankItem(page, 'pilot-spent', pilot.personId);
    expect(topPilotRow).toEqual({ key: pilot.personId, label: pilotName, minutes: 90, cents: expectedFlightRevenue });

    // The page itself (period=month) renders these SAME `after` numbers.
    await page.goto('/it/dashboard/reports?period=month');
    await expect(page.getByTestId('reports-period-month')).toHaveClass(/on/);
    const kpiValues = page.locator('.kpi-row .kpi .kpi-value');
    await expect(kpiValues.nth(0)).toContainText(formatCentsIt(after.kpis.revenueCents));
    // Decisione PO sulla review 16.6a: the same `getLedgerRevenueCents` number is «Ricavi maturati» everywhere.
    await expect(page.locator('.kpi-row .kpi .kpi-label').nth(0)).toHaveText('Ricavi maturati');
    await expect(page.locator('.card-title').filter({ hasText: /^Ricavi maturati$/ })).toHaveCount(1);
    await expect(kpiValues.nth(1)).toContainText(formatMinutesHm(after.kpis.flightMinutes));
    await expect(kpiValues.nth(2)).toContainText(String(after.kpis.movements));

    const renderedFleet = page.locator('[data-testid^="reports-fleet-row-"] .util-value');
    await expect(renderedFleet).toHaveText(after.rankings.fleetHours!.items.map((item) => formatMinutesHm(item.minutes)));
    const pilots = page.getByTestId('reports-rank-pilots');
    await pilots.getByRole('button', { name: 'Spesa' }).click();
    await expect(pilots.locator('.util-value')).toHaveText(after.rankings.pilotSpent!.items.map((item) => formatCentsIt(item.cents ?? 0)));

  });

  test('toggling month/year switches the chart series length (6 vs 12 points) and the active segmented button (AC 3/4)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    await page.goto('/it/dashboard/reports');
    // Default is YEAR (matches the prototype's own default, AC 3).
    await expect(page.getByTestId('reports-period-year')).toHaveClass(/on/);
    await expect(page.getByTestId('reports-period-month')).not.toHaveClass(/on/);
    const yearSeriesResponse = await page.request.get('/api/v1/stats?period=year');
    const yearSeries = (await yearSeriesResponse.json()) as StatsDto;
    expect(yearSeries.series.months).toHaveLength(12);

    await page.getByTestId('reports-period-month').click();
    await expect(page).toHaveURL(/period=month/);
    await expect(page.getByTestId('reports-period-month')).toHaveClass(/on/);
    await expect(page.getByTestId('reports-period-year')).not.toHaveClass(/on/);
    const monthSeriesResponse = await page.request.get('/api/v1/stats?period=month');
    const monthSeries = (await monthSeriesResponse.json()) as StatsDto;
    expect(monthSeries.series.months).toHaveLength(6);
  });

  test('monthly chart data is readable by keyboard in both locales and periods', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    for (const [locale, period, width, label] of [
      ['it', 'month', 1366, 'Dati mensili'],
      ['en', 'year', 320, 'Monthly data'],
    ] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/${locale}/dashboard/reports?period=${period}`);
      const { series } = await fetchStats(page, period);
      const toggle = page.locator('summary').filter({ hasText: label });
      const table = page.getByRole('table', { name: label });
      await expect(toggle).toBeVisible();
      await expect(toggle).toBeEnabled();
      await expect(table).toBeHidden();
      const yearLink = page.getByTestId('reports-period-year');
      await yearLink.focus();
      await expect(yearLink).toBeFocused();
      await page.keyboard.press('Tab');
      // Chromium makes the horizontally scrollable KPI row a tab stop on narrow screens.
      if (await page.locator('.kpi-row:focus').count()) await page.keyboard.press('Tab');
      await expect(toggle).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(table).toBeVisible();
      await expect(table.getByRole('columnheader')).toHaveText(locale === 'it'
        ? ['Mese', 'Ricavi maturati', 'Ore volate (h:mm)']
        : ['Month', 'Earned revenue', 'Hours flown (h:mm)']);
      const intlLocale = locale === 'it' ? 'it-IT' : 'en-IE';
      const months = new Intl.DateTimeFormat(intlLocale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const euros = new Intl.NumberFormat(intlLocale, { style: 'currency', currency: 'EUR', useGrouping: 'always' });
      await expect(table.getByRole('rowheader')).toHaveText(series.months.map(month => months.format(new Date(`${month}-01T00:00:00Z`))));
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(period === 'month' ? 6 : 12);
      for (let i = 0; i < series.months.length; i++) {
        await expect(rows.nth(i).getByRole('cell')).toHaveText([euros.format(series.revenueCents[i]! / 100), formatMinutesHm(series.flightMinutes[i]!)]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await expect(toggle).toBeFocused();
      await page.keyboard.press('Space');
      await expect(table).toBeHidden();
    }
  });

  test('RBAC: a pilot is redirected away from the page, and the API answers 403 (AC 4)', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    await page.goto('/it/dashboard/reports');
    await expect(page).toHaveURL(/\/it\/dashboard$/);

    const response = await page.request.get('/api/v1/stats?period=month');
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  test('a future ref answers 422 (ratifica utente 3)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const nextYear = new Date().getUTCFullYear() + 1;
    const response = await page.request.get(`/api/v1/stats?period=month&ref=${nextYear}-01`);
    expect(response.status()).toBe(422);
    const body = await response.json();
    expect(body.error.code).toBe('STATS_REF_IN_FUTURE');
  });

  // --- fleetUtilization (story 12.11, AC 6 — closes ratifica utente 2 from 12.10) ---

  test('fleetUtilization: once sched.openTime/closeTime are configured, the API returns a number and the 4th KPI card renders (positive assertion — scheduling settings are process-wide and may already be configured by other specs, so absence is not asserted here)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const schedResponse = await page.request.put('/api/v1/settings/scheduling', {
      data: { openTime: '07:00', closeTime: '21:00', minSlotMinutes: 60, turnaroundMinutes: 15, maxAdvanceDays: 30 },
    });
    expect(schedResponse.status()).toBe(200);

    const statsResponse = await page.request.get('/api/v1/stats?period=month');
    const stats = (await statsResponse.json()) as StatsDto;
    expect(typeof stats.kpis.fleetUtilization).toBe('number');

    await page.goto('/it/dashboard/reports');
    const kpiValues = page.locator('.kpi-row .kpi .kpi-value');
    await expect(kpiValues).toHaveCount(4);
  });
});
