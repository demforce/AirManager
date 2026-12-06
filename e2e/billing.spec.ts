import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ensureValidSeedExpiries, todayRome, waitForDashboardContent } from './helpers';
import { seedAircraftRate } from './db-fixtures';
import { formatCents } from '../src/lib/money';
import type { BillingLiveSnapshot } from '../src/lib/billing-live';

const ADMIN_EMAIL = 'admin@airmanager.local';
const PILOT_EMAIL = 'pilot@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/billing.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example).');
}

async function loginExpectingDashboard(page: Page, email: string): Promise<void> {
  await page.goto('/it/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/it\/dashboard$/);
}

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Run-unique day, SAFELY IN THE PAST (story 16.6a, R-16-h): a top-up or a cash
 * movement dated after today is a 422 `EFFECTIVE_DATE_IN_FUTURE`, as a future
 * flight is for `uniquePastDateOnly` below. A pair is drawn from 2000-01-02 ..
 * 2009-12-31 (3 651 pairs), a band no other fixture writes in: the seed's cash
 * rows are 2019, `account-statement-period.spec.ts` uses 2010 and 2012,
 * `uniquePastDateOnly` 2020-2022, and 2000-01-01 is the treasury opening date
 * (`treasury-settings.spec.ts#SAFE_OPENING_DATE`). It is a LOW collision
 * probability, not an isolation: the tests filter the GLOBAL books by date, so
 * two draws of the same pair (this run's, or a previous run's on a DB that was
 * not reset) see each other's rows. Top-ups and cash movements read no rate,
 * so no 2020 floor.
 */
function dateAt(daysBeforeBase: number): string {
  return new Date(Date.UTC(2009, 11, 31) - daysBeforeBase * 86_400_000).toISOString().slice(0, 10);
}

function uniqueDatePair(): { day1: string; day2: string } {
  const dayOffset = Math.floor(Math.random() * 3_651);
  // day1 < day2: `dateAt` counts BACKWARD, so the larger offset is the earlier day.
  return { day1: dateAt(dayOffset + 1), day2: dateAt(dayOffset) };
}

/**
 * A run-unique isolation date SAFELY IN THE PAST and after 2020 (`dateAt`'s
 * band is older than any rate) — `registerFlight` rejects a
 * future `takeoffAt` with a 422 `FLIGHT_DATE_IN_FUTURE`
 * (`flights.service.ts`), so any scenario involving a real flight charge
 * needs a past isolation date instead. Counts backward from a fixed 2022
 * epoch, capped so it never goes earlier than `createAircraftWithRate`'s own
 * `validFrom` (`2020-01-01`, or the rate lookup finds none) — and stays
 * clear of the exact `PAST_DATE = '2020-01-01'` constant several OTHER spec
 * files share, for the same low-collision-probability reason `dateAt` is.
 */
function uniquePastDateOnly(): string {
  const dayOffset = Math.floor(Math.random() * 700);
  return new Date(Date.UTC(2022, 0, 1) - dayOffset * 86_400_000).toISOString().slice(0, 10);
}

/** Today, `YYYY-MM-DD` (server clock, UTC) — the three riquadri (story Billing-2, AC 1) are ALWAYS the current calendar month, never date-filterable, so a scenario that verifies their arithmetic must be dated today. */
async function createPilotPerson(page: Page, tag: string): Promise<{ personId: string; firstName: string; lastName: string }> {
  const suffix = uniqueSuffix();
  const firstName = 'Billing';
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

/** Creates a fresh instructor person (active profile only — `recordPayout` doesn't require an accrued "owed" balance). */
async function createInstructorPerson(page: Page, tag: string): Promise<{ personId: string; firstName: string; lastName: string }> {
  const suffix = uniqueSuffix();
  const firstName = 'Istruttore';
  const lastName = `${tag}-${suffix}`;
  const personResponse = await page.request.post('/api/v1/people', { data: { firstName, lastName } });
  expect(personResponse.status()).toBe(201);
  const person = (await personResponse.json()) as { id: string };
  const profileResponse = await page.request.put(`/api/v1/people/${person.id}/profiles/instructor`, { data: { ratings: 'FI(A)' } });
  expect(profileResponse.status()).toBe(200);
  return { personId: person.id, firstName, lastName };
}

/** Creates an aircraft with a rate in effect since a safely-past date (same pattern as `flight-delete-update.spec.ts`). */
async function createAircraftWithRate(page: Page, priceCents: number): Promise<{ id: string; registration: string }> {
  const suffix = uniqueSuffix();
  const registration = `I-BL${suffix}`.toUpperCase().slice(0, 20);
  const aircraftResponse = await page.request.post('/api/v1/aircraft', {
    data: { registration, type: 'Ultraleggero 3 assi', model: 'Test Model' },
  });
  expect(aircraftResponse.status()).toBe(201);
  const aircraft = (await aircraftResponse.json()) as { id: string };
  await seedAircraftRate(aircraft.id, { studentPriceCents: priceCents, pilotPriceCents: priceCents, validFrom: '2020-01-01' });
  return { id: aircraft.id, registration };
}

async function createCategory(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/v1/cash-categories', { data: { name } });
  expect(response.status()).toBe(201);
  const created = (await response.json()) as { id: string };
  return created.id;
}

async function recordTopUp(page: Page, personId: string, amountCents: number, effectiveDate: string, method: 'CASH' | 'BANK_TRANSFER' | 'POS' = 'BANK_TRANSFER'): Promise<void> {
  const response = await page.request.post(`/api/v1/people/${personId}/account/top-ups`, {
    data: { amountCents, paymentMethod: method, effectiveDate },
  });
  expect(response.status()).toBe(200);
}

async function recordCashMovement(page: Page, categoryId: string, amountCents: number, effectiveDate: string, description: string): Promise<void> {
  const response = await page.request.post('/api/v1/cash-movements', { data: { categoryId, amountCents, paymentMethod: 'CASH', effectiveDate, description } });
  expect(response.status()).toBe(201);
}

/** Registers a TOURISM flight charge via the API — the "volo" leg of the three-riquadri scenario (AC 6). */
async function registerTourismFlight(page: Page, aircraftId: string, personId: string, dateOnly: string, minutes: number): Promise<void> {
  const takeoffAt = `${dateOnly}T10:00:00.000Z`;
  const landingAt = new Date(new Date(takeoffAt).getTime() + minutes * 60_000).toISOString();
  const response = await page.request.post('/api/v1/flights', {
    data: { aircraftId, personId, departureAirfield: 'Base Airfield', arrivalAirfield: 'Base Airfield', flightType: 'TOURISM', takeoffAt, landingAt, force: true },
  });
  expect(response.status()).toBe(201);
}

async function accountBalance(page: Page, personId: string): Promise<number> {
  const response = await page.request.get(`/api/v1/people/${personId}/account`);
  const body = (await response.json()) as { balanceCents: number };
  return body.balanceCents;
}

function billingRows(page: Page) {
  return page.getByTestId('transaction-row');
}

function personOptionLabel(person: { firstName: string; lastName: string }): string {
  return `${person.lastName} ${person.firstName}`;
}

/** Same `SearchCombobox` typeahead helper as `flight-log.spec.ts`/`flights.spec.ts` (story TD-3). */
async function selectFromCombobox(combobox: Locator, query: string, optionLabel: string): Promise<void> {
  await combobox.click();
  await combobox.fill(query);
  await combobox.page().getByRole('option', { name: optionLabel, exact: true }).click();
}

async function gotoBilling(page: Page, query: Record<string, string>): Promise<void> {
  const params = new URLSearchParams(query);
  await page.goto(`/it/dashboard/billing?${params.toString()}`);
  await waitForDashboardContent(page, page.locator('.billing-head'));
}

/**
 * Parses an Intl-formatted EUR string (e.g. "1.234,56 €", "-40,00 €") back to
 * integer cents — test-only hardening (no application code touched), needed
 * to assert BEFORE/AFTER deltas on the three riquadri (AC 6) without knowing
 * the ambient baseline every other spec's run has left behind this month.
 */
function parseEuroText(text: string): number {
  const normalized = text.replace(/−/g, '-').replace(/[^\d,.-]/g, '');
  const cleaned = normalized.replace(/\./g, '').replace(',', '.');
  return Math.round(Number.parseFloat(cleaned) * 100);
}

async function panelValueCents(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  return parseEuroText(text);
}

test.describe('Unified billing ledger (Story 12.9; Entrate/Uscite + bookType columns, story Billing-2)', () => {
  test('mixed conto+cassa rows ordered effectiveDate desc, and the automatic cash twin of a top-up is deduped to ONE row (AC 1)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'Ledger');
    const category = await createCategory(page, `Ledger-${uniqueSuffix()}`);
    const { day1, day2 } = uniqueDatePair();

    // day1 (earlier): manual cash entrata. day2 (later): a top-up — its automatic "Ricariche" twin shares day2 too.
    await recordCashMovement(page, category, 2000, day1, 'Voce cassa manuale');
    await recordTopUp(page, pilot.personId, 15000, day2);

    await gotoBilling(page, { dateFrom: day1, dateTo: day2 });
    // 2 rows expected (top-up + manual cash), NOT 3 — the automatic "Ricariche" twin of the top-up must be hidden.
    await expect(billingRows(page)).toHaveCount(2);
    await expect(billingRows(page).nth(0)).toContainText('Ricarica');
    await expect(billingRows(page).nth(0)).toContainText(pilot.lastName);
    await expect(billingRows(page).nth(1)).toContainText('Voce cassa manuale');
  });

  test('two deposits identify their owners before an adjustment on compact and wide desktops', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const owners = [
      await createPilotPerson(page, 'Versamento-Alfa'),
      await createPilotPerson(page, 'Versamento-Beta'),
    ];
    // Reserve a date outside the 2000–2009 window used for global row counts.
    const day = '2015-02-17';
    await recordTopUp(page, owners[0].personId, 28500, day);
    await recordTopUp(page, owners[1].personId, 49300, day);
    await gotoBilling(page, { dateFrom: day, dateTo: day });
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [index, owner] of owners.entries()) {
        const amount = index === 0 ? '285,00' : '493,00';
        const row = billingRows(page).filter({ hasText: owner.lastName });
        await expect(row).toContainText(amount);
        const adjust = row.getByRole('button', { name: 'Rettifica', exact: true });
        const name = row.getByText(personOptionLabel(owner), { exact: true });
        await row.scrollIntoViewIfNeeded();
        expect(await row.evaluate(el => el.parentElement!.scrollLeft)).toBe(0);
        await expect(name).toBeInViewport({ ratio: 1 });
        await expect(adjust).toBeInViewport({ ratio: 1 });
        // A zero-width or ellipsized cell still has the right DOM text.
        expect(await name.evaluate(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
    }
  });

  test('bookType filter (story Billing-2, AC 2; story 16.6b): DEPOSIT narrows to acconti (a TOP_UP and the rettifiche of its chain), REVENUE narrows to ricavi — independent of the "Categoria" filter', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'TipoFiltro');
    const category = await createCategory(page, `TipoFiltro-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordTopUp(page, pilot.personId, 8000, day1);
    await recordCashMovement(page, category, 3000, day1, 'Entrata cassa');

    await gotoBilling(page, { dateFrom: day1, dateTo: day1, bookType: 'DEPOSIT' });
    await expect(billingRows(page)).toHaveCount(1);
    await expect(billingRows(page).first()).toContainText('Ricarica');

    await gotoBilling(page, { dateFrom: day1, dateTo: day1, bookType: 'REVENUE' });
    await expect(billingRows(page)).toHaveCount(1);
    await expect(billingRows(page).first()).toContainText('Entrata cassa');

    // Story 16.6b (ratifica PO 2026-11-03): a rettifica of that ricarica is an
    // acconto too, so "Acconti" lists it and "Ricavi" does not. A rettifica is
    // dated today, so the pilot (run-unique name) scopes the rows, not day1.
    const movements = (await (await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`)).json()) as { items: Array<{ id: string; type: string }> };
    const topUpId = movements.items.find((item) => item.type === 'TOP_UP')!.id;
    const adjustment = await page.request.post(`/api/v1/people/${pilot.personId}/account/adjustments`, {
      data: { amountCents: -2000, reason: 'Ricarica registrata in eccesso', originalMovementId: topUpId },
    });
    expect(adjustment.status()).toBe(200);

    await gotoBilling(page, { personQuery: pilot.lastName, bookType: 'DEPOSIT' });
    await expect(billingRows(page)).toHaveCount(2);
    await expect(billingRows(page).filter({ hasText: 'Ricarica registrata in eccesso' })).toHaveCount(1);

    await gotoBilling(page, { personQuery: pilot.lastName, bookType: 'REVENUE' });
    await expect(billingRows(page)).toHaveCount(0);
  });

  test('Categoria filter (cash categories only, replaces the old combined Tipo select) narrows to that category only', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryName = `Cat-${uniqueSuffix()}`;
    const categoryId = await createCategory(page, categoryName);
    const other = await createCategory(page, `Altra-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, categoryId, 3000, day1, 'Riga categoria A');
    await recordCashMovement(page, other, 4000, day1, 'Riga categoria B');

    await gotoBilling(page, { dateFrom: day1, dateTo: day1 });
    await expect(billingRows(page)).toHaveCount(2);

    await page.getByTestId('billing-filter-category').selectOption(categoryId);
    await expect(page).toHaveURL(new RegExp(`categoryId=${categoryId}`));
    await expect(billingRows(page)).toHaveCount(1);
    await expect(billingRows(page).first()).toContainText('Riga categoria A');
  });

  test('Pilota filter (free-text, debounced like Piloti, URL-driven) narrows to that person only (story 13.5, AC 1)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilotA = await createPilotPerson(page, 'FiltroA');
    const pilotB = await createPilotPerson(page, 'FiltroB');
    const { day1 } = uniqueDatePair();
    await recordTopUp(page, pilotA.personId, 5000, day1);
    await recordTopUp(page, pilotB.personId, 6000, day1);

    await gotoBilling(page, { dateFrom: day1, dateTo: day1 });
    await expect(billingRows(page)).toHaveCount(2);

    await page.getByTestId('billing-filter-person').fill(pilotA.lastName);
    await expect(page).toHaveURL(new RegExp(`personQuery=${encodeURIComponent(pilotA.lastName)}`));
    await expect(billingRows(page)).toHaveCount(1);
    await expect(billingRows(page).first()).toContainText(pilotA.lastName);
  });

  test('the pilot cell shows only the name, no raw row id underneath (story 13.5, AC 2)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'NoRowId');
    const { day1 } = uniqueDatePair();
    await recordTopUp(page, pilot.personId, 5000, day1);

    await gotoBilling(page, { dateFrom: day1, dateTo: day1 });
    const row = billingRows(page).first();
    await expect(row).toContainText(pilot.lastName);
    await expect(row.locator('.student-sub')).toHaveCount(0);
  });

  test('Entrate/Uscite columns (story Billing-2, AC 2; review F7 — PO ratifica 2026-07-27, club perspective for EVERY row, SUPERSEDES the design mock\'s pilot-centric example): a TOP_UP (acconto) shows in Entrate, a FLIGHT_CHARGE (ricavo) ALSO shows in Entrate (the club earns the ricavo) — the old signed "Importo" column and its club-centric flip are gone', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'EntUsc');
    const aircraft = await createAircraftWithRate(page, 12000); // 120,00 €/h
    // A past isolation date (NOT uniqueDatePair's future one) — registerFlight rejects a future takeoffAt.
    const day1 = uniquePastDateOnly();
    await recordTopUp(page, pilot.personId, 5000, day1);
    await registerTourismFlight(page, aircraft.id, pilot.personId, day1, 30); // 30' @ 120,00 €/h = 60,00 €

    await gotoBilling(page, { dateFrom: day1, dateTo: day1 });
    await expect(billingRows(page)).toHaveCount(2);

    // `.stat-tone-ok`/`.stat-tone-bad` (review F2) scope each assert to its OWN
    // cell (Entrate/Uscite) — never a row-wide `hasText`, which cannot tell
    // which COLUMN an amount landed in (lezione 11.2's discriminant class).
    const depositRow = billingRows(page).filter({ hasText: 'Ricarica' });
    await expect(depositRow.locator('.stat-tone-ok')).toContainText(/50,00\s€/);
    await expect(depositRow.locator('.stat-tone-bad')).toContainText('—');
    await expect(depositRow.getByText('Acconto', { exact: true })).toBeVisible();
    await expect(depositRow).toContainText('non incide sul risultato');

    const chargeRow = billingRows(page).filter({ hasText: 'Addebito volo' });
    // Review F7: club perspective — the addebito volo IS club ricavo, so it
    // lands in Entrate, never Uscite (the design mock's own §5 example showed
    // the OLD pilot-centric direction — superseded, see the spec's own
    // ratifica note).
    await expect(chargeRow.locator('.stat-tone-ok')).toContainText(/60,00\s€/);
    await expect(chargeRow.locator('.stat-tone-bad')).toContainText('—');
    await expect(chargeRow.getByText('Ricavo', { exact: true })).toBeVisible();
  });

  // Review F4: the "three riquadri stay put under table filters" invariant
  // MOVED to e2e/billing-global.spec.ts (its own serialized `billing-global`
  // Playwright project) — it reads before/after ALL-TIME aggregates with
  // nothing but a client-side filter change in between, and flaked 2/2 runs
  // here under fullyParallel whenever a concurrent worker wrote to the
  // ledger in that window.
});

test.describe('Tre riquadri con numeri veri da scenario seminato (story Billing-2, AC 6)', () => {
  test('ricarica + volo + payout, tutti dated today, move Risultato/Liquidità/Acconti by EXACTLY the expected deltas @ledger-global', async ({ page }) => {
    test.slow();
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const pilot = await createPilotPerson(page, 'Riquadri');
    const instructor = await createInstructorPerson(page, 'Riquadri');
    const aircraft = await createAircraftWithRate(page, 10000); // 100,00 €/h
    const today = todayRome();

    await gotoBilling(page, {});
    await page.waitForSelector('[data-testid="billing-panel-result"]');
    const revenueBefore = await panelValueCents(page, 'billing-panel-revenue');
    const costBefore = await panelValueCents(page, 'billing-panel-cost');
    const netBefore = await panelValueCents(page, 'billing-panel-net');
    const bankBefore = await panelValueCents(page, 'billing-panel-bank');
    const depositsTotalBefore = await panelValueCents(page, 'billing-panel-deposits-total');

    // Ricarica: +200,00 € (BANK_TRANSFER) — acconto, entra in banca, aumenta il debito verso il pilota.
    await recordTopUp(page, pilot.personId, 20000, today, 'BANK_TRANSFER');
    // Volo: 60' @ 100,00 €/h = 100,00 € — ricavo, addebita il conto del pilota (nessun movimento di cassa).
    await registerTourismFlight(page, aircraft.id, pilot.personId, today, 60);
    // Payout istruttore: 30,00 € (BANK_TRANSFER) — costo, esce dalla banca.
    const payoutResponse = await page.request.post('/api/v1/instructor-payouts', {
      headers: { 'Idempotency-Key': `e2e-billing2-${uniqueSuffix()}` },
      data: { instructorPersonId: instructor.personId, amountCents: 3000, periodStart: today, periodEnd: today, method: 'BANK_TRANSFER', notes: null },
    });
    expect(payoutResponse.status()).toBe(201);

    await page.reload();
    await page.waitForSelector('[data-testid="billing-panel-result"]');
    const revenueAfter = await panelValueCents(page, 'billing-panel-revenue');
    const costAfter = await panelValueCents(page, 'billing-panel-cost');
    const netAfter = await panelValueCents(page, 'billing-panel-net');
    const bankAfter = await panelValueCents(page, 'billing-panel-bank');
    const depositsTotalAfter = await panelValueCents(page, 'billing-panel-deposits-total');

    expect(revenueAfter - revenueBefore).toBe(10000); // +100,00 € (il volo)
    // The "Costi" riquadro DISPLAYS the negative of the domain costCents value
    // (billing-panels.tsx: `formatCents(-result.costCents, ...)`, matching the
    // design mock "Costi −2.310 €") — a cost INCREASE of 3000 therefore reads
    // as a DISPLAYED delta of -3000, not +3000.
    expect(costAfter - costBefore).toBe(-3000); // shown value moves from 0,00 € to -30,00 €
    expect(netAfter - netBefore).toBe(10000 - 3000);
    expect(bankAfter - bankBefore).toBe(20000 - 3000); // ricarica in, payout out, stesso metodo
    // Il pilota parte da saldo 0 (persona nuova): +200,00 (ricarica) - 100,00 (addebito volo) = +100,00 nel suo conto.
    expect(depositsTotalAfter - depositsTotalBefore).toBe(10000);
  });
});

test.describe('"Nuova transazione" — 3 branches (Story 12.9, AC 4)', () => {
  test('Pagamento (top-up): the account balance updates and the result panel shows it', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'NuovoPagamento');
    const before = await accountBalance(page, pilot.personId);

    await gotoBilling(page, {});
    await page.getByTestId('billing-new-transaction-button').click();
    await page.waitForSelector('[data-testid="transaction-form"]');
    await selectFromCombobox(page.getByTestId('transaction-person'), pilot.lastName, personOptionLabel(pilot));
    await page.getByTestId('transaction-amount').fill('100');
    await page.getByTestId('transaction-submit').click();

    await expect(page.getByTestId('transaction-result-panel')).toBeVisible();
    await expect(page.getByTestId('transaction-result-balance')).toContainText(/100,00\s€/);
    await page.getByTestId('transaction-result-close').click();

    const after = await accountBalance(page, pilot.personId);
    expect(after).toBe(before + 10000);
  });

  test('Addebito conto (standalone adjustment): the account balance decreases', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'NuovoAddebito');
    const before = await accountBalance(page, pilot.personId);

    await gotoBilling(page, {});
    await page.getByTestId('billing-new-transaction-button').click();
    await page.waitForSelector('[data-testid="transaction-form"]');
    await page.getByTestId('transaction-kind').selectOption('adjustment');
    const today = todayRome();
    await expect(page.getByTestId('transaction-date')).toBeDisabled();
    await expect(page.getByTestId('transaction-date')).toHaveValue(today);
    await selectFromCombobox(page.getByTestId('transaction-person'), pilot.lastName, personOptionLabel(pilot));
    await page.getByTestId('transaction-amount').fill('30');
    await page.getByTestId('transaction-reason').fill('Addebito di verifica e2e');
    await page.getByTestId('transaction-submit').click();

    await expect(page.getByTestId('transaction-result-panel')).toBeVisible();
    await expect(page.getByTestId('transaction-result-balance')).toContainText(/-30,00\s€/);

    const after = await accountBalance(page, pilot.personId);
    expect(after).toBe(before - 3000);
    const response = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    expect(response.ok()).toBe(true);
    const movements = (await response.json()) as { items: Array<{ type: string; effectiveDate: string }> };
    expect(movements.items).toContainEqual(expect.objectContaining({ type: 'ADJUSTMENT', effectiveDate: today }));
  });

  test('Movimento cassa: a new row appears in the ledger under the chosen category, in the Uscite column (story Billing-2)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryName = `Nuova-${uniqueSuffix()}`;
    const categoryId = await createCategory(page, categoryName);

    await gotoBilling(page, {});
    await page.getByTestId('billing-new-transaction-button').click();
    await page.waitForSelector('[data-testid="transaction-form"]');
    await page.getByTestId('transaction-kind').selectOption('cash');
    await page.getByTestId('transaction-category').selectOption({ label: categoryName });
    await page.getByTestId('transaction-direction').selectOption('out');
    await page.getByTestId('transaction-amount').fill('15');
    await page.getByTestId('transaction-description').fill('Movimento cassa e2e');
    await page.getByTestId('transaction-submit').click();
    await expect(page.getByTestId('transaction-result-panel')).toBeVisible();
    await page.getByTestId('transaction-result-close').click();

    await gotoBilling(page, { categoryId });
    await expect(billingRows(page)).toHaveCount(1);
    await expect(billingRows(page).first()).toContainText(/15,00\s€/);
    await expect(billingRows(page).first().getByText('Costo', { exact: true })).toBeVisible();
  });
});

test.describe('Rettifica / Storna row actions (Story 12.9, AC 3)', () => {
  test('Rettifica on a TOP_UP via the row action; a second rettifica on the SAME movement is rejected 409', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page, 'Rettifica');
    const { day1 } = uniqueDatePair();
    await recordTopUp(page, pilot.personId, 20000, day1);

    await gotoBilling(page, { dateFrom: day1, dateTo: day1 });
    const row = billingRows(page).first();
    await row.getByTestId('transaction-adjust-action').click();
    await page.waitForSelector('[data-testid="transaction-adjust-panel"]');
    await page.getByTestId('transaction-adjust-amount').fill('-50');
    await page.getByTestId('transaction-adjust-reason').fill('Rettifica di verifica e2e');
    await page.getByTestId('transaction-adjust-confirm').click();
    await expect(page.getByTestId('billing-adjust-feedback')).toHaveText('Rettifica registrata.');

    // Fetch the original movement id and attempt a second, direct API rettifica -> 409.
    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    const movements = (await movementsResponse.json()) as { items: Array<{ id: string; type: string }> };
    const originalId = movements.items.find((item) => item.type === 'TOP_UP')!.id;
    const second = await page.request.post(`/api/v1/people/${pilot.personId}/account/adjustments`, {
      data: { amountCents: -100, reason: 'Secondo tentativo', originalMovementId: originalId },
    });
    expect(second.status()).toBe(409);
  });

  test('Storna on a manual cash movement via the row action', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryName = `Storna-${uniqueSuffix()}`;
    const categoryId = await createCategory(page, categoryName);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, categoryId, -4000, day1, 'Uscita da stornare');

    // Filtered by the (unique, single-use) category — NOT by date: `reverseCashMovement`
    // always dates the storno row as TODAY (server clock), not the original's `day1`
    // (a past isolation date), so a date-scoped filter would hide the storno row.
    await gotoBilling(page, { categoryId });
    const billingUrl = page.url();
    const historyLength = await page.evaluate(() => window.history.length);
    const row = billingRows(page).filter({ hasText: 'Uscita da stornare' });
    await row.getByTestId('transaction-reverse-action').click();
    await page.waitForSelector('[data-testid="transaction-reverse-panel"]');
    await page.getByTestId('transaction-reverse-reason').fill(`Storno di verifica e2e ${uniqueSuffix()}`);
    const reversed = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/api/v1/cash-movements/') && response.url().endsWith('/reverse'));
    const reconciled = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().includes('/api/v1/billing-view?'));
    await page.getByTestId('transaction-reverse-confirm').click();
    expect((await reversed).status()).toBe(200);
    const viewResponse = await reconciled;
    expect(viewResponse.status()).toBe(200);
    const view = (await viewResponse.json()) as BillingLiveSnapshot;
    await expect(page.getByTestId('billing-reverse-feedback')).toHaveText('Storno registrato.');
    await expect(billingRows(page)).toHaveCount(2);
    await expect(page).toHaveURL(billingUrl);
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
    await expect(page.getByTestId('billing-reverse-feedback')).toHaveText('Storno registrato.');
    await expect(page.getByTestId('billing-panel-cash')).toHaveText(formatCents(view.summary.treasury.cashCents));
    await expect(page.getByTestId('billing-panel-net')).toHaveText(formatCents(view.summary.result.netCents));
    await expect(page.locator('.page-head .sub')).toContainText('2 transazioni');
    await expect(page.getByTestId('billing-by-category-row').filter({ hasText: categoryName })).toContainText('40,00');
    await expect(billingRows(page).filter({ hasText: 'Uscita da stornare' }).getByTestId('transaction-reverse-action')).toHaveCount(0);
  });

  test('the active Billing sidebar link clears the filter and Back restores its register', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await gotoBilling(page, {});
    const filter = page.getByTestId('billing-filter-person');
    await filter.fill(`Nobody-${uniqueSuffix()}`);
    await expect(page.getByTestId('billing-empty')).toBeVisible();
    const filteredUrl = page.url();
    const read = page.waitForResponse(response => response.url().includes('/api/v1/billing-ledger?') && !new URL(response.url()).searchParams.has('personQuery'));
    await page.locator('.sidebar a[href$="/dashboard/billing"]').click();
    expect((await read).ok()).toBe(true);
    await expect(page).toHaveURL(/\/dashboard\/billing$/);
    await expect(filter).toHaveValue('');
    await page.goBack();
    await expect(page).toHaveURL(filteredUrl);
    await expect(page.getByTestId('billing-empty')).toBeVisible();
  });

  test('a reversal stays on the effective page when a clamped bookmark grows to two pages', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryId = await createCategory(page, `Clamp-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    for (let i = 1; i <= 20; i++) await recordCashMovement(page, categoryId, -1200, day1, `Riga clamp ${i}`);
    await gotoBilling(page, { categoryId, page: '99' });
    await expect(billingRows(page)).toHaveCount(20);
    await billingRows(page).first().getByTestId('transaction-reverse-action').click();
    await page.getByTestId('transaction-reverse-reason').fill('Storno controllo pagina');
    const full = page.waitForResponse(response => response.url().includes('/api/v1/billing-view?'));
    await page.getByTestId('transaction-reverse-confirm').click();
    expect(new URL((await full).url()).searchParams.get('page')).toBe('1');
    await expect(page.getByTestId('billing-pagination-status')).toHaveText('1 / 2');
    await expect(billingRows(page)).toHaveCount(20);
    expect(new URL(page.url()).searchParams.get('page')).toBe('99');
    const pager = page.getByTestId('billing-page-next');
    await pager.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('billing-pagination-status')).toHaveText('2 / 2');
    await expect(pager).toBeFocused();
  });

  test('Back dismisses a pending row reversal without posting against the old selection', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const original = await createCategory(page, `Back-A-${uniqueSuffix()}`);
    const other = await createCategory(page, `Back-B-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, original, -1200, day1, 'Riga A');
    await recordCashMovement(page, other, -1300, day1, 'Riga B');
    await gotoBilling(page, { categoryId: original });
    await page.getByTestId('billing-filter-category').selectOption(other);
    const posts: string[] = [];
    page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()); });
    await billingRows(page).filter({ hasText: 'Riga B' }).getByTestId('transaction-reverse-action').click();
    await page.getByTestId('transaction-reverse-reason').fill('Bozza da abbandonare');
    await page.goBack();
    await expect(billingRows(page)).toContainText('Riga A');
    await expect(page.getByTestId('transaction-reverse-panel')).toHaveCount(0);
    expect(posts).toEqual([]);
  });

  test('a new ledger filter keeps its rows when a delayed post-write reconciliation updates cash', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const original = await createCategory(page, `Original-${uniqueSuffix()}`);
    const other = await createCategory(page, `Other-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, original, -1700, day1, 'Uscita originale');
    await recordCashMovement(page, other, -2200, day1, 'Uscita selezionata');
    await gotoBilling(page, { categoryId: original });
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let requested!: () => void;
    const pending = new Promise<void>((resolve) => { requested = resolve; });
    await page.route('**/api/v1/billing-view?**', async (route) => {
      requested();
      await held;
      await route.continue();
    });
    try {
      await billingRows(page).filter({ hasText: 'Uscita originale' }).getByTestId('transaction-reverse-action').click();
      await page.getByTestId('transaction-reverse-reason').fill('Storno prova filtri');
      await page.getByTestId('transaction-reverse-confirm').click();
      await pending;
      const response = page.waitForResponse((r) => r.url().includes('/api/v1/billing-ledger?'));
      await page.getByTestId('billing-filter-category').selectOption(other);
      const body = await (await response).json();
      expect(Object.keys(body).sort()).toEqual(['items', 'total', 'page', 'pageSize', 'fingerprint'].sort());
      await expect(billingRows(page)).toHaveCount(1);
      await expect(billingRows(page)).toContainText('Uscita selezionata');
      const full = page.waitForResponse((r) => r.url().includes('/api/v1/billing-view?'));
      release();
      const view = await (await full).json() as BillingLiveSnapshot;
      await expect(page.getByTestId('billing-panel-cash')).toHaveText(formatCents(view.summary.treasury.cashCents));
      await expect(billingRows(page)).toContainText('Uscita selezionata');
      await page.goBack();
      await expect(billingRows(page)).toHaveCount(2);
      await page.goForward();
      await expect(billingRows(page)).toContainText('Uscita selezionata');
    } finally {
      release();
      await page.unroute('**/api/v1/billing-view?**');
    }
  });

  test('period export sees the committed reversal during a pending billing reconciliation', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryId = await createCategory(page, `Export-Reconcile-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, categoryId, -1700, day1, 'Uscita export in corso');
    await gotoBilling(page, { categoryId });

    let releaseView!: () => void;
    const heldView = new Promise<void>((resolve) => { releaseView = resolve; });
    let viewRequested!: () => void;
    const requested = new Promise<void>((resolve) => { viewRequested = resolve; });
    await page.route('**/api/v1/billing-view?**', async (route) => {
      viewRequested();
      await heldView;
      await route.continue();
    });

    try {
      await billingRows(page).filter({ hasText: 'Uscita export in corso' }).getByTestId('transaction-reverse-action').click();
      await page.getByTestId('transaction-reverse-reason').fill(`Export reconcile ${uniqueSuffix()}`);
      await page.getByTestId('transaction-reverse-confirm').click();
      await requested;
      await expect(page.getByTestId('billing-reverse-feedback')).toHaveText('Storno registrato.');
      await page.getByTestId('export-menu-trigger').click();
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-menu-xls').click()]);
      expect(await file.failure()).toBeNull();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile((await file.path())!);
      const sheet = workbook.worksheets[0]!;
      expect(sheet.rowCount).toBe(3);
      expect([sheet.getRow(2).getCell(8).text, sheet.getRow(3).getCell(8).text].sort()).toEqual(['Stornata', 'Storno']);
      releaseView();
      await expect(billingRows(page)).toHaveCount(2);
      await expect(page.getByTestId('billing-reverse-feedback')).toHaveText('Storno registrato.');
    } finally {
      releaseView();
      await page.unroute('**/api/v1/billing-view?**');
    }
  });

  test('Leaving Billing ignores a failed pending reconciliation', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryId = await createCategory(page, `Leave-Reconcile-${uniqueSuffix()}`);
    const { day1 } = uniqueDatePair();
    await recordCashMovement(page, categoryId, -1900, day1, 'Uscita navigazione');
    await gotoBilling(page, { categoryId });

    let releaseView!: () => void;
    const heldView = new Promise<void>((resolve) => { releaseView = resolve; });
    let viewRequested!: () => void;
    const requested = new Promise<void>((resolve) => { viewRequested = resolve; });
    let viewSettled!: () => void;
    const settled = new Promise<void>((resolve) => { viewSettled = resolve; });
    await page.route('**/api/v1/billing-view?**', async (route) => {
      viewRequested();
      await heldView;
      try {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
      } catch {
        // The same-context navigation can abort the request before release.
      } finally {
        viewSettled();
      }
    });

    try {
      await billingRows(page).filter({ hasText: 'Uscita navigazione' }).getByTestId('transaction-reverse-action').click();
      await page.getByTestId('transaction-reverse-reason').fill(`Leaving reconcile ${uniqueSuffix()}`);
      await page.getByTestId('transaction-reverse-confirm').click();
      await requested;
      await expect(page.getByTestId('billing-reverse-feedback')).toHaveText('Storno registrato.');
      await page.locator('.sidebar a[href$="/dashboard/fleet"]').click();
      await expect(page).toHaveURL(/\/it\/dashboard\/fleet$/);
      releaseView();
      await settled;
      await expect(page.locator('.page-head h1')).toBeVisible();
      await expect(page.getByText('Operazione registrata, ma i dati non si sono aggiornati.')).toHaveCount(0);
    } finally {
      releaseView();
      await page.unroute('**/api/v1/billing-view?**');
    }
  });
});

// Review F4/F5: the secchiello reclassify test ("Secchiello dei non
// attribuiti") MOVED to e2e/billing-global.spec.ts — it consumes the ONE
// seeded unattributed fixture (`prisma/seed.ts`) via a real write, and its
// old guard (skip when the link doesn't render) was indistinguishable from a
// genuine regression; the new guard checks the seed's own description
// marker directly via the API instead.

// Story 13.5, AC 4: the "Estratti conto" dialog is REMOVED from billing (UI
// only — `/api/v1/people/{id}/account/pdf` itself stays, exercised by the
// scheda persona's own estratto conto section, `pdf-exports.spec.ts` and
// `person-detail.spec.ts` — never touched here).
test.describe('Billing RBAC (Story 12.9, AC 8)', () => {
  test('billing-view rejects unsupported export query options', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const response = await page.request.get('/api/v1/billing-view?format=xlsx');
    expect(response.status()).toBe(422);
    expect((await response.json()).error.code).toBe('VALIDATION_ERROR');
  });

  test('a pilot is redirected away from /dashboard/billing and gets a 403 AD-8 envelope from GET /api/v1/transactions', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    await page.goto('/it/dashboard/billing');
    await expect(page).toHaveURL(/\/it\/dashboard$/);

    const response = await page.request.get('/api/v1/transactions');
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('FORBIDDEN');

    const ledger = await page.request.get('/api/v1/billing-ledger?page=1');
    expect(ledger.status()).toBe(403);
    expect((await ledger.json()).error.code).toBe('FORBIDDEN');

    const liveView = await page.request.get('/api/v1/billing-view?page=1&pageSize=20');
    expect(liveView.status()).toBe(403);
    expect((await liveView.json()).error.code).toBe('FORBIDDEN');
  });
});

test.describe('Billing date range', () => {
  test('keeps the applied period and both exports while correcting the desktop dates', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await gotoBilling(page, { dateFrom: '2000-01-01', dateTo: '2099-11-30', bookType: 'DEPOSIT' });
    const from = page.getByTestId('billing-filter-date-from');
    const to = page.getByTestId('billing-filter-date-to');
    const exportButton = page.getByTestId('export-menu-trigger');
    const pdf = page.getByTestId('export-menu-pdf');
    const xls = page.getByTestId('export-menu-xls');
    await expect(billingRows(page).first()).toBeVisible();
    const appliedUrl = page.url();
    const rows = await billingRows(page).allTextContents();

    await from.fill('2099-12-01');
    await expect(page.getByRole('alert').filter({ hasText: 'La data iniziale' })).toHaveText('La data iniziale non può essere successiva a quella finale.');
    await expect(from).toHaveAccessibleDescription('La data iniziale non può essere successiva a quella finale.');
    await expect(from).toHaveValue('2099-12-01');
    await expect(page).toHaveURL(appliedUrl);
    expect(await billingRows(page).allTextContents()).toEqual(rows);
    await exportButton.click();
    await expect(pdf).toHaveAttribute('href', /from=2000-01-01&to=2099-11-30/);
    await expect(xls).toHaveAttribute('href', /from=2000-01-01&to=2099-11-30&bookType=DEPOSIT/);
    await page.keyboard.press('Escape');

    await to.fill('2099-12-01');
    await expect(page).toHaveURL(/dateFrom=2099-12-01&dateTo=2099-12-01&bookType=DEPOSIT/);
    await expect(from).not.toHaveAttribute('aria-invalid', 'true');
    await to.fill('');
    await expect(page).toHaveURL(/dateFrom=2099-12-01&bookType=DEPOSIT$/);
    await exportButton.click();
    await expect(xls).toHaveAttribute('href', /from=2099-12-01&bookType=DEPOSIT/);
    await expect(pdf).toHaveAttribute('href', /from=2099-12-01&bookType=DEPOSIT/);
    const monthlyPdf = new URL((await page.getByTestId('billing-cash-report-pdf').getAttribute('href'))!, page.url()).searchParams;
    expect(monthlyPdf.get('from')).toMatch(/^\d{4}-\d\d-01$/);
    expect(monthlyPdf.get('from')).not.toBe('2099-12-01');
    expect(monthlyPdf.get('to')?.slice(0, 7)).toBe(monthlyPdf.get('from')?.slice(0, 7));
  });

  test('keeps the phone filters open and focuses the invalid date until corrected', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await gotoBilling(page, { dateFrom: '2026-11-01', dateTo: '2026-11-30' });
    await page.getByTestId('mobile-billing-filters-button').click();
    const from = page.getByTestId('billing-filter-date-from-mobile');
    const to = page.getByTestId('billing-filter-date-to-mobile');
    const apply = page.getByTestId('mobile-billing-filters-apply');
    await from.fill('2026-12-01');
    await apply.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(to).toBeFocused();
    await expect(to).toHaveAttribute('aria-invalid', 'true');
    await expect(to).toHaveAccessibleDescription('La data iniziale non può essere successiva a quella finale.');
    await expect(page).toHaveURL(/dateFrom=2026-11-01&dateTo=2026-11-30/);
    await to.fill('2026-12-10');
    await apply.click();
    await expect(page).toHaveURL(/dateFrom=2026-12-01&dateTo=2026-12-10/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('Billing date range — an inverted bookmarked period waits for correction before listing or exporting', async ({ page }) => {
  await loginExpectingDashboard(page, ADMIN_EMAIL);
  await gotoBilling(page, { dateFrom: '2026-12-01', dateTo: '2026-11-30', bookType: 'DEPOSIT' });
  await expect(page.getByTestId('billing-filter-date-from')).toHaveValue('2026-12-01');
  await expect(page.getByTestId('billing-filter-date-to')).toHaveAccessibleDescription('La data iniziale non può essere successiva a quella finale.');
  await expect(page.getByTestId('export-menu-trigger')).toHaveCount(0);
  await expect(page.getByTestId('billing-empty')).toHaveCount(0);
  await expect(page.locator('.page-head')).not.toContainText('0 transazioni');
  await expect(page.getByTestId('billing-panel-result')).toBeVisible();
  await page.getByTestId('billing-filter-booktype').selectOption('COST');
  await expect(page).toHaveURL(/dateFrom=2026-12-01&dateTo=2026-11-30&bookType=COST/);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('mobile-billing-list')).toContainText('La data iniziale non può essere successiva a quella finale.');
  await expect(page.getByTestId('mobile-billing-empty')).toHaveCount(0);
  await page.getByTestId('mobile-billing-filters-button').click();
  await expect(page.getByTestId('billing-filter-date-from-mobile')).toHaveValue('2026-12-01');
  await page.getByTestId('billing-filter-date-from-mobile').fill('2026-11-01');
  await page.getByTestId('mobile-billing-filters-apply').click();
  await expect(page).toHaveURL(/dateFrom=2026-11-01&dateTo=2026-11-30&bookType=COST/);
  await expect(page.locator('.page-head')).toContainText('01/11/2026');
  await page.getByTestId('export-menu-trigger').click();
  await expect(page.getByTestId('export-menu-pdf')).toHaveAttribute('href', /from=2026-11-01&to=2026-11-30/);
  await expect(page.getByTestId('export-menu-xls')).toHaveAttribute('href', /from=2026-11-01&to=2026-11-30&bookType=COST/);
});
