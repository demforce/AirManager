import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const ADMIN_EMAIL = 'admin@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/membership-fee.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example).');
}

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

async function createPilotPerson(page: Page): Promise<{ personId: string; firstName: string; lastName: string }> {
  const suffix = uniqueSuffix();
  const firstName = 'Socio';
  const lastName = `Quota-${suffix}`;
  const personResponse = await page.request.post('/api/v1/people', { data: { firstName, lastName } });
  expect(personResponse.status()).toBe(201);
  const person = (await personResponse.json()) as { id: string };
  const profileResponse = await page.request.put(`/api/v1/people/${person.id}/profiles/pilot`, {
    data: { licenseNumber: `IT-PPL-${suffix}`, licenseType: 'PPL(A)' },
  });
  expect(profileResponse.status()).toBe(200);
  return { personId: person.id, firstName, lastName };
}

function personOptionLabel(person: { firstName: string; lastName: string }): string {
  return `${person.lastName} ${person.firstName}`;
}

/** Same top-up pattern as `account-adjustments.spec.ts`/story 12.9 — `createPilotPerson`'s freshly-activated pilot profile has an Account at a ZERO balance (review F3: an addebito that would take it below zero is now refused), so most charging tests below pre-load it well above any fee amount they use. */
async function topUpAccount(page: Page, personId: string, amountCents: number): Promise<void> {
  const response = await page.request.post(`/api/v1/people/${personId}/account/top-ups`, {
    data: { amountCents, paymentMethod: 'CASH', effectiveDate: '2026-07-01' },
  });
  expect(response.status()).toBe(200);
}

/**
 * "Quota associativa" (Story 12.11, AC 7; ratifiche utente 1/1a/1b): the
 * action debits the account (ADJUSTMENT, visible in Contabilità) AND
 * creates/renews the "Quota associativa" Expiry (visible in the Scadenze
 * registry) in ONE gesture.
 *
 * `mode: 'serial'` (Dev Agent Record): every test in this file writes the
 * SAME global `membership.annualFeeCents` setting — under `fullyParallel`
 * (`playwright.config.ts`) two of these tests racing on different workers
 * would clobber each other's fee value mid-test (verified during dev
 * verification: a parallel run intermittently read back a SIBLING test's fee
 * instead of its own). Serial execution removes that race entirely.
 */
test.describe.configure({ mode: 'serial' });

test.describe('Quota associativa (Story 12.11, AC 7)', () => {
  test('charging a pilot for the first time creates an ADJUSTMENT movement (visible in billing) and a NEW "Quota associativa" expiry (visible in the registry), 12 months out', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    // Ensure a non-zero default fee is configured (the action is disabled otherwise).
    const feeResponse = await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 5000 } });
    expect(feeResponse.status()).toBe(200);

    const pilot = await createPilotPerson(page);
    await topUpAccount(page, pilot.personId, 100_000); // review F3: sufficient balance for the addebito below

    await page.goto('/it/dashboard/expiries');
    await page.getByTestId('scadenze-membership-fee-button').click();
    const panel = page.getByTestId('membership-fee-panel');
    await expect(panel).toBeVisible();

    const combobox = panel.getByRole('combobox', { name: 'Persona' });
    await combobox.click();
    await combobox.fill(pilot.lastName);
    await page.getByRole('option', { name: personOptionLabel(pilot), exact: true }).click();

    await expect(panel.getByTestId('membership-fee-amount')).toHaveValue('50.00');
    await panel.getByTestId('membership-fee-submit').click();
    await expect(panel.getByTestId('membership-fee-success')).toBeVisible();

    // Visible in Contabilità: an ADJUSTMENT movement for this pilot, negative amount (addebito).
    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    expect(movementsResponse.status()).toBe(200);
    const movements = (await movementsResponse.json()) as { items: { type: string; amountCents: number; description: string | null }[] };
    const adjustment = movements.items.find((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa'));
    expect(adjustment).toBeDefined();
    expect(adjustment?.amountCents).toBe(-5000);

    // Visible in the Scadenze registry: a "Quota associativa" expiry, ~12 months out.
    const expiriesResponse = await page.request.get(`/api/v1/people/${pilot.personId}/expiries`);
    expect(expiriesResponse.status()).toBe(200);
    const expiries = (await expiriesResponse.json()) as { typeName: string; expiresAt: string }[];
    const membershipExpiry = expiries.find((e) => e.typeName === 'Quota associativa');
    expect(membershipExpiry).toBeDefined();
    const expectedYear = new Date().getUTCFullYear() + 1;
    expect(membershipExpiry?.expiresAt.startsWith(String(expectedYear))).toBe(true);
  });

  test('a second charge for the SAME pilot RENEWS the existing expiry (rolling forward from its current expiresAt) rather than creating a duplicate', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 3000 } });

    const pilot = await createPilotPerson(page);
    await topUpAccount(page, pilot.personId, 100_000); // review F3: sufficient balance for both charges below

    const firstCharge = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { amountCents: 3000 },
    });
    expect(firstCharge.status()).toBe(200);
    const firstBody = (await firstCharge.json()) as { expiryId: string; expiresAt: string };

    const secondCharge = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { amountCents: 3000 },
    });
    expect(secondCharge.status()).toBe(200);
    const secondBody = (await secondCharge.json()) as { expiryId: string; expiresAt: string };

    // Same expiry row, renewed (never a second "Quota associativa" row for the same person).
    expect(secondBody.expiryId).toBe(firstBody.expiryId);
    expect(secondBody.expiresAt > firstBody.expiresAt).toBe(true);

    const expiriesResponse = await page.request.get(`/api/v1/people/${pilot.personId}/expiries`);
    const expiries = (await expiriesResponse.json()) as { typeName: string }[];
    expect(expiries.filter((e) => e.typeName === 'Quota associativa')).toHaveLength(1);
  });

  test('a repeated request with the SAME Idempotency-Key replays the first response instead of double-charging', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 4000 } });

    const pilot = await createPilotPerson(page);
    await topUpAccount(page, pilot.personId, 100_000); // review F3: sufficient balance for the addebito below
    const key = crypto.randomUUID();

    const first = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, {
      headers: { 'Idempotency-Key': key },
      data: { amountCents: 4000 },
    });
    expect(first.status()).toBe(200);
    const firstBody = await first.json();

    const replay = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, {
      headers: { 'Idempotency-Key': key },
      data: { amountCents: 4000 },
    });
    expect(replay.status()).toBe(200);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(firstBody);

    // Only ONE ADJUSTMENT for this pilot — the replay never re-executed the charge.
    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    const movements = (await movementsResponse.json()) as { items: { type: string; description: string | null }[] };
    expect(movements.items.filter((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa'))).toHaveLength(1);
  });

  test('the endpoint requires an Idempotency-Key header (422 without it); gated finance.manage', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page);
    await topUpAccount(page, pilot.personId, 100_000); // sufficient balance for the addebito below

    // Story 19.10 (AC 37a): with `force` too — the deroga never waives the key.
    for (const data of [{ amountCents: 1000 }, { amountCents: 1000, force: true }]) {
      const missingKey = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, { data });
      expect(missingKey.status()).toBe(422);
      expect((await missingKey.json()).error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    }

    const withKey = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { amountCents: 1000 },
    });
    expect(withKey.status()).toBe(200);
  });

  test('story 19.10 (AC 37b/c): a zero balance answers the shared 422 REQUIREMENTS_NOT_MET; the same Idempotency-Key resent with force charges (the 422 freed it), and its replay charges nothing more', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const pilot = await createPilotPerson(page); // no top-up: balance stays 0
    const key = crypto.randomUUID();

    const refused = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, { headers: { 'Idempotency-Key': key }, data: { amountCents: 5000 } });
    expect(refused.status()).toBe(422);
    expect((await refused.json()).error).toEqual({
      code: 'REQUIREMENTS_NOT_MET',
      message: 'Requirements not met: BALANCE.',
      details: { failures: [{ type: 'BALANCE', role: 'person', personName: `${pilot.firstName} ${pilot.lastName}`, balanceCents: 0, costCents: 5000 }] },
    });

    const forced = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, { headers: { 'Idempotency-Key': key }, data: { amountCents: 5000, force: true } });
    expect(forced.status(), await forced.text()).toBe(200);
    const forcedBody = (await forced.json()) as { balanceCents: number; balanceAlert: boolean };
    expect(forcedBody).toMatchObject({ balanceCents: -5000, balanceAlert: true });

    const replay = await page.request.post(`/api/v1/people/${pilot.personId}/membership-fee`, { headers: { 'Idempotency-Key': key }, data: { amountCents: 5000, force: true } });
    expect(replay.status()).toBe(200);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(forcedBody);

    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    const movements = (await movementsResponse.json()) as { items: { type: string; amountCents: number; description: string | null }[] };
    expect(movements.items.filter((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa')).map((m) => m.amountCents)).toEqual([-5000]);
  });

  test('an addebito a ZERO-balance pilot cannot cover shows the shared requirements warning inside the panel — saldo and importo — and charges nothing; «Annulla» goes back to the form intact (story 19.10, AC 38)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 5000 } });

    const pilot = await createPilotPerson(page); // no top-up: balance stays 0

    await page.goto('/it/dashboard/expiries');
    await page.getByTestId('scadenze-membership-fee-button').click();
    const panel = page.getByTestId('membership-fee-panel');
    await expect(panel).toBeVisible();

    const combobox = panel.getByRole('combobox', { name: 'Persona' });
    await combobox.click();
    await combobox.fill(pilot.lastName);
    await page.getByRole('option', { name: personOptionLabel(pilot), exact: true }).click();

    // The checkbox of the old override is gone: the deroga is the warning's «Procedi comunque».
    await expect(panel.getByTestId('membership-fee-override-checkbox')).toHaveCount(0);
    await panel.getByTestId('membership-fee-submit').click();

    const warning = panel.getByTestId('requirements-warning');
    await expect(warning).toBeVisible();
    await expect(warning.getByTestId('requirements-warning-item')).toHaveText([
      `${pilot.firstName} ${pilot.lastName} (pilota/allievo) — Saldo insufficiente: saldo 0,00 €, costo 50,00 €`,
    ]);
    await expect(panel.getByTestId('membership-fee-error')).toHaveCount(0);
    await expect(panel.getByTestId('membership-fee-success')).toHaveCount(0);

    // No account movement / expiry was created — the addebito never happened.
    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    const movements = (await movementsResponse.json()) as { items: { type: string; description: string | null }[] };
    expect(movements.items.filter((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa'))).toHaveLength(0);

    await warning.getByTestId('requirements-cancel').click();
    await expect(panel.getByTestId('requirements-warning')).toHaveCount(0);
    await expect(combobox).toHaveValue(personOptionLabel(pilot));
    await expect(panel.getByTestId('membership-fee-amount')).toHaveValue('50.00');
    await expect(panel.getByTestId('membership-fee-submit')).toBeFocused();
  });

  test('«Procedi comunque» on that warning charges the ZERO-balance pilot below zero: −50,00 € and the fee renewed for 12 months (story 19.10, AC 38)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 5000 } });

    const pilot = await createPilotPerson(page); // no top-up: balance stays 0

    await page.goto('/it/dashboard/expiries');
    await page.getByTestId('scadenze-membership-fee-button').click();
    const panel = page.getByTestId('membership-fee-panel');
    await expect(panel).toBeVisible();

    const combobox = panel.getByRole('combobox', { name: 'Persona' });
    await combobox.click();
    await combobox.fill(pilot.lastName);
    await page.getByRole('option', { name: personOptionLabel(pilot), exact: true }).click();
    await panel.getByTestId('membership-fee-submit').click();

    await panel.getByTestId('requirements-warning').getByTestId('requirements-proceed').click();
    const success = panel.getByTestId('membership-fee-success');
    await expect(success).toBeVisible();
    await expect(success).toContainText('-50,00 €');
    await expect(panel.getByTestId('requirements-warning')).toHaveCount(0);

    const movementsResponse = await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`);
    const movements = (await movementsResponse.json()) as { items: { type: string; amountCents: number; description: string | null }[] };
    const adjustment = movements.items.find((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa'));
    expect(adjustment?.amountCents).toBe(-5000); // balance now -5000, below zero — allowed by the deroga.

    const expiriesResponse = await page.request.get(`/api/v1/people/${pilot.personId}/expiries`);
    const fee = ((await expiriesResponse.json()) as { typeName: string; expiresAt: string }[]).find((e) => e.typeName === 'Quota associativa');
    const now = new Date();
    expect(fee?.expiresAt.slice(0, 4)).toBe(String(now.getFullYear() + 1));
  });

  test('an uncertain fee charge can be retried after reloading without a second charge (story 16.10)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 3500 } });

    const pilot = await createPilotPerson(page);
    await topUpAccount(page, pilot.personId, 100_000); // the charge is covered: no requirements warning

    const keys: string[] = [];
    const committed: { status?: number; expiresAt?: string } = {};
    await page.route(`**/api/v1/people/${pilot.personId}/membership-fee`, async (route) => {
      keys.push(route.request().headers()['idempotency-key'] ?? '');
      if (keys.length === 1) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      } else if (keys.length === 2) {
        const response = await route.fetch();
        committed.status = response.status();
        committed.expiresAt = ((await response.json()) as { expiresAt: string }).expiresAt;
        await route.abort('connectionreset');
      } else if (keys.length === 3) {
        // Exercise the client contract explicitly without timing a DB lock.
        await route.fulfill({ status: 409, json: { error: { code: 'IDEMPOTENCY_IN_PROGRESS' } } });
      } else {
        await route.continue();
      }
    });

    const panel = page.getByTestId('membership-fee-panel');
    const submit = panel.getByTestId('membership-fee-submit');
    const error = panel.getByTestId('membership-fee-error');
    const openFeeForm = async () => {
      await page.getByTestId('scadenze-membership-fee-button').click();
      const combobox = panel.getByRole('combobox', { name: 'Persona' });
      await combobox.click();
      await combobox.fill(pilot.lastName);
      await page.getByRole('option', { name: personOptionLabel(pilot), exact: true }).click();
    };
    await page.goto('/it/dashboard/expiries');
    await openFeeForm();

    await submit.click(); // HTTP 500 cannot prove that the charge failed.
    await expect(error).toContainText('L’operazione potrebbe essere già stata registrata');
    await expect(submit).toBeEnabled();

    await submit.click(); // The local service commits, but the browser loses the response.
    await expect.poll(() => committed.status).toBe(200);
    await expect(error).toContainText('L’operazione potrebbe essere già stata registrata');
    await expect(submit).toBeEnabled();

    await submit.click(); // A pending response must not throw the saved key away.
    await expect(error).toContainText('Operazione in corso');
    await page.reload();
    await openFeeForm();

    const replayed = page.waitForResponse((response) => response.url().endsWith(`/people/${pilot.personId}/membership-fee`) && response.request().method() === 'POST');
    await submit.click();
    const retry = await replayed;
    expect(retry.status()).toBe(200);
    expect(retry.headers()['idempotency-replayed']).toBe('true');
    await expect(panel.getByTestId('membership-fee-success')).toBeVisible();

    expect(keys).toHaveLength(4);
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);

    const movements = (await (await page.request.get(`/api/v1/people/${pilot.personId}/account/movements`)).json()) as {
      items: { type: string; amountCents: number; description: string | null }[];
    };
    expect(movements.items.filter((m) => m.type === 'ADJUSTMENT' && m.description?.startsWith('Quota associativa')).map((m) => m.amountCents)).toEqual([-3500]);

    const expiries = (await (await page.request.get(`/api/v1/people/${pilot.personId}/expiries`)).json()) as { typeName: string; expiresAt: string }[];
    const fee = expiries.find((e) => e.typeName === 'Quota associativa');
    // `expiresAt === committed.expiresAt` already separates a +12-month renewal
    // (the only charge that actually committed) from +24 (a double charge) —
    // review F4: a further absolute-year assertion here added no discriminance
    // and was flaky on a UTC runner between 23:00 and 24:00 UTC on 31/12.
    expect(fee?.expiresAt).toBe(committed.expiresAt);
  });

  test('a zero fee disables the button and a filter reads the new amount set in another tab', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 0 } });

    await page.goto('/it/dashboard/expiries');
    const button = page.getByTestId('scadenze-membership-fee-button');
    await expect(button).toBeDisabled();
    const input = page.getByTestId('scadenze-filter-pilot');
    try {
      expect((await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 4710 } })).status()).toBe(200);
      await input.fill('AggiornamentoQuota');
      await expect(button).toBeEnabled();
      await button.click();
      await expect(page.getByTestId('membership-fee-amount')).toHaveValue('47.10');
    } finally {
      expect((await page.request.put('/api/v1/settings/membership-fee', { data: { annualFeeCents: 0 } })).status()).toBe(200);
    }
  });
});
