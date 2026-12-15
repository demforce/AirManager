import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ensureValidSeedExpiries } from './helpers';
import { seedAircraftRate } from './db-fixtures';

const ADMIN_EMAIL = 'admin@airmanager.local';
const PILOT_EMAIL = 'pilot@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/people-management.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example).');
}

/**
 * Pilots registry (story 12.6; rebuilt from the legacy `/dashboard/people`
 * list, story 2.1). Behavioral assertions (409/403/401 envelopes) are
 * UNCHANGED; UI-structural ones are rewritten onto the new AirOps
 * table/slide-over shape (Dev Notes: same "riscritti sui nuovi selettori"
 * convention as `aircraft-management.spec.ts`, story 12.5 — testids renamed
 * from `people-*` to the new component's own `pilots-*`/`pilot-*` set). The
 * RBAC redirect check now targets `/dashboard/pilots` (AC 7).
 */

/** Login that must succeed: waits for the dashboard redirect so the session
 * cookie is in place before the test navigates elsewhere. `admin` also holds
 * `people.manage`/`people.read` (ADMIN gets every permission, story 1.3), so
 * it exercises the same staff-only perimeter the story's AC 2/3 describe. */
async function loginExpectingDashboard(page: Page, email: string): Promise<void> {
  await page.goto('/it/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/it\/dashboard$/);
}

function uniquePerson(prefix: string): { firstName: string; lastName: string; email: string } {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    firstName: prefix,
    lastName: `Test-${suffix}`,
    email: `${prefix.toLowerCase()}-${suffix}@airmanager.local`,
  };
}

/** Search-scoped row locator (the table is paginated 20/page, ordered by lastName — a fresh run-unique person can sort past page 1 on an accumulated DB, same T0 lesson as the legacy spec). */
function rowFor(page: Page, lastName: string) {
  return page.locator('[data-testid^="pilot-row-"]').filter({ hasText: lastName });
}

/** Creates a pilot via the "Aggiungi pilota" slide-over (story 12.6, AC 4's create form). */
async function createPilot(page: Page, person: { firstName: string; lastName: string; email: string }): Promise<void> {
  await page.goto('/it/dashboard/pilots');
  await page.getByTestId('pilots-new-button').click();
  const form = page.getByTestId('pilot-identity-form');
  // Story 19.2 (AC 4): the removed field is absent from the new-person form.
  await expect(form.getByLabel('Codice fiscale', { exact: true })).toHaveCount(0);
  await form.getByLabel('Nome', { exact: true }).fill(person.firstName);
  await form.getByLabel('Cognome', { exact: true }).fill(person.lastName);
  await form.getByLabel('Email', { exact: true }).fill(person.email);
  await page.getByTestId('pilot-identity-submit').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Pilota creato' })).toBeVisible();

  // Same T0 hardening as the legacy spec: search by this test's own
  // run-unique lastName instead of assuming the row lands on page 1.
  await page.goto(`/it/dashboard/pilots?q=${encodeURIComponent(person.lastName)}`);
  await expect(rowFor(page, person.lastName)).toBeVisible();
}

test.describe('Pilots registry with archiving (Story 12.6, rebuilt from Story 2.1)', () => {
  test('staff/admin creates a pilot, who appears in the paginated searchable list (AC 2)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Giulia');

    await createPilot(page, person);

    const row = rowFor(page, person.lastName);
    await expect(row).toBeVisible();
    await expect(row.getByText('Senza accesso')).toBeVisible();
  });

  test('search filters the list by first name, last name or email (AC 2)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Marco');
    await createPilot(page, person);

    await page.goto('/it/dashboard/pilots');
    await page.getByTestId('pilots-search').fill(person.lastName);

    await expect(rowFor(page, person.lastName)).toBeVisible();
    // Debounced search: give the client time to push the new URL/refetch.
    await page.waitForTimeout(600);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(person.lastName)}`));
  });

  for (const width of [1440, 390]) {
    test(`pilot search preserves typing focus and browser history at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await loginExpectingDashboard(page, ADMIN_EMAIL);
      await page.goto('/it/dashboard/pilots');
      const input = page.getByTestId('pilots-search');
      const rows = width === 390 ? page.getByTestId(/^mobile-pilot-row-/) : page.getByTestId(/^pilot-row-/);
      const empty = page.getByTestId(width === 390 ? 'mobile-pilots-empty' : 'pilots-empty');
      await expect(rows.first()).toBeVisible();

      const prefix = 'absent-pilot-' + Date.now();
      const full = prefix + 'abc';
      await input.fill(prefix);
      await expect(page).toHaveURL(url => url.searchParams.get('q') === prefix);
      await expect(empty).toBeVisible();
      await expect(input).toBeFocused();
      await page.keyboard.type('abc');
      await expect(input).toHaveValue(full);
      await expect(page).toHaveURL(url => url.searchParams.get('q') === full);
      await page.goBack();
      await expect(input).toHaveValue(prefix);
      await page.goBack();
      await expect(input).toHaveValue('');
      await expect(rows.first()).toBeVisible();
      await page.goForward();
      await expect(input).toHaveValue(prefix);
      await expect(empty).toBeVisible();

      await input.fill(full);
      await page.keyboard.press('Tab');
      const nextControl = await page.locator(':focus').elementHandle();
      expect(nextControl).toBeTruthy();
      await expect(page).toHaveURL(url => url.searchParams.get('q') === full);
      expect(await nextControl!.evaluate(el => el === document.activeElement)).toBe(true);
      await nextControl!.dispose();

      // Resume typing while the previous filter's real response is still in flight.
      const slow = prefix + 'slow';
      const matchesSlowFilter = (url: URL) => url.searchParams.get('q') === slow;
      let release!: () => void;
      const canContinue = new Promise<void>(resolve => { release = resolve; });
      await page.route(matchesSlowFilter, async route => {
        await canContinue;
        await route.continue();
      });
      try {
        const request = page.waitForRequest(req => matchesSlowFilter(new URL(req.url())));
        await input.fill(slow);
        await request;
        await page.keyboard.type('z');
      } finally {
        release();
      }
      await expect(page).toHaveURL(url => url.searchParams.get('q') === slow + 'z');
      await expect(input).toHaveValue(slow + 'z');
      await expect(input).toBeFocused();
      await page.unroute(matchesSlowFilter);
    });
  }

  test('pilot row actions are disarmed across searches and browser history', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.goto('/it/dashboard/pilots');
    const toggle = page.locator('[data-testid^="pilot-suspend-toggle-"]:visible').first();
    await expect(toggle).toBeVisible();
    const personId = (await toggle.getAttribute('data-testid'))!.replace('pilot-suspend-toggle-', '');
    const name = await page.getByTestId('pilot-name-' + personId).innerText();
    const search = page.getByTestId('pilots-search');
    const confirm = page.getByTestId('pilot-suspend-confirm-' + personId);
    const action = page.getByTestId('pilot-suspend-toggle-' + personId);
    const prefix = name.trim().split(/\s/)[0]!;
    await search.fill(prefix);
    await expect(page).toHaveURL(url => url.searchParams.get('q') === prefix);
    await action.click();
    await expect(confirm).toBeVisible();

    await page.goBack();
    await expect(search).toHaveValue('');
    await expect(action).toBeVisible();
    await expect(confirm).toHaveCount(0);
    await action.click();
    await expect(confirm).toBeVisible();
    await page.goForward();
    await expect(search).toHaveValue(prefix);
    await expect(action).toBeVisible();
    await expect(confirm).toHaveCount(0);
  });

  test('pilot sheet stays closed when a previous search comes back', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.goto('/it/dashboard/pilots');
    const row = page.getByTestId(/^mobile-pilot-row-/).first();
    await expect(row).toBeVisible();
    const query = 'absent-sheet-' + Date.now();
    const matches = (url: URL) => url.searchParams.get('q') === query;
    let release!: () => void;
    const resume = new Promise<void>(resolve => { release = resolve; });
    await page.route(matches, async route => { await resume; await route.continue(); });
    const sheet = page.getByTestId('mobile-pilot-sheet');
    try {
      const request = page.waitForRequest(req => matches(new URL(req.url())));
      await page.getByTestId('pilots-search').fill(query);
      await request;
      await row.click();
      await expect(sheet).toBeVisible();
    } finally {
      release();
    }
    await expect(page.getByTestId('mobile-pilots-empty')).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.goBack();
    await expect(row).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.unroute(matches);
  });

  test('archiving a pilot (via the editor) removes them from the default list and shows them with the archived filter (AC 4/2)', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Sara');
    await createPilot(page, person);

    // `createPilot` already left the page on `?q=<lastName>` (T0 hardening) —
    // every navigation below preserves that filter, so every row lookup
    // stays volume-independent.
    const row = rowFor(page, person.lastName);
    await row.getByRole('button', { name: 'Modifica' }).click();
    await page.getByTestId('pilot-archive-toggle').click();
    await page.getByTestId('pilot-archive-confirm').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'archiviata' })).toBeVisible();
    await page.getByRole('button', { name: 'Chiudi' }).first().click();

    // The default (non-archived) list drops the row as soon as the
    // archive call resolves and `router.refresh()` re-fetches.
    await expect(row).toHaveCount(0);

    // Fresh navigation, same `?q=` filter: still gone from the default list.
    await page.goto(`/it/dashboard/pilots?q=${encodeURIComponent(person.lastName)}`);
    await expect(rowFor(page, person.lastName)).toHaveCount(0);

    // With the archived filter (AC 3, story 13.2: a toggle button, not a
    // checkbox; feedback utente 2026-07-28: the toggle shows ONLY archived
    // persons — actives are NOT mixed in).
    await page.getByTestId('pilots-toggle-archived').click();
    const archivedRow = rowFor(page, person.lastName);
    await expect(archivedRow).toBeVisible();

    // Restoring from the archived-only view: the row LEAVES this view (it is
    // no longer archived) and is back in the default list.
    await archivedRow.getByRole('button', { name: 'Modifica' }).click();
    await page.getByTestId('pilot-archive-toggle').click();
    await page.getByTestId('pilot-archive-confirm').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'ripristinata' })).toBeVisible();
    await page.getByRole('button', { name: 'Chiudi' }).first().click();
    await expect(rowFor(page, person.lastName)).toHaveCount(0);

    await page.getByTestId('pilots-toggle-archived').click();
    await expect(rowFor(page, person.lastName)).toBeVisible();
  });

  test('a pilot (without people.read) is redirected away from /dashboard/pilots (AD-5, AC 3)', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    await page.goto('/it/dashboard/pilots');
    await expect(page).toHaveURL(/\/it\/dashboard$/);
  });

  test('clicking the name navigates to the scheda persona, which renders saldo, ultimo volo, certificazioni and voli recenti from real fixtures (Story 13.3, AC 3 — the read-only profile slide-over is retired)', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Profilo');

    const personResponse = await page.request.post('/api/v1/people', {
      data: { firstName: person.firstName, lastName: person.lastName, email: person.email },
    });
    expect(personResponse.status()).toBe(201);
    const { id: personId } = (await personResponse.json()) as { id: string };

    const pilotProfileResponse = await page.request.put(`/api/v1/people/${personId}/profiles/pilot`, {
      data: { licenseNumber: `IT-PPL-${Date.now()}`, licenseType: 'PPL(A)' },
    });
    expect(pilotProfileResponse.status()).toBe(200);
    // Story 14.4 blast-radius fixture fix — see `ensureValidSeedExpiries`'s own doc-comment (e2e/helpers.ts).
    await ensureValidSeedExpiries(page, personId, 'PILOTS');

    // A UNIQUE aircraft (never reuse seed I-ABCD — avoids rate-collision with
    // parallel specs), created directly via the API (same shape as
    // `flight-log.spec.ts`'s `createAircraftWithRate`).
    const registration = `I-PRF${Date.now()}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase().slice(0, 20);
    const aircraftResponse = await page.request.post('/api/v1/aircraft', {
      data: { registration, type: 'Ultraleggero 3 assi', model: 'Test Model' },
    });
    expect(aircraftResponse.status()).toBe(201);
    const { id: aircraftId } = (await aircraftResponse.json()) as { id: string };

    await seedAircraftRate(aircraftId, { studentPriceCents: 16000, pilotPriceCents: 16000, validFrom: '2026-01-01' });

    // Gives ultimo-volo + voli-recenti (90 minutes -> "1:30").
    const flightResponse = await page.request.post('/api/v1/flights', {
      data: {
        aircraftId,
        personId,
        departureAirfield: 'LIMW',
        arrivalAirfield: 'LIME',
        flightType: 'TOURISM',
        takeoffAt: '2026-06-15T10:00:00.000Z',
        landingAt: '2026-06-15T11:30:00.000Z',
        force: true,
      },
    });
    expect(flightResponse.status()).toBe(201);

    // A non-trivial saldo (the exact figure is coupled to the flight charge
    // above — asserted generically below, never hardcoded).
    const topUpResponse = await page.request.post(`/api/v1/people/${personId}/account/top-ups`, {
      data: { amountCents: 20000, paymentMethod: 'CASH', effectiveDate: '2026-07-01' },
    });
    expect(topUpResponse.status()).toBe(200);

    const expiryTypeName = `Licenza ${Date.now()}`;
    const expiryTypeResponse = await page.request.post('/api/v1/expiry-types', {
      data: { name: expiryTypeName, scope: 'ALL' },
    });
    expect(expiryTypeResponse.status()).toBe(201);
    const { id: expiryTypeId } = (await expiryTypeResponse.json()) as { id: string };

    const expiryResponse = await page.request.post('/api/v1/expiries', {
      data: { personId, expiryTypeId, expiresAt: '2027-01-31' },
    });
    expect(expiryResponse.status()).toBe(201);

    await page.goto(`/it/dashboard/pilots?q=${encodeURIComponent(person.lastName)}`);
    await page.getByTestId(`pilot-name-${personId}`).click();

    // Story 13.3, AC 3: the name is now a plain navigation link to the
    // scheda persona — no more slide-over.
    await expect(page).toHaveURL(new RegExp(`/it/dashboard/people/${personId}$`));
    await expect(page.getByRole('heading', { name: `${person.lastName} ${person.firstName}` })).toBeVisible();

    // Saldo (the "Estratto conto" section's balance).
    await expect(page.getByTestId('account-balance')).toHaveText(/\d,\d{2}\s*€/);
    // Certificazioni: the read-only "Scadenze" list, filtered by the unique expiry-type name to disambiguate.
    const cert = page.getByTestId('person-expiry-row').filter({ hasText: expiryTypeName });
    await expect(cert).toContainText('31/01/2027');
    // Ultimo volo / voli recenti: the "Ultimi voli" panel.
    const flightRow = page.getByTestId('recent-flight-row');
    await expect(flightRow).toContainText('15/06/2026');
    await expect(flightRow).toContainText('LIMW → LIME');
    await expect(flightRow).toContainText('1:30');
  });

  test('a pilot gets a 403 AD-8 envelope from GET /api/v1/people directly (AC 3)', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    const response = await page.request.get('/api/v1/people');
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  test('GET /api/v1/people returns the AD-8 401 envelope without a session', async ({ request }) => {
    const response = await request.get('/api/v1/people');
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });
});

// --- One-step create form + inline expiries editor (Story 13.2) ------------

type MailpitMessageSummary = { ID: string; Subject: string };
type MailpitFullMessage = { Text: string; Subject: string };
const MAILPIT_API = 'http://localhost:8025/api/v1';

/** Same Mailpit-polling helper as `e2e/api-v1.spec.ts`'s `waitForMailpitMessage`. */
async function waitForMailpitMessage(to: string, subjectIncludes: string, timeoutMs = 15_000): Promise<MailpitFullMessage> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const searchResponse = await fetch(`${MAILPIT_API}/search?query=${encodeURIComponent(`to:${to}`)}`);
    const searchBody = (await searchResponse.json()) as { messages: MailpitMessageSummary[] };
    const found = searchBody.messages.find((message) => message.Subject.includes(subjectIncludes));

    if (found) {
      const messageResponse = await fetch(`${MAILPIT_API}/message/${found.ID}`);
      return (await messageResponse.json()) as MailpitFullMessage;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`No Mailpit message to "${to}" with subject containing "${subjectIncludes}" within ${timeoutMs}ms`);
}

test.describe('One-step create form + inline expiries editor (Story 13.2)', () => {
  test('creates a pilot with profile, a rating, a medical expiry and access in ONE composite submit (AC 1/6)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Composite');

    // Real catalogue ids, scoped to PILOTS (the profile this test activates) — same convention as `e2e/api-v1.spec.ts`'s own composite-create test.
    const ratingTypesResponse = await page.request.get('/api/v1/expiry-types?kind=RATING');
    const ratingTypes = (await ratingTypesResponse.json()) as Array<{ id: string; scope: string }>;
    const ratingType = ratingTypes.find((type) => type.scope === 'PILOTS');
    expect(ratingType).toBeDefined();

    const medicalTypesResponse = await page.request.get('/api/v1/expiry-types?kind=MEDICAL');
    // Story 19.7a (R-19-j): visits have no scope (all `ALL`) — the seeded class 2, by name.
    const medicalTypes = (await medicalTypesResponse.json()) as Array<{ id: string; name: string }>;
    const medicalType = medicalTypes.find((type) => type.name === 'Visita medica classe 2');
    expect(medicalType).toBeDefined();

    const accessEmail = `composite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@airmanager.local`;

    await page.goto('/it/dashboard/pilots');
    await page.getByTestId('pilots-new-button').click();
    const form = page.getByTestId('pilot-identity-form');
    await form.getByLabel('Nome', { exact: true }).fill(person.firstName);
    await form.getByLabel('Cognome', { exact: true }).fill(person.lastName);
    await form.getByLabel('Email', { exact: true }).fill(person.email);

    // Profile activation (pilot), inline in the SAME form (AC 1).
    await form.getByTestId('new-person-activate-pilot').check();
    await form.getByTestId('new-person-pilot-license-number').fill('IT-PPL-E2E');
    await form.getByTestId('new-person-pilot-license-type').fill('PPL(A)');

    // A rating chip + mandatory date (R-13.1-c), and a medical chip + date, both in the SAME section (AC 1/2).
    await form.getByTestId(`rating-chip-${ratingType!.id}`).click();
    await form.getByTestId(`rating-date-${ratingType!.id}`).fill('2099-01-01');
    await form.getByTestId(`medical-chip-${medicalType!.id}`).click();
    await form.getByTestId(`medical-date-${medicalType!.id}`).fill('2099-06-01');

    // Access (admin-only), bundled into the same composite payload.
    await form.getByTestId('new-person-grant-access').check();
    await form.getByTestId('new-person-access-email').fill(accessEmail);
    await form.getByTestId('new-person-access-role-PILOT').check();

    await page.getByTestId('pilot-identity-submit').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Pilota creato' })).toBeVisible();

    // ONE row, created by the ONE composite call (no partial creation visible).
    await page.goto(`/it/dashboard/pilots?q=${encodeURIComponent(person.lastName)}`);
    const row = rowFor(page, person.lastName);
    await expect(row).toBeVisible();
    await expect(row.getByText('Senza accesso')).toHaveCount(0);

    const inviteEmail = await waitForMailpitMessage(accessEmail, 'invito');
    expect(inviteEmail.Text).toContain('set-password');
  });

  test('inline editor: adds and removes a rating via chip + date and the single Salva, without leaving the person editor (AC 2; story 19.4 AD-8)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('Inline');
    await createPilot(page, person);

    // No profile activated on this bare pilot -> only `ALL`-scoped chips are offered (the scope filter, AC 1/2).
    // A run-unique ALL-scope type — NOT the seeded "Quota associativa" (kind MEMBERSHIP since story 19.7a),
    // which is never offered by this picker (asserted below).
    const typeName = `Rating ALL ${Date.now()}`;
    const typeResponse = await page.request.post('/api/v1/expiry-types', { data: { name: typeName, scope: 'ALL' } });
    expect(typeResponse.status()).toBe(201);
    const { id: ratingTypeId } = (await typeResponse.json()) as { id: string };

    const row = rowFor(page, person.lastName);
    await row.getByRole('button', { name: 'Modifica' }).click();

    // The chip adds a draft row (nothing written yet); the Salva writes it.
    const ratingsEditor = page.getByTestId('pilot-ratings-editor');
    await ratingsEditor.getByTestId(`expiry-chip-${ratingTypeId}`).click();
    await expect(ratingsEditor.getByTestId(`expiry-row-${ratingTypeId}`)).toHaveAttribute('data-state', 'new');
    await ratingsEditor.getByTestId(`expiry-date-${ratingTypeId}`).fill('2099-03-01');
    await page.getByTestId('pilot-identity-submit').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Dati aggiornati.' })).toBeVisible();
    await expect(ratingsEditor.getByTestId(`expiry-row-${ratingTypeId}`)).toHaveAttribute('data-state', 'saved');

    // The link to the standalone Scadenze page is gone (AC 2).
    await expect(page.getByText('Gestisci in Scadenze')).toHaveCount(0);

    // Regression-guard (review F3, PO decision 2026-07-24; story 19.7a D-1): "Quota associativa" is a
    // financial obligation, its own MEMBERSHIP kind — never offered as a chip here, never among the ratings.
    const catalogResponse = await page.request.get('/api/v1/expiry-types?kind=MEMBERSHIP');
    const catalog = (await catalogResponse.json()) as Array<{ id: string; name: string }>;
    expect(catalog.map((type) => type.name)).toEqual(['Quota associativa']);
    const membershipFeeType = catalog[0];
    const ratingsResponse = await page.request.get('/api/v1/expiry-types?kind=RATING');
    expect(((await ratingsResponse.json()) as Array<{ id: string }>).some((type) => type.id === membershipFeeType!.id)).toBe(false);
    await expect(ratingsEditor.getByTestId(`expiry-chip-${membershipFeeType!.id}`)).toHaveCount(0);
    await expect(ratingsEditor.getByTestId(`expiry-row-${membershipFeeType!.id}`)).toHaveCount(0);

    // "Rimuovi" only marks the row (reversible until the Salva); the Salva deletes it.
    await ratingsEditor.getByTestId(`expiry-remove-${ratingTypeId}`).click();
    await expect(ratingsEditor.getByTestId(`expiry-row-${ratingTypeId}`)).toHaveAttribute('data-state', 'removed');
    await page.getByTestId('pilot-identity-submit').click();
    await expect(ratingsEditor.getByTestId(`expiry-row-${ratingTypeId}`)).toHaveCount(0);
  });

  test('inline editor: moves the date of an existing rating, written by the single Salva (AC 2; story 19.4 AD-8)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('EditDate');

    const personResponse = await page.request.post('/api/v1/people', {
      data: { firstName: person.firstName, lastName: person.lastName, email: person.email },
    });
    expect(personResponse.status()).toBe(201);
    const { id: personId } = (await personResponse.json()) as { id: string };

    const typeName = `Rating Edit ${Date.now()}`;
    const typeResponse = await page.request.post('/api/v1/expiry-types', { data: { name: typeName, scope: 'ALL' } });
    expect(typeResponse.status()).toBe(201);
    const { id: ratingTypeId } = (await typeResponse.json()) as { id: string };

    const expiryResponse = await page.request.post('/api/v1/expiries', { data: { personId, expiryTypeId: ratingTypeId, expiresAt: '2099-01-01' } });
    expect(expiryResponse.status()).toBe(201);

    await page.goto(`/it/dashboard/pilots?q=${encodeURIComponent(person.lastName)}`);
    const row = rowFor(page, person.lastName);
    await row.getByRole('button', { name: 'Modifica' }).click();

    const ratingsEditor = page.getByTestId('pilot-ratings-editor');
    const expiryRow = ratingsEditor.getByTestId(`expiry-row-${ratingTypeId}`);
    await expect(expiryRow).toHaveAttribute('data-state', 'saved');
    await ratingsEditor.getByTestId(`expiry-date-${ratingTypeId}`).fill('2099-12-31');
    await expect(expiryRow).toHaveAttribute('data-state', 'changed');
    await page.getByTestId('pilot-identity-submit').click();
    await expect(expiryRow).toHaveAttribute('data-state', 'saved');
    await expect(ratingsEditor.getByTestId(`expiry-date-${ratingTypeId}`)).toHaveValue('2099-12-31');
    const expiries = (await (await page.request.get(`/api/v1/people/${personId}/expiries`)).json()) as Array<{ expiryTypeId: string; expiresAt: string }>;
    expect(expiries.find((expiry) => expiry.expiryTypeId === ratingTypeId)?.expiresAt).toBe('2099-12-31');
  });

  test('instructor editor: adds a Rating from the catalogue chips (AC 5, gap N6 from 13.1)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('InstrRating');

    const personResponse = await page.request.post('/api/v1/people', {
      data: { firstName: person.firstName, lastName: person.lastName, email: person.email },
    });
    expect(personResponse.status()).toBe(201);
    const { id: personId } = (await personResponse.json()) as { id: string };

    const instructorProfileResponse = await page.request.put(`/api/v1/people/${personId}/profiles/instructor`, { data: {} });
    expect(instructorProfileResponse.status()).toBe(200);

    // The seed has no INSTRUCTORS-scope RATING type — a run-unique one, same convention as the pilot tests above.
    const typeName = `Abilitazione istruttore ${Date.now()}`;
    const typeResponse = await page.request.post('/api/v1/expiry-types', { data: { name: typeName, scope: 'INSTRUCTORS' } });
    expect(typeResponse.status()).toBe(201);
    const { id: ratingTypeId } = (await typeResponse.json()) as { id: string };

    await page.goto('/it/dashboard/instructors');
    await page.getByTestId(`instructor-edit-${personId}`).click();
    // Story 19.2 (AC 4): the loaded anagrafica (asserted first, so the count
    // below is not read against the loading placeholder) lacks the removed field.
    const identityForm = page.getByTestId('instructor-identity-form');
    await expect(identityForm.getByLabel('Nome', { exact: true })).toHaveValue(person.firstName);
    await expect(identityForm.getByLabel('Codice fiscale', { exact: true })).toHaveCount(0);

    await page.getByTestId(`expiry-chip-${ratingTypeId}`).click();
    await page.getByTestId(`expiry-date-${ratingTypeId}`).fill('2099-05-01');
    await page.getByTestId('instructor-identity-submit').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Modifiche salvate.' })).toBeVisible();
    // Asserted on the API: the Salva refreshes the page, and the instructors
    // console re-mounts (closing the editor) when a parallel spec changed the
    // number of instructors meanwhile (see `instructor-rates.spec.ts#saveAndReopen`).
    const expiries = (await (await page.request.get(`/api/v1/people/${personId}/expiries`)).json()) as Array<{ expiryTypeId: string; expiresAt: string }>;
    expect(expiries.find((expiry) => expiry.expiryTypeId === ratingTypeId)?.expiresAt).toBe('2099-05-01');
  });

  test('client blocks submit when a selected Ratings chip has no date — no create request fires (AC 1)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('NoDate');

    const ratingTypesResponse = await page.request.get('/api/v1/expiry-types?kind=RATING');
    const ratingTypes = (await ratingTypesResponse.json()) as Array<{ id: string; scope: string }>;
    const ratingType = ratingTypes.find((type) => type.scope === 'PILOTS');
    expect(ratingType).toBeDefined();

    const createRequests: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/v1/people')) createRequests.push(request.url());
    });

    await page.goto('/it/dashboard/pilots');
    await page.getByTestId('pilots-new-button').click();
    const form = page.getByTestId('pilot-identity-form');
    await form.getByLabel('Nome', { exact: true }).fill(person.firstName);
    await form.getByLabel('Cognome', { exact: true }).fill(person.lastName);
    await form.getByLabel('Email', { exact: true }).fill(person.email);

    await form.getByTestId('new-person-activate-pilot').check();
    await form.getByTestId('new-person-pilot-license-number').fill('IT-PPL-NODATE');
    await form.getByTestId('new-person-pilot-license-type').fill('PPL(A)');

    // Select the chip but leave the mandatory date empty (R-13.1-c).
    await form.getByTestId(`rating-chip-${ratingType!.id}`).click();

    await page.getByTestId('pilot-identity-submit').click();

    await expect(form.getByText('La data di scadenza è obbligatoria.')).toBeVisible();
    await expect(page.getByTestId('toast').filter({ hasText: 'Pilota creato' })).toHaveCount(0);
    expect(createRequests).toHaveLength(0);
  });

  // Story 19.3 (Q-19.3-c): the student profile now excludes the instructor
  // one, so the legal multi-profile combination is pilot + instructor.
  test('creates a person with PILOT and INSTRUCTOR profiles together in ONE composite submit (multi-profile)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const person = uniquePerson('MultiProfile');

    await page.goto('/it/dashboard/pilots');
    await page.getByTestId('pilots-new-button').click();
    const form = page.getByTestId('pilot-identity-form');
    await form.getByLabel('Nome', { exact: true }).fill(person.firstName);
    await form.getByLabel('Cognome', { exact: true }).fill(person.lastName);
    await form.getByLabel('Email', { exact: true }).fill(person.email);

    await form.getByTestId('new-person-activate-pilot').check();
    await form.getByTestId('new-person-pilot-license-number').fill('IT-PPL-MULTI');
    await form.getByTestId('new-person-pilot-license-type').fill('PPL(A)');
    await form.getByTestId('new-person-activate-instructor').check();

    await page.getByTestId('pilot-identity-submit').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Pilota creato' })).toBeVisible();

    const searchResponse = await page.request.get(`/api/v1/people?q=${encodeURIComponent(person.email)}`);
    expect(searchResponse.status()).toBe(200);
    const { items } = (await searchResponse.json()) as { items: Array<{ id: string }> };
    expect(items).toHaveLength(1);

    const detailResponse = await page.request.get(`/api/v1/people/${items[0]!.id}`);
    expect(detailResponse.status()).toBe(200);
    const detail = (await detailResponse.json()) as {
      pilotProfile: { deactivatedAt: string | null } | null;
      instructorProfile: { deactivatedAt: string | null } | null;
    };
    expect(detail.pilotProfile?.deactivatedAt).toBeNull();
    expect(detail.instructorProfile?.deactivatedAt).toBeNull();
  });
});
