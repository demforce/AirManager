import type { Prisma } from '@/generated/prisma/client';
import { CURRENCY_DEFAULTS, CURRENCY_LIMITS, type CurrencySettings } from '@/lib/currency';
import { parseDateOnlyUtc, toDateOnlyString } from '@/lib/date-only';
import type {
  AirfieldBrandingDto,
  CurrencySettingsInput,
  SchedulingSettingsDto,
  SchedulingSettingsInput,
  SmtpSecurityDto,
  SmtpSettingsDto,
  SmtpSettingsInput,
  TreasurySettingsDto,
  TreasurySettingsInput,
} from '@/lib/schemas/settings';
import { authorize, type Actor } from '@/server/auth/rbac';
import { decryptSecret, encryptSecret } from '@/server/crypto/secret-box';
import { prisma } from '@/server/db/prisma';

/**
 * The FIRST real plumbing around the `AppSetting` K/V table (existing since
 * story 1.1, never given a dedicated service until now — see the model's
 * doc-comment in `schema.prisma`). Deliberately minimal rather than a
 * generic settings CRUD: each caller gets its own narrow get/set pair —
 * e.g. (story 10.2, AC 1) the airfield PDF branding's
 * `airfield.name` (name-only since story 13.8, AC 4 — the `airfield.logo`
 * key some installs may still carry from before that story is never read or
 * written here anymore). A future story that needs another setting adds its
 * own pair here rather than widening these into something generic.
 *
 * Story 19.8 (AD-3): every setter's write lives in a `write*Core(tx, …)` —
 * no `authorize` inside — so the Impostazioni composite PATCH
 * (`settings.service.ts#saveSettings`) runs them all in ONE transaction
 * after checking `settings.manage` once. Each setter below is `authorize`
 * plus its core, so the single routes behave exactly as before.
 */

export const AIRFIELD_NAME_KEY = 'airfield.name';
const AIRFIELD_ICAO_KEY = 'airfield.icao';
const AIRFIELD_CONTACT_EMAIL_KEY = 'airfield.contactEmail';

/** Upserts each `[key, value]` on `client` — a transaction's `tx`, or `prisma` itself for a setter that writes one key (story 19.8, AD-3). */
async function upsertSettings(client: Prisma.TransactionClient, entries: Array<[string, string]>): Promise<void> {
  for (const [key, value] of entries) {
    await client.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}

/** Fresh-install default (story 10.2, AC 1) — no admin has configured branding yet. */
export const DEFAULT_AIRFIELD_NAME = 'AirManager';

/** `recordCashMovement`'s own `amountCents` bound (AD-2, `.max(2_147_483_647)` at the Zod boundary) — the `Int` ceiling every stored cents setting is capped at, kept as a local const rather than importing across the schema layer for one integer. */
const MAX_STORED_CENTS = 2_147_483_647;

/**
 * Parses a stored cents setting (`AppSetting.value`) — a bare non-negative
 * integer string (`String(cents)`, the exact shape the setters below write).
 * `null` for anything else: absent digits, a leading `-`/decimal point,
 * leading/trailing whitespace, or a value beyond the `Int` ceiling (AD-2) —
 * an operational corruption (e.g. a hand-edited row) no setter here ever
 * produces, so the getter treats it as "no amount configured" rather than
 * throwing.
 */
function parseStoredCents(value: string): number | null {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= MAX_STORED_CENTS ? parsed : null;
}

/**
 * Reads the admin-configured airfield branding (story 10.2, AC 1) — the
 * name shown in every exported PDF's header (name-only since story 13.8,
 * AC 4). Deliberately NO permission gate (unlike every other getter in this
 * module): the header must render for whichever role is exporting a report
 * (pilot, instructor, admin alike), and the branding itself is not
 * sensitive data. The route's own `apiRoute` (`auth: 'required'` default)
 * is the only guard — an authenticated session, nothing more. An absent
 * `AppSetting` row reads as the fresh-install default: name `'AirManager'`.
 */
export async function getAirfieldBranding(): Promise<AirfieldBrandingDto> {
  const row = await prisma.appSetting.findUnique({ where: { key: AIRFIELD_NAME_KEY }, select: { value: true } });
  return { name: row?.value || DEFAULT_AIRFIELD_NAME };
}

/**
 * Reads the airfield ICAO code shown next to the brand in the AirOps shell
 * (story 12.1, AC 4 — spec D3: "club name/ICAO accanto al brand vengono da
 * Settings"). No admin UI writes this key yet — the Impostazioni Club card
 * that does arrives in a later story — so a fresh install always reads
 * `''` and the shell simply omits the ICAO segment. No permission gate,
 * same reasoning as {@link getAirfieldBranding}: every authenticated role
 * sees the shell chrome.
 */
export async function getAirfieldIcao(): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key: AIRFIELD_ICAO_KEY }, select: { value: true } });
  return row?.value ?? '';
}

/**
 * Sets the airfield ICAO (story 12.11, AC 1/2 — the Impostazioni Club card
 * `getAirfieldIcao`'s doc-comment anticipated). Gated `settings.manage`, same
 * write-vs-read asymmetry as every other setter here.
 */
export async function setAirfieldIcao(actor: Actor, icao: string): Promise<string> {
  authorize(actor, 'settings.manage');

  await writeAirfieldIcaoCore(prisma, icao);

  return icao;
}

export async function writeAirfieldIcaoCore(tx: Prisma.TransactionClient, icao: string): Promise<void> {
  await upsertSettings(tx, [[AIRFIELD_ICAO_KEY, icao]]);
}

/**
 * Reads the airfield contact email (story 12.11, AC 1/2) — the address the
 * SMTP "Invia email di prova" control (AC 2) sends its test message to. No
 * permission gate, same reasoning as {@link getAirfieldIcao}. Absent key ->
 * `''` (fresh install: no contact email configured yet).
 */
export async function getAirfieldContactEmail(): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key: AIRFIELD_CONTACT_EMAIL_KEY }, select: { value: true } });
  return row?.value ?? '';
}

/** Sets the airfield contact email (AC 1/2). Gated `settings.manage`. */
export async function setAirfieldContactEmail(actor: Actor, email: string): Promise<string> {
  authorize(actor, 'settings.manage');

  await writeAirfieldContactEmailCore(prisma, email);

  return email;
}

export async function writeAirfieldContactEmailCore(tx: Prisma.TransactionClient, email: string): Promise<void> {
  await upsertSettings(tx, [[AIRFIELD_CONTACT_EMAIL_KEY, email]]);
}

// --- Scheduling window (story 12.11, AC 1/4; ratifica utente 3) ------------
// `sched.*` — the booking-window settings `bookings.service.ts`'s
// `BOOKING_OUTSIDE_WINDOW` check and the Pianificazione timeline axis read.
// Every field is `null` until an admin saves the Impostazioni "Pianificazione"
// card ONCE (all 5 together, same single-card-save shape as the write
// schema) — absent keys mean "no constraint" (backward-safe), never `0`.

const SCHED_OPEN_TIME_KEY = 'sched.openTime';
const SCHED_CLOSE_TIME_KEY = 'sched.closeTime';
const SCHED_MIN_SLOT_MINUTES_KEY = 'sched.minSlotMinutes';
const SCHED_TURNAROUND_MINUTES_KEY = 'sched.turnaroundMinutes';
const SCHED_MAX_ADVANCE_DAYS_KEY = 'sched.maxAdvanceDays';
const SCHED_KEYS = [
  SCHED_OPEN_TIME_KEY,
  SCHED_CLOSE_TIME_KEY,
  SCHED_MIN_SLOT_MINUTES_KEY,
  SCHED_TURNAROUND_MINUTES_KEY,
  SCHED_MAX_ADVANCE_DAYS_KEY,
] as const;

function parseStoredInt(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Reads the scheduling-window settings (AC 1/4). No permission gate: needed
 * by ANY actor creating a booking (including a plain pilot self-booking),
 * not just an admin — same reasoning as {@link getAirfieldIcao}. Read through
 * the top-level `prisma` client, so never from INSIDE a transaction (review
 * 19.10 F2: a second connection asked for while one is held) —
 * `bookings.service.ts#transitionBooking` reads it before its own.
 */
export async function getSchedulingSettings(): Promise<SchedulingSettingsDto> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: [...SCHED_KEYS] } }, select: { key: true, value: true } });
  return parseSchedulingSettings(new Map(rows.map((row) => [row.key, row.value])));
}

function parseSchedulingSettings(byKey: ReadonlyMap<string, string>): SchedulingSettingsDto {
  return {
    openTime: byKey.get(SCHED_OPEN_TIME_KEY) ?? null,
    closeTime: byKey.get(SCHED_CLOSE_TIME_KEY) ?? null,
    minSlotMinutes: parseStoredInt(byKey.get(SCHED_MIN_SLOT_MINUTES_KEY)),
    turnaroundMinutes: parseStoredInt(byKey.get(SCHED_TURNAROUND_MINUTES_KEY)),
    maxAdvanceDays: parseStoredInt(byKey.get(SCHED_MAX_ADVANCE_DAYS_KEY)),
  };
}

/** Sets the scheduling-window settings (AC 1/4) — all 5 fields together (the card's own form always submits the whole set). Gated `settings.manage`. */
export async function setSchedulingSettings(actor: Actor, input: SchedulingSettingsInput): Promise<SchedulingSettingsDto> {
  authorize(actor, 'settings.manage');

  await prisma.$transaction((tx) => writeSchedulingSettingsCore(tx, input));

  return { openTime: input.openTime, closeTime: input.closeTime, minSlotMinutes: input.minSlotMinutes, turnaroundMinutes: input.turnaroundMinutes, maxAdvanceDays: input.maxAdvanceDays };
}

export async function writeSchedulingSettingsCore(tx: Prisma.TransactionClient, input: SchedulingSettingsInput): Promise<void> {
  await upsertSettings(tx, [
    [SCHED_OPEN_TIME_KEY, input.openTime],
    [SCHED_CLOSE_TIME_KEY, input.closeTime],
    [SCHED_MIN_SLOT_MINUTES_KEY, String(input.minSlotMinutes)],
    [SCHED_TURNAROUND_MINUTES_KEY, String(input.turnaroundMinutes)],
    [SCHED_MAX_ADVANCE_DAYS_KEY, String(input.maxAdvanceDays)],
  ]);
}

// --- SMTP (story 12.11, AC 1/2) --------------------------------------------
// `smtp.*` — `smtp-mail-sender.ts` reads these settings-first with a
// FALLBACK to the existing `SMTP_HOST`/`SMTP_PORT`/`MAIL_FROM` env vars
// (Contesto: "NIENTE nuove env var"). `pass` is WRITE-ONLY (AC 1): stored
// like every other key, but NEVER read back through the actor-facing getter
// below — only {@link getSmtpSettingsForMailer} (internal, no `Actor`) sees it.
// CWE-312 fix: `pass` is encrypted at rest (`encryptSecret`, AES-256-GCM —
// see `secret-box.ts`) and decrypted ONLY inside `getSmtpSettingsForMailer`
// (`decryptSecret`, which passes a legacy cleartext row through unchanged).

const SMTP_HOST_KEY = 'smtp.host';
const SMTP_PORT_KEY = 'smtp.port';
const SMTP_SECURITY_KEY = 'smtp.security';
const SMTP_USER_KEY = 'smtp.user';
const SMTP_PASS_KEY = 'smtp.pass';
const SMTP_FROM_KEY = 'smtp.from';
const SMTP_KEYS = [SMTP_HOST_KEY, SMTP_PORT_KEY, SMTP_SECURITY_KEY, SMTP_USER_KEY, SMTP_PASS_KEY, SMTP_FROM_KEY] as const;

function isSmtpSecurity(value: string | undefined): value is SmtpSecurityDto {
  return value === 'NONE' || value === 'STARTTLS' || value === 'SSL_TLS';
}

/** Reads the SMTP settings for the Impostazioni form (AC 1/2). Gated `settings.manage` — admin-only, mirroring the write side (nobody but the admin editing this card needs to see it). `pass` is NEVER included — only whether one is configured. */
export async function getSmtpSettings(actor: Actor): Promise<SmtpSettingsDto> {
  authorize(actor, 'settings.manage');

  const rows = await prisma.appSetting.findMany({ where: { key: { in: [...SMTP_KEYS] } }, select: { key: true, value: true } });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const security = byKey.get(SMTP_SECURITY_KEY);

  return {
    host: byKey.get(SMTP_HOST_KEY) ?? null,
    port: parseStoredInt(byKey.get(SMTP_PORT_KEY)),
    security: isSmtpSecurity(security) ? security : null,
    user: byKey.get(SMTP_USER_KEY) ?? null,
    from: byKey.get(SMTP_FROM_KEY) ?? null,
    hasPassword: Boolean(byKey.get(SMTP_PASS_KEY)),
  };
}

/**
 * Sets the SMTP settings (AC 1/2). Gated `settings.manage`. `pass` is
 * OPTIONAL (AC 1: "mai restituita da GET — placeholder in UI") — omitted or
 * empty leaves the STORED password untouched (the form never round-trips a
 * real value to compare against), any non-empty string overwrites it.
 */
export async function setSmtpSettings(actor: Actor, input: SmtpSettingsInput): Promise<SmtpSettingsDto> {
  authorize(actor, 'settings.manage');

  await prisma.$transaction((tx) => writeSmtpSettingsCore(tx, input));

  return getSmtpSettings(actor);
}

/** The 5 plain keys, plus `smtp.pass` ENCRYPTED only when `input.pass` is non-empty (absent or `''` = the stored password stays). */
export async function writeSmtpSettingsCore(tx: Prisma.TransactionClient, input: SmtpSettingsInput): Promise<void> {
  const entries: Array<[string, string]> = [
    [SMTP_HOST_KEY, input.host],
    [SMTP_PORT_KEY, String(input.port)],
    [SMTP_SECURITY_KEY, input.security],
    [SMTP_USER_KEY, input.user],
    [SMTP_FROM_KEY, input.from],
  ];
  if (input.pass) {
    entries.push([SMTP_PASS_KEY, encryptSecret(input.pass)]);
  }

  // The revision trigger stores its "probe immediately" clock in a UTC timestamp without time zone.
  // Keep its distinct-value check and locks, and restore the caller's zone before other settings are saved.
  const [{ zone }] = await tx.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`;
  if (zone !== 'UTC') await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  await upsertSettings(tx, entries);
  if (zone !== 'UTC') await tx.$queryRaw`SELECT set_config('TimeZone', ${zone}, true)`;
}

/**
 * Internal SMTP read for the mailer ONLY (`smtp-mail-sender.ts`) — the one
 * place `pass` is ever read back. Deliberately no `Actor` parameter (same
 * "not every read needs a session" shape as a job service) and NEVER
 * exposed over HTTP — do not add a route that calls this.
 */
export async function getSmtpSettingsForMailer(): Promise<{
  host: string | null;
  port: number | null;
  security: SmtpSecurityDto | null;
  user: string | null;
  pass: string | null;
  from: string | null;
}> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: [...SMTP_KEYS] } }, select: { key: true, value: true } });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const security = byKey.get(SMTP_SECURITY_KEY);
  const storedPass = byKey.get(SMTP_PASS_KEY);

  return {
    host: byKey.get(SMTP_HOST_KEY) ?? null,
    port: parseStoredInt(byKey.get(SMTP_PORT_KEY)),
    security: isSmtpSecurity(security) ? security : null,
    user: byKey.get(SMTP_USER_KEY) ?? null,
    pass: storedPass !== undefined ? decryptSecret(storedPass) : null,
    from: byKey.get(SMTP_FROM_KEY) ?? null,
  };
}

// --- METAR station (story 12.11, AC 1/5) ------------------------------------

const METAR_STATION_KEY = 'metar.station';

/**
 * Reads the METAR station code (AC 1/5) — falls back to the airfield's own
 * ICAO (`getAirfieldIcao`) when no override is configured (AC 1: "default =
 * airfield.icao"). No permission gate: the sidebar weather card is rendered
 * for every authenticated role.
 */
export async function getMetarStation(): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key: METAR_STATION_KEY }, select: { value: true } });
  if (row?.value) {
    return row.value;
  }
  return getAirfieldIcao();
}

/** Sets the METAR station override (AC 1/5). Gated `settings.manage`. An empty string clears the override (back to the ICAO fallback). */
export async function setMetarStation(actor: Actor, station: string): Promise<string> {
  authorize(actor, 'settings.manage');

  await writeMetarStationCore(prisma, station);

  return getMetarStation();
}

export async function writeMetarStationCore(tx: Prisma.TransactionClient, station: string): Promise<void> {
  await upsertSettings(tx, [[METAR_STATION_KEY, station]]);
}

// --- Membership fee (story 12.11, AC 1, ratifica utente 1) -----------------

const MEMBERSHIP_ANNUAL_FEE_CENTS_KEY = 'membership.annualFeeCents';

/**
 * Reads the default annual membership-fee amount, in integer euro cents
 * (ratifica utente 1) — precompiles the "Quota associativa" action's amount
 * field (`chargeMembershipFee`'s caller). Gated `finance.manage` (ADMIN-only):
 * the SAME actors who can trigger the charge itself need to see the
 * default; `settings.manage` (ADMIN-only) is reserved for CHANGING it
 * (`setMembershipFeeCents` below). Absent key -> `0` (Contesto: a fresh
 * install charges nothing until an admin configures a fee); a stored value
 * that fails {@link parseStoredCents} also reads as `0`, logged via
 * `console.warn` rather than thrown — the charge flow must never be blocked
 * by a broken setting.
 */
export async function getMembershipFeeCents(actor: Actor): Promise<number> {
  authorize(actor, 'finance.manage');

  const row = await prisma.appSetting.findUnique({ where: { key: MEMBERSHIP_ANNUAL_FEE_CENTS_KEY }, select: { value: true } });
  if (!row) {
    return 0;
  }

  const parsed = parseStoredCents(row.value);
  if (parsed === null) {
    console.warn(`getMembershipFeeCents: stored value "${row.value}" is not a valid non-negative integer — defaulting to 0.`);
    return 0;
  }

  return parsed;
}

/** Sets the default annual membership-fee amount (AC 1). Gated `settings.manage`. */
export async function setMembershipFeeCents(actor: Actor, cents: number): Promise<number> {
  authorize(actor, 'settings.manage');

  await writeMembershipFeeCore(prisma, cents);

  return cents;
}

export async function writeMembershipFeeCore(tx: Prisma.TransactionClient, cents: number): Promise<void> {
  await upsertSettings(tx, [[MEMBERSHIP_ANNUAL_FEE_CENTS_KEY, String(cents)]]);
}

// --- Currency (story 19.7a, R-19-i, D-10) ----------------------------------
// `currency.*` — X (`minFlights`) flights on board in the last Y
// (`windowDays`) days make a pilot/student current (`currency.service.ts`).
// Absent keys mean the defaults (X=1, Y=90); story 19.8 owns the Impostazioni
// section, its route and its composite PATCH (which calls the core below
// inside its own transaction).

const CURRENCY_MIN_FLIGHTS_KEY = 'currency.minFlights';
const CURRENCY_WINDOW_DAYS_KEY = 'currency.windowDays';

/** A stored currency value: a bare integer string inside `limits`, else the default — logged, never thrown (a broken setting must not block a flight check). */
function parseCurrencySetting(key: string, value: string | undefined, limits: { min: number; max: number }, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (Number.isSafeInteger(parsed) && parsed >= limits.min && parsed <= limits.max) return parsed;
  console.warn(`getCurrencySettings: stored ${key} "${value}" is not an integer in [${limits.min}, ${limits.max}] — defaulting to ${fallback}.`);
  return fallback;
}

/**
 * Reads the currency settings. No permission gate: the currency of a pilot
 * is read by the Pilots page and, from stories 19.9/19.10, by the flight and
 * booking checks of ANY actor — same reasoning as {@link getSchedulingSettings}.
 * Each field falls back to its own default independently.
 */
export async function getCurrencySettings(): Promise<CurrencySettings> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [CURRENCY_MIN_FLIGHTS_KEY, CURRENCY_WINDOW_DAYS_KEY] } },
    select: { key: true, value: true },
  });
  return parseCurrencySettings(new Map(rows.map((row) => [row.key, row.value])));
}

function parseCurrencySettings(byKey: ReadonlyMap<string, string>): CurrencySettings {
  return {
    minFlights: parseCurrencySetting(CURRENCY_MIN_FLIGHTS_KEY, byKey.get(CURRENCY_MIN_FLIGHTS_KEY), CURRENCY_LIMITS.minFlights, CURRENCY_DEFAULTS.minFlights),
    windowDays: parseCurrencySetting(CURRENCY_WINDOW_DAYS_KEY, byKey.get(CURRENCY_WINDOW_DAYS_KEY), CURRENCY_LIMITS.windowDays, CURRENCY_DEFAULTS.windowDays),
  };
}

/** All settings consumed by the admin overview, including its expiry registry and weather card. */
export async function getAdminOverviewSettings() {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [AIRFIELD_NAME_KEY, AIRFIELD_ICAO_KEY, METAR_STATION_KEY, ...SCHED_KEYS, CURRENCY_MIN_FLIGHTS_KEY, CURRENCY_WINDOW_DAYS_KEY] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const icao = byKey.get(AIRFIELD_ICAO_KEY) ?? '';
  return {
    icao,
    branding: { name: byKey.get(AIRFIELD_NAME_KEY) || DEFAULT_AIRFIELD_NAME },
    metarStation: byKey.get(METAR_STATION_KEY) || icao,
    schedulingSettings: parseSchedulingSettings(byKey),
    currencySettings: parseCurrencySettings(byKey),
  };
}

/**
 * Writes both currency settings on the caller's transaction — NO
 * `authorize` inside (contract with story 19.8: its composite PATCH checks
 * `settings.manage` once and runs every block's core in ONE transaction).
 * Callers validate `input` with `currencySettingsSchema` first.
 */
export async function writeCurrencySettingsCore(tx: Prisma.TransactionClient, input: CurrencySettingsInput): Promise<void> {
  const entries: Array<[string, string]> = [
    [CURRENCY_MIN_FLIGHTS_KEY, String(input.minFlights)],
    [CURRENCY_WINDOW_DAYS_KEY, String(input.windowDays)],
  ];
  for (const [key, value] of entries) {
    await tx.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}

/** Sets the currency settings: `settings.manage`, then the core in its own transaction. */
export async function setCurrencySettings(actor: Actor, input: CurrencySettingsInput): Promise<CurrencySettings> {
  authorize(actor, 'settings.manage');

  await prisma.$transaction((tx) => writeCurrencySettingsCore(tx, input));

  return { minFlights: input.minFlights, windowDays: input.windowDays };
}

/**
 * Sets the airfield branding (AC 1; name-only since story 13.8, AC 4).
 * Gated `settings.manage` — admin-only, same write-vs-read asymmetry as
 * every other setter in this module.
 */
export async function setAirfieldBranding(actor: Actor, input: AirfieldBrandingDto): Promise<AirfieldBrandingDto> {
  authorize(actor, 'settings.manage');

  await writeAirfieldBrandingCore(prisma, input);

  return input;
}

export async function writeAirfieldBrandingCore(tx: Prisma.TransactionClient, input: AirfieldBrandingDto): Promise<void> {
  await upsertSettings(tx, [[AIRFIELD_NAME_KEY, input.name]]);
}

// --- Treasury opening balances (story Billing-1, AC 3) ----------------------
// `treasury.*` — the baseline `getBillingSummary` (`billing-summary.service.ts`)
// adds every `CASH`/`BANK_TRANSFER`+`POS` `CashMovement` from `openingDate`
// onward to, turning a mere sum-of-registered-movements into a real,
// bank-statement-comparable balance. No Impostazioni card in this story
// (Billing-2's job) — only the getter/setter pair and the PUT route.

const TREASURY_OPENING_CASH_CENTS_KEY = 'treasury.openingCashCents';
const TREASURY_OPENING_BANK_CENTS_KEY = 'treasury.openingBankCents';
const TREASURY_OPENING_DATE_KEY = 'treasury.openingDate';

/** `Int` ceiling (AD-2) — an opening balance is bounded like any other stored cents value. */
const MAX_TREASURY_OPENING_CENTS = 2_147_483_647;

/**
 * Review Billing-1 F8: `Number.parseInt` TRUNCATES a fractional string
 * ("12.5" -> 12) instead of rejecting it — `Number(value)` + `Number.isInteger`
 * catches that (12.5 is not an integer) while still accepting a clean
 * integer string, negative included.
 */
function parseStoredOpeningCents(value: string | undefined, label: string): number {
  if (value === undefined) return 0;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || Math.abs(parsed) > MAX_TREASURY_OPENING_CENTS) {
    console.warn(`getTreasurySettings: stored ${label} "${value}" is not a valid integer — defaulting to 0.`);
    return 0;
  }
  return parsed;
}

/**
 * Review Billing-1 F8: the shape check alone (`YYYY-MM-DD`) let an
 * impossible calendar date ("2026-13-45") through — `Date.UTC` silently
 * ROLLS OVER an out-of-range month/day into some other, unintended date
 * instead of rejecting it. A round-trip through {@link parseDateOnlyUtc}/
 * {@link toDateOnlyString} catches this: a rolled-over date never formats
 * back to the SAME string it was parsed from.
 */
function parseStoredOpeningDate(value: string | undefined): string | null {
  if (value === undefined) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || toDateOnlyString(parseDateOnlyUtc(value)) !== value) {
    console.warn(`getTreasurySettings: stored openingDate "${value}" is not a valid calendar date (YYYY-MM-DD) — defaulting to null.`);
    return null;
  }
  return value;
}

/**
 * Reads the treasury opening balances with NO `Actor` at all (Billing-1, AC
 * 3) — internal use only, for `billing-summary.service.ts#getBillingSummary`
 * (itself gated `finance.manage`, ADMIN-only) to read without ALSO needing
 * `settings.manage`. Same "unguarded internal reader alongside a
 * permission-gated actor-facing pair" precedent as
 * `getSmtpSettingsForMailer` vs `getSmtpSettings` above. Parsing is robust
 * (missing/invalid -> default 0 / `null`, logged, never thrown) — same
 * pattern as every other financial getter in this module.
 */
export async function getTreasuryOpeningInternal(): Promise<TreasurySettingsDto> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [TREASURY_OPENING_CASH_CENTS_KEY, TREASURY_OPENING_BANK_CENTS_KEY, TREASURY_OPENING_DATE_KEY] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));

  return {
    openingCashCents: parseStoredOpeningCents(byKey.get(TREASURY_OPENING_CASH_CENTS_KEY), 'openingCashCents'),
    openingBankCents: parseStoredOpeningCents(byKey.get(TREASURY_OPENING_BANK_CENTS_KEY), 'openingBankCents'),
    openingDate: parseStoredOpeningDate(byKey.get(TREASURY_OPENING_DATE_KEY)),
  };
}

/** Actor-facing getter (AC 3). Gated `settings.manage` — admin-only end to end (unlike `getMembershipFeeCents`'s broader `finance.manage` read: the treasury opening balances are pure admin configuration, never read by a day-to-day `finance.manage` flow directly — `getBillingSummary` uses {@link getTreasuryOpeningInternal} instead). */
export async function getTreasurySettings(actor: Actor): Promise<TreasurySettingsDto> {
  authorize(actor, 'settings.manage');
  return getTreasuryOpeningInternal();
}

/** Sets the treasury opening balances (AC 3) — all 3 fields together (Billing-2's future card always submits the whole set, same single-card-save shape as `setSchedulingSettings`). Gated `settings.manage`. */
export async function setTreasurySettings(actor: Actor, input: TreasurySettingsInput): Promise<TreasurySettingsDto> {
  authorize(actor, 'settings.manage');

  await prisma.$transaction((tx) => writeTreasurySettingsCore(tx, input));

  return { openingCashCents: input.openingCashCents, openingBankCents: input.openingBankCents, openingDate: input.openingDate };
}

export async function writeTreasurySettingsCore(tx: Prisma.TransactionClient, input: TreasurySettingsInput): Promise<void> {
  await upsertSettings(tx, [
    [TREASURY_OPENING_CASH_CENTS_KEY, String(input.openingCashCents)],
    [TREASURY_OPENING_BANK_CENTS_KEY, String(input.openingBankCents)],
    [TREASURY_OPENING_DATE_KEY, input.openingDate],
  ]);
}
