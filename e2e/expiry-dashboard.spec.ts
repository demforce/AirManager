import { registryFilterResponse } from './registry-filter-response';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addDaysIso, todayRome } from './helpers';

const ADMIN_EMAIL = 'admin@airmanager.local';
const PILOT_EMAIL = 'pilot@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/expiry-dashboard.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example).');
}

/** Same login helper as the other e2e specs. */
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

function uniquePerson(prefix: string): { firstName: string; lastName: string } {
  return { firstName: prefix, lastName: `Dashboard-${uniqueSuffix()}` };
}

function uniqueTypeName(prefix: string): string {
  return `${prefix} ${uniqueSuffix()}`;
}

/** A day `days` from NOW (can be negative), `YYYY-MM-DD` UTC — same helper as `expiry-registration.spec.ts` (dates stay relative to actual test-run time, since computed status depends on real "today"). */
function addDaysRome(days: number): string {
  return addDaysIso(todayRome(), days);
}

/** Creates a run-unique, always-usable (scope `ALL`) expiry type via the admin API and returns its id/name. */
async function createExpiryType(page: Page, scope: 'ALL' | 'PILOTS' | 'STUDENTS' | 'INSTRUCTORS' = 'ALL'): Promise<{ id: string; name: string }> {
  const name = uniqueTypeName('Tipo dashboard');
  const response = await page.request.post('/api/v1/expiry-types', { data: { name, scope } });
  expect(response.status()).toBe(201);
  const created = (await response.json()) as { id: string };
  return { id: created.id, name };
}

/** Creates a person via the admin API with an ACTIVE pilot profile (mirrors `expiry-registration.spec.ts#createPilotPerson`). */
async function createPilotPerson(page: Page, person: { firstName: string; lastName: string }): Promise<string> {
  const createResponse = await page.request.post('/api/v1/people', {
    data: { firstName: person.firstName, lastName: person.lastName },
  });
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as { id: string };

  const profileResponse = await page.request.put(`/api/v1/people/${created.id}/profiles/pilot`, {
    data: { licenseNumber: `LIC-${uniqueSuffix()}`, licenseType: 'PPL(A)' },
  });
  expect(profileResponse.status()).toBe(200);

  return created.id;
}

async function registerExpiry(page: Page, input: { personId: string; expiryTypeId: string; expiresAt: string }): Promise<void> {
  const response = await page.request.post('/api/v1/expiries', { data: input });
  expect(response.status()).toBe(201);
}

/** Looks up the seed pilot's `Person.id` via the admin people search (same helper as `expiry-registration.spec.ts`). */
async function getSeedPilotPersonId(page: Page): Promise<string> {
  const response = await page.request.get(`/api/v1/people?q=${encodeURIComponent(PILOT_EMAIL)}`);
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: { id: string; email: string | null }[] };
  const match = body.items.find((item) => item.email === PILOT_EMAIL);
  if (!match) {
    throw new Error(`Seed pilot (${PILOT_EMAIL}) not found via GET /api/v1/people`);
  }
  return match.id;
}

test.describe('Scadenze registry: AirOps registry, stat cards, segmented window, row tint, own-face (Story 12.11, AC 3)', () => {
  test('staff registers 3 run-unique scadenze across the 3 tiers; window=all orders by urgency with the right status badges and row tint; the type filter narrows; a person link opens the scheda', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const type = await createExpiryType(page, 'PILOTS');

    const okPerson = uniquePerson('Ok');
    const within30Person = uniquePerson('Within30');
    const expiredPerson = uniquePerson('Expired');

    const okPersonId = await createPilotPerson(page, okPerson);
    const within30PersonId = await createPilotPerson(page, within30Person);
    const expiredPersonId = await createPilotPerson(page, expiredPerson);

    await registerExpiry(page, { personId: okPersonId, expiryTypeId: type.id, expiresAt: addDaysRome(120) });
    await registerExpiry(page, { personId: within30PersonId, expiryTypeId: type.id, expiresAt: addDaysRome(20) });
    await registerExpiry(page, { personId: expiredPersonId, expiryTypeId: type.id, expiresAt: addDaysRome(-10) });

    // window=all (the default ≤60g window would exclude the +120d "ok" row) + the run-unique type filter (isolation on a dirty DB).
    await page.goto(`/it/dashboard/expiries?window=all&expiryTypeId=${type.id}`);
    await expect(page.getByRole('heading', { name: 'Scadenze', level: 1 })).toBeVisible();

    const rows = page.getByTestId('scadenze-row');
    await expect(rows).toHaveCount(3);
    // Ordered expired -> within60(30d here) -> ok (urgency first, expiresAt asc).
    await expect(rows.nth(0)).toContainText(expiredPerson.lastName);
    await expect(rows.nth(0).getByTestId('scadenze-status-badge')).toHaveText('Scaduta');
    await expect(rows.nth(1)).toContainText(within30Person.lastName);
    await expect(rows.nth(1).getByTestId('scadenze-status-badge')).toHaveText('≤ 30 gg');
    await expect(rows.nth(2)).toContainText(okPerson.lastName);
    await expect(rows.nth(2).getByTestId('scadenze-status-badge')).toHaveText('Valida');

    // Row tint: the expired row's background is a non-transparent tint (Contesto: `TIER_ROW_TINT`).
    const expiredRowBg = await rows.nth(0).evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(expiredRowBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(expiredRowBg).not.toBe('transparent');

    // The persona link opens the scheda.
    await rows.nth(0).getByRole('link', { name: new RegExp(expiredPerson.lastName) }).click();
    await expect(page).toHaveURL(new RegExp(`/it/dashboard/people/${expiredPersonId}$`));
    await expect(page.getByRole('heading', { name: new RegExp(expiredPerson.lastName) })).toBeVisible();
  });

  test('the default segmented window (≤60g) excludes a scadenza far in the future; the "Tutte" segment shows it; the type filter is AND-combined with the window', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const type = await createExpiryType(page, 'ALL');
    const person = uniquePerson('FarFuture');
    const personId = await createPilotPerson(page, person);
    await registerExpiry(page, { personId, expiryTypeId: type.id, expiresAt: addDaysRome(200) });

    await page.goto(`/it/dashboard/expiries?expiryTypeId=${type.id}`);
    await expect(page.getByTestId('scadenze-row')).toHaveCount(0);
    await expect(page.getByText('Nessuna scadenza in questo intervallo.')).toBeVisible();

    await page.getByTestId('scadenze-window-all').click();
    await expect(page).toHaveURL(/window=all/);
    const rows = page.getByTestId('scadenze-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(person.lastName);
  });

  /**
   * Story 19.7b (AC 11): the unified registry counts derived rows too — a
   * currency row per pilot/student who flew enough — so «≤ 7 gg» moves
   * whenever ANY concurrent spec registers a document or a flight. Two reads compared for equality are a flake
   * by construction (lesson Billing-2 F4). A SCISSOR read instead: unfiltered,
   * filtered, unfiltered; a filter that leaked into the stat cards would make
   * the filtered read 0 (no row has that type) against two non-zero bounds,
   * while a concurrent change between the two bounds can only make the
   * filtered read equal ONE of them. Retried (`toPass`) for the unlikely case
   * of two concurrent changes inside the same scissor.
   */
  test('stat cards are GLOBAL counts, unaffected by the table\'s own type/window filters', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const type = await createExpiryType(page, 'ALL');
    const person = uniquePerson('StatCard');
    const personId = await createPilotPerson(page, person);
    await registerExpiry(page, { personId, expiryTypeId: type.id, expiresAt: addDaysRome(3) });

    const within7 = async (url: string): Promise<string> => {
      await page.goto(url);
      return page.getByTestId('scadenze-stat-within7').locator('.kpi-value').innerText();
    };

    await expect(async () => {
      const before = await within7('/it/dashboard/expiries');
      // Filtering the TABLE by an unrelated type must not change the stat card count.
      const filtered = await within7('/it/dashboard/expiries?expiryTypeId=nonexistent-type-id');
      const after = await within7('/it/dashboard/expiries');
      expect(Number(before)).toBeGreaterThan(0);
      expect([before, after]).toContain(filtered);
    }).toPass({ timeout: 20_000 });
  });

  test('AC 2: a scadenza registered for the seed pilot shows in their own-face "Le mie scadenze" view, reachable from the Sidebar; a pilot cannot GET /api/v1/expiries (staff-only)', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const pilotPersonId = await getSeedPilotPersonId(page);
    const type = await createExpiryType(page, 'ALL');
    await registerExpiry(page, { personId: pilotPersonId, expiryTypeId: type.id, expiresAt: addDaysRome(30) });

    await page.context().clearCookies();
    await loginExpectingDashboard(page, PILOT_EMAIL);

    // Story 12.12: the legacy home's "my-expiries-widget" (with its own
    // "Tutte le mie scadenze" footer link) is gone with the widget-grid
    // dashboard — the Sidebar's "Scadenze" nav item is now the entry point
    // (route-registry.ts widened back to ALL_ROLES, restoring the
    // self-access nav the legacy home always gave a pilot).
    const nav = page.getByRole('navigation', { name: 'Aree operative' });
    await nav.getByRole('link', { name: 'Scadenze', exact: true }).click();
    await expect(page).toHaveURL(/\/it\/dashboard\/expiries$/);
    await expect(page.getByRole('heading', { name: 'Le mie scadenze' })).toBeVisible();
    // Scoped to the desktop ROW, not page-level (story 15.7): "Le mie
    // scadenze" now also renders a phone card per scadenza, present in the DOM
    // at every width (`display: none` above 640px), so a page-level
    // `getByText(type.name)` matches twice and violates strict mode. Same
    // rewrite-to-the-correct-value as `movements.spec.ts`'s own five.
    await expect(page.getByTestId('my-expiry-row').filter({ hasText: type.name })).toBeVisible();

    const forbiddenResponse = await page.request.get('/api/v1/expiries');
    expect(forbiddenResponse.status()).toBe(403);
    expect((await forbiddenResponse.json()).error.code).toBe('FORBIDDEN');
  });

  test('Pilota filter (free-text, debounced like Piloti, URL-driven) narrows to that person only (story 13.5, AC 9)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    const type = await createExpiryType(page, 'ALL');
    const unrelatedType = await createExpiryType(page);
    const personA = uniquePerson('FiltroA');
    const personB = uniquePerson('FiltroB');
    const personAId = await createPilotPerson(page, personA);
    const personBId = await createPilotPerson(page, personB);
    await registerExpiry(page, { personId: personAId, expiryTypeId: type.id, expiresAt: addDaysRome(20) });
    await registerExpiry(page, { personId: personBId, expiryTypeId: type.id, expiresAt: addDaysRome(20) });

    await page.goto(`/it/dashboard/expiries?window=all&expiryTypeId=${type.id}`);
    await expect(page.getByTestId('scadenze-row')).toHaveCount(2);

    const update = await registryFilterResponse(page,
      url => url.pathname.endsWith('/expiries') && url.searchParams.get('personQuery') === personA.lastName,
      () => page.getByTestId('scadenze-filter-pilot').fill(personA.lastName),
    );
    await expect(page).toHaveURL(new RegExp(`personQuery=${encodeURIComponent(personA.lastName)}`));
    const rows = page.getByTestId('scadenze-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(personA.lastName);
    await expect(page.getByTestId('mobile-scadenze-window-chip-all').locator('.mobile-window-count')).toHaveText('1');
    expect(update).not.toContain(unrelatedType.id);

  });

  test('a subsequent filter uses the newly created type and current global counts', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Filtri');
    const personId = await createPilotPerson(page, person);
    await page.goto('/it/dashboard/expiries?window=all');
    const before = Number(await page.getByTestId('scadenze-stat-expired').locator('.kpi-value').textContent());
    const created = await createExpiryType(page);
    await registerExpiry(page, { personId, expiryTypeId: created.id, expiresAt: addDaysRome(-1) });
    await page.getByTestId('scadenze-filter-pilot').fill(person.lastName);
    await expect(page.getByTestId('scadenze-row')).toHaveCount(1);
    await expect(page.getByTestId('scadenze-row')).toContainText(created.name);
    await expect(page.getByTestId('scadenze-filter-type').locator('option', { hasText: created.name })).toHaveCount(1);
    await expect(page.getByTestId('scadenze-filter-pilot')).toBeFocused();
    await expect.poll(async () => Number(await page.getByTestId('scadenze-stat-expired').locator('.kpi-value').textContent())).toBeGreaterThan(before);
  });

  test('expiryTypeId filter for an id that does not exist yields an empty page (a filter, never a lookup)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    await page.goto('/it/dashboard/expiries?window=all&expiryTypeId=nonexistent-type-id');
    await expect(page.getByRole('heading', { name: 'Scadenze', level: 1 })).toBeVisible();
    await expect(page.getByTestId('scadenze-row')).toHaveCount(0);
  });

  test('a self-service actor (no expiries.manage) reaching /dashboard/expiries sees the own-access face, never the staff registry', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    await page.goto('/it/dashboard/expiries');
    await expect(page.getByRole('heading', { name: 'Le mie scadenze' })).toBeVisible();
    await expect(page.getByTestId('scadenze-row')).toHaveCount(0);
  });
});
