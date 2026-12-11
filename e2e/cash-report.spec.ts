import { execFileSync } from 'node:child_process';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { todayRome } from './helpers';

const ADMIN_EMAIL = 'admin@airmanager.local';
const PILOT_EMAIL = 'pilot@airmanager.local';
const SEED_PASSWORD = process.env['SEED_ADMIN_PASSWORD'];

if (!SEED_PASSWORD) {
  throw new Error('e2e/cash-report.spec.ts requires SEED_ADMIN_PASSWORD (see .env.example).');
}

/** Same login helper as cash-register.spec.ts. */
async function loginExpectingDashboard(page: Page, email: string): Promise<void> {
  await page.goto('/it/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(SEED_PASSWORD!);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(/\/it\/dashboard$/);
}

/**
 * The cash register (and therefore the report over it) is GLOBAL and
 * append-only (AD-3, story 3.4): every scenario isolates itself with its OWN
 * unique category.
 */
function uniqueCategoryName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Creates a cash category via the API (admin session) and returns its id. */
async function createCategory(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/v1/cash-categories', { data: { name } });
  expect(response.status()).toBe(201);
  const created = (await response.json()) as { id: string };
  return created.id;
}

/** Records a manual movement via the API. */
async function recordMovement(page: Page, categoryId: string, amountCents: number, effectiveDate: string, description?: string): Promise<void> {
  const response = await page.request.post('/api/v1/cash-movements', {
    data: { categoryId, amountCents, paymentMethod: 'CASH', effectiveDate, description },
  });
  expect(response.status()).toBe(201);
}

/** Today, `YYYY-MM-DD`, server-clock UTC — same convention `getBillingKpis`'s Europe/Rome "current month" reads (both land in the same calendar month in practice for this suite's run window). */
test.describe('Financial report over the cash ledger — per-category via billing + PDF export (Story 3.5, port to story 12.9; "Per categoria" panel story Billing-2)', () => {
  test('entrate/uscite/netto recorded TODAY show up in billing\'s "Per categoria" panel (ratifica utente 2: month-anchored, not a free period) — BOTH directions contribute, netted, never just the positive side (AC 1/2; story Billing-2, §2: la categoria dice di cosa, il movimento dice in che direzione)', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    const categoryName = uniqueCategoryName('Report');
    const categoryId = await createCategory(page, categoryName);
    const today = todayRome();
    await recordMovement(page, categoryId, 10000, today);
    await recordMovement(page, categoryId, -4000, today);

    await page.goto('/it/dashboard/billing');
    const row = page.getByTestId('billing-by-category-row').filter({ hasText: categoryName });
    await expect(row).toBeVisible();
    // Both directions show for the SAME category (entrate 100,00 €, uscite -40,00 €), netted to 60,00 €.
    await expect(row).toContainText(/100,00\s€/);
    await expect(row).toContainText(/-40,00\s€/);
    await expect(row).toContainText(/60,00\s€/);
  });

  test('"Report cassa (PDF)" from the cash by category section downloads (200, application/pdf), defaulting to the current month when no period filter is applied (AC 2, story 10.2)', async ({
    page,
  }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.goto('/it/dashboard/billing');
    const pdfLink = page.getByTestId('billing-cash-report-pdf');
    await expect(pdfLink).toHaveAccessibleName('Report di cassa (PDF)');
    const href = await pdfLink.getAttribute('href');
    expect(href).toContain('/api/v1/cash-report/pdf');

    const response = await page.request.get(href!);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('application/pdf');
  });

  test('a period with no movements shows all-zero totals over the raw JSON report API (AC 1)', async ({ page }) => {
    await loginExpectingDashboard(page, ADMIN_EMAIL);

    // A run-unique, guaranteed-empty date range (no category was ever created for these random future days).
    const dayOffset = Math.floor(Math.random() * 9_000);
    const day1 = new Date(Date.UTC(2035, 0, 1) + dayOffset * 86_400_000).toISOString().slice(0, 10);
    const day2 = new Date(Date.UTC(2035, 0, 1) + (dayOffset + 1) * 86_400_000).toISOString().slice(0, 10);

    const response = await page.request.get(`/api/v1/cash-report?from=${day1}&to=${day2}`);
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { totalInCents: number; totalOutCents: number; netCents: number; categories: unknown[] };
    expect(body.totalInCents).toBe(0);
    expect(body.totalOutCents).toBe(0);
    expect(body.netCents).toBe(0);
    expect(body.categories).toEqual([]);
  });

  test('both export choices remain clickable outside a short filtered ledger and download named files', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginExpectingDashboard(page, ADMIN_EMAIL);
    await page.goto('/it/dashboard/billing?dateFrom=2091-02-01&dateTo=2091-02-02');
    await expect(page.getByTestId('billing-empty')).toBeVisible();
    const trigger = page.getByRole('button', { name: 'Esporta' });
    const downloads: string[] = [];
    page.on('download', (download) => downloads.push(download.suggestedFilename()));

    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    expect(downloads).toEqual([]);

    for (const [id, filename] of [
      ['export-menu-pdf', /^airmanager-transactions-\d{4}-\d{2}-\d{2}\.pdf$/],
      ['export-menu-xls', /^airmanager-transactions-\d{4}-\d{2}-\d{2}\.xlsx$/],
    ] as const) {
      await trigger.click();
      const link = page.getByTestId(id);
      await expect(link).toBeVisible();
      // An ancestor can clip a visible link while the scrim still receives the click.
      const hittable = await link.evaluate((anchor) => {
        const box = anchor.getBoundingClientRect();
        return [0.1, 0.5, 0.9].every((fraction) =>
          anchor.contains(document.elementFromPoint(box.x + box.width * fraction, box.y + box.height / 2)),
        );
      });
      expect(hittable, id).toBe(true);
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      expect(download.suggestedFilename()).toMatch(filename);
      expect(await download.failure()).toBeNull();
    }
    expect(downloads).toHaveLength(2);
  });

  test('a pilot gets a 403 AD-8 envelope from GET /api/v1/cash-report (AD-5)', async ({ page }) => {
    await loginExpectingDashboard(page, PILOT_EMAIL);

    const response = await page.request.get('/api/v1/cash-report?from=2026-07-01&to=2026-07-31');
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

test('period downloads include newly committed rows while legacy page downloads detect changes', async ({ page }) => {
  await loginExpectingDashboard(page, ADMIN_EMAIL);
  const categoryId = await createCategory(page, uniqueCategoryName('Period export'));
  const marker = (day: number) => `TXN${String(day).padStart(2, '0')}`;
  for (let day = 1; day <= 21; day++) {
    await recordMovement(page, categoryId, day, `1997-01-${String(day).padStart(2, '0')}`, marker(day));
  }
  await page.goto(`/en/dashboard/billing?categoryId=%20${categoryId}%20&page=2`);
  const visibleRows = page.getByTestId('transaction-row');
  await expect(visibleRows).toHaveCount(1);
  await expect(visibleRows.first()).toContainText('TXN01');
  await page.getByTestId('export-menu-trigger').click();
  const ledger = await page.request.get(`/api/v1/billing-ledger?page=2&categoryId=${categoryId}`);
  expect(ledger.status()).toBe(200);
  const { fingerprint } = await ledger.json() as { fingerprint: string };
  const legacyParams = new URLSearchParams({ page: '2', categoryId, fingerprint, locale: 'en' });
  const fullUrls = new Map<'pdf' | 'xlsx', string>();
  async function markers(href: string, ext: 'pdf' | 'xlsx') {
    const response = await page.request.get(href);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-disposition']).toContain(`.${ext}"`);
    const bytes = await response.body();
    if (ext === 'pdf') {
      const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8' });
      return text.match(/TXN[0-9]{2}/g) ?? [];
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.worksheets[0]!;
    return Array.from({ length: sheet.rowCount - 1 }, (_, i) => sheet.getRow(i + 2).getCell(4).text.match(/TXN[0-9]{2}/)?.[0]);
  }

  const expected = Array.from({ length: 21 }, (_, i) => marker(21 - i));
  for (const [selector, ext] of [['export-menu-pdf', 'pdf'], ['export-menu-xls', 'xlsx']] as const) {
    const href = (await page.getByTestId(selector).getAttribute('href'))!;
    expect(Object.fromEntries(new URL(href, page.url()).searchParams)).toEqual({ categoryId, locale: 'en' });
    fullUrls.set(ext, href);
    expect(await markers(href, ext)).toEqual(expected);
    expect(await markers(`/api/v1/transactions/visible/${ext}?${legacyParams}`, ext)).toEqual(['TXN01']);
  }

  await recordMovement(page, categoryId, 22, '1997-01-22', 'TXN22');
  for (const [ext, url] of fullUrls) {
    expect(await markers(url, ext)).toEqual(['TXN22', ...expected]);
    const stale = await page.request.get(`/api/v1/transactions/visible/${ext}?${legacyParams}`);
    expect(stale.status()).toBe(409);
    expect(stale.headers()['content-disposition']).toBeUndefined();
    expect(await stale.text()).toBe('The displayed transactions have changed. Return to Billing, refresh the table and select Export again.');
  }
});
