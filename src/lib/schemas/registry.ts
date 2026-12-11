import { OpenAPIRegistry, OpenApiGeneratorV31, type ResponseConfig } from '@asteasolutions/zod-to-openapi';
import { z } from './zod-with-openapi';
import {
  accountOverviewSchema,
  accountOverviewWithAlertSchema,
  accountStatementPdfQuerySchema,
  accountStatementResponseSchema,
  listAccountMovementsQuerySchema,
  negativeBalanceSummarySchema,
  negativeBalancesQuerySchema,
  negativeBalancesResponseSchema,
  recordAdjustmentSchema,
  recordTopUpSchema,
} from './accounts';
import {
  aircraftListItemSchema,
  aircraftListResponseSchema,
  aircraftRateItemSchema,
  aircraftRateListResponseSchema,
  aogBookingImpactSchema,
  archiveAircraftResponseSchema,
  createAircraftRateSchema,
  createAircraftSchema,
  listAircraftQuerySchema,
  outOfServiceImpactQuerySchema,
  setOutOfServiceResponseSchema,
  setOutOfServiceSchema,
  updateAircraftSchema,
} from './aircraft';
import { accessSecurityStatusSchema, loginPauseSchema } from './settings';
import { forgotPasswordSchema, setPasswordSchema } from './auth-tokens';
import { billingLedgerPageSchema, billingLedgerQuerySchema, billingLiveQuerySchema, billingLiveSnapshotSchema, filteredTransactionsQuerySchema, visibleTransactionsQuerySchema } from './billing-live';
import {
  bookingItemSchema,
  bookingListResponseSchema,
  calendarBookingsQuerySchema,
  calendarBookingsResponseSchema,
  bookingOptionQuerySchema,
  createBookingResponseSchema,
  createBookingSchema,
  listBookingsQuerySchema,
  transitionBookingSchema,
  updateBookingSchema,
} from './bookings';
import {
  cashCategoryItemSchema,
  cashCategoryListResponseSchema,
  cashMovementItemSchema,
  cashMovementListResponseSchema,
  cashReportPdfQuerySchema,
  cashReportQuerySchema,
  cashReportResponseSchema,
  createCashCategorySchema,
  listCashCategoriesQuerySchema,
  listCashMovementsQuerySchema,
  reclassifyCashMovementSchema,
  recordCashMovementSchema,
  renameCashCategorySchema,
  reverseCashMovementSchema,
} from './cash';
import { errorEnvelopeSchema, okResponseSchema } from './common';
import { expiryAlertsJobResultSchema } from './expiry-alerts';
import {
  expiryDashboardItemSchema,
  expiryDashboardListResponseSchema,
  expiryItemSchema,
  expiryListResponseSchema,
  listAllExpiriesQuerySchema,
  registerExpirySchema,
  updateExpirySchema,
} from './expiries';
import {
  createExpiryTypeSchema,
  expiryTypeItemSchema,
  expiryTypeListResponseSchema,
  listExpiryTypesQuerySchema,
  updateExpiryTypeSchema,
} from './expiry-types';
import {
  flightListResponseSchema,
  listFlightsQuerySchema,
  registerFlightResponseSchema,
  registerFlightSchema,
  updateFlightSchema,
} from './flights';
import {
  instructorCompensationDetailSchema,
  instructorCompensationQuerySchema,
  instructorCompensationSummaryResponseSchema,
  instructorPayoutItemSchema,
  recordInstructorPayoutSchema,
  setInstructorPayoutRateSchema,
} from './instructor-compensation';
import { meResponseSchema } from './me';
import {
  createInstructorRateSchema,
  createPersonSchema,
  instructorProfileRequestSchema,
  instructorProfileSchema,
  instructorRateItemSchema,
  instructorRateListResponseSchema,
  listPeopleQuerySchema,
  personDetailSchema,
  personListItemSchema,
  personListResponseSchema,
  pilotProfileRequestSchema,
  pilotProfileSchema,
  studentProfileRequestSchema,
  studentProfileSchema,
  updatePersonCompositeSchema,
} from './people';
import { chargeMembershipFeeResponseSchema, chargeMembershipFeeSchema } from './membership';
import { metarResponseSchema } from './metar';
import { requirementFailureSchema, requirementsNotMetDetailsSchema } from './requirements';
import {
  airfieldBrandingSchema,
  clubIdentitySchema,
  currencySettingsSchema,
  membershipFeeSettingSchema,
  metarStationDtoSchema,
  metarStationInputSchema,
  schedulingSettingsDtoSchema,
  schedulingSettingsSchema,
  settingsSnapshotSchema,
  smtpSettingsDtoSchema,
  smtpSettingsInputSchema,
  testEmailResultSchema,
  smtpHealthSchema,
  treasurySettingsSchema,
  updateSettingsSchema,
} from './settings';
import { statsQuerySchema, statsRankingQuerySchema, statsRankingResponseSchema, statsResponseSchema } from './stats';
import {
  listTransactionsQuerySchema,
  recordTransactionResponseSchema,
  recordTransactionSchema,
  transactionListResponseSchema,
} from './transactions';
import { createUserSchema, updateUserSchema, userListItemSchema } from './users';

/**
 * OpenAPI registry (story 1.5, AD-1/AD-8): the single place that turns the
 * Zod schemas already living in `src/lib/schemas/*` into a runtime-generated
 * OpenAPI document, served at `GET /api/v1/openapi.json`. Nothing here
 * changes request/response *validation* — that stays in the route handlers
 * (`src/lib/api/handler.ts`) via the very same schemas; this module only
 * describes them for the spec.
 *
 * IMPORTANT (review 1.5 F1): every schema registered as a *component* via
 * `registry.register(name, schema)` MUST be built from the extended `z`
 * exported by `zod-with-openapi.ts` — `register()` throws
 * "zodSchema.openapi is not a function" on a schema built from plain
 * `'zod'`. `extendZodWithOpenApi` patches `ZodType.prototype` at call time,
 * so it only affects schema instances created *afterwards*; the wrapper
 * module guarantees the extension runs before any schema construction.
 * Only inline schemas passed to `registerPath` (e.g. `idParams`, health)
 * tolerate plain `'zod'`. An ESLint `no-restricted-imports` rule on
 * `src/lib/schemas/**` enforces the wrapper import.
 */
export const registry = new OpenAPIRegistry();

/**
 * Auth.js v5 (AD-10) session cookie set at login. The future Flutter client
 * (FR-42) will present the same signed JWT as an `Authorization: Bearer`
 * header once mobile auth ships — deliberately out of scope for this story
 * (Dev Notes: "niente auth con bearer token mobile").
 */
const cookieAuth = registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'authjs.session-token',
  description:
    'Auth.js v5 session cookie. The mobile client will authenticate with the same underlying JWT via a bearer token once that ships (out of scope here).',
});

const security = [{ [cookieAuth.name]: [] }];

/**
 * Bearer token for `/api/v1/jobs/*` (story 6.3, AD-9) — the EXTERNAL cron's
 * credential, never a user session. Deliberately a SEPARATE scheme from
 * `cookieAuth` above (different transport, different comparison —
 * timing-safe against `JOBS_SECRET`, not Auth.js), the only route family
 * that uses it.
 */
const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  description: 'JOBS_SECRET bearer token (AD-9) — presented by the external cron invoking /api/v1/jobs/*, never a user session.',
});

const jobsSecurity = [{ [bearerAuth.name]: [] }];

/**
 * Reusable `Idempotency-Key` request header (story TD-2, AC 7) — registered
 * once and referenced (`headers: [idempotencyKeyHeader]`) on the 5
 * money-mutating POSTs `src/lib/api/handler.ts`'s `idempotency` option
 * covers. Optional (opt-in, AC 3): a request without it behaves exactly as
 * before.
 */
const idempotencyKeyHeader = registry.registerParameter(
  'IdempotencyKey',
  z
    .string()
    .min(1)
    .max(200)
    .optional()
    .openapi({
      param: { name: 'Idempotency-Key', in: 'header' },
      description:
        'Opt-in replay-safe key for this request (1-200 chars, e.g. a UUID). A retry with the IDENTICAL request replays the first response (`Idempotency-Replayed: true`) instead of re-executing the mutation; a concurrent request with the same key gets 409 `IDEMPOTENCY_IN_PROGRESS`. Reusing the key for a DIFFERENT request (different body/params) gets 422 `IDEMPOTENCY_KEY_MISMATCH` instead of replaying the wrong response (security audit 2026-07-22, finding M1).',
      example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    }),
);

/**
 * Story 12.7 (AC 3) — the FIRST route where `Idempotency-Key` is MANDATORY,
 * not opt-in: `POST /api/v1/instructor-payouts` rejects a request without
 * it (422 `IDEMPOTENCY_KEY_REQUIRED`, checked in the route itself, since
 * `src/lib/api/handler.ts`'s shared `idempotency` option stays opt-in for
 * every other caller, story TD-2 AC 3 unchanged) — a separate registered
 * parameter (required `.min(1).max(200)`, no `.optional()`) documents that
 * distinction accurately rather than reusing {@link idempotencyKeyHeader}.
 */
const requiredIdempotencyKeyHeader = registry.registerParameter(
  'RequiredIdempotencyKey',
  z
    .string()
    .min(1)
    .max(200)
    .openapi({
      param: { name: 'Idempotency-Key', in: 'header' },
      description:
        'MANDATORY replay-safe key (1-200 chars, e.g. a UUID) — unlike every other money-mutating POST, this endpoint 422s without it. A retry with the SAME key replays the first response instead of recording a second payout.',
      example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    }),
);

// Named component schemas — nicer `$ref`s in the generated document than
// inlining every shape at every path.
registry.register('Error', errorEnvelopeSchema);
registry.register('Ok', okResponseSchema);
registry.register('Me', meResponseSchema);
registry.register('Person', personListItemSchema);
registry.register('PersonList', personListResponseSchema);
registry.register('PersonDetail', personDetailSchema);
registry.register('CreatePersonRequest', createPersonSchema);
registry.register('UpdatePersonRequest', updatePersonCompositeSchema);
registry.register('PilotProfileRequest', pilotProfileRequestSchema);
registry.register('PilotProfile', pilotProfileSchema);
registry.register('StudentProfileRequest', studentProfileRequestSchema);
registry.register('StudentProfile', studentProfileSchema);
registry.register('InstructorProfileRequest', instructorProfileRequestSchema);
registry.register('InstructorProfile', instructorProfileSchema);
registry.register('InstructorRate', instructorRateItemSchema);
registry.register('InstructorRateList', instructorRateListResponseSchema);
registry.register('CreateInstructorRateRequest', createInstructorRateSchema);
registry.register('Aircraft', aircraftListItemSchema);
registry.register('AircraftList', aircraftListResponseSchema);
registry.register('CreateAircraftRequest', createAircraftSchema);
registry.register('UpdateAircraftRequest', updateAircraftSchema);
registry.register('SetOutOfServiceRequest', setOutOfServiceSchema);
registry.register('AogBookingImpact', aogBookingImpactSchema);
registry.register('SetOutOfServiceResponse', setOutOfServiceResponseSchema);
registry.register('ArchiveAircraftResponse', archiveAircraftResponseSchema);
registry.register('AircraftRate', aircraftRateItemSchema);
registry.register('AircraftRateList', aircraftRateListResponseSchema);
registry.register('CreateAircraftRateRequest', createAircraftRateSchema);
registry.register('AccountOverview', accountOverviewSchema);
registry.register('AccountOverviewWithAlert', accountOverviewWithAlertSchema);
registry.register('RecordTopUpRequest', recordTopUpSchema);
registry.register('AccountStatement', accountStatementResponseSchema);
registry.register('RecordAdjustmentRequest', recordAdjustmentSchema);
registry.register('NegativeBalancesList', negativeBalancesResponseSchema);
registry.register('NegativeBalanceSummary', negativeBalanceSummarySchema);
registry.register('CashCategory', cashCategoryItemSchema);
registry.register('CashCategoryList', cashCategoryListResponseSchema);
registry.register('CreateCashCategoryRequest', createCashCategorySchema);
registry.register('RenameCashCategoryRequest', renameCashCategorySchema);
registry.register('CashMovement', cashMovementItemSchema);
registry.register('CashMovementList', cashMovementListResponseSchema);
registry.register('RecordCashMovementRequest', recordCashMovementSchema);
registry.register('ReverseCashMovementRequest', reverseCashMovementSchema);
registry.register('ReclassifyCashMovement', reclassifyCashMovementSchema);
registry.register('CashReport', cashReportResponseSchema);
registry.register('BillingLiveSnapshot', billingLiveSnapshotSchema);
registry.register('BillingLedgerPage', billingLedgerPageSchema);
registry.register('RequirementFailure', requirementFailureSchema);
const requirementsNotMetDetailsRef = registry.register('RequirementsNotMetDetails', requirementsNotMetDetailsSchema);
registry.register('RegisterFlightRequest', registerFlightSchema);
registry.register('UpdateFlightRequest', updateFlightSchema);
registry.register('RegisterFlightResponse', registerFlightResponseSchema);
registry.register('FlightList', flightListResponseSchema);
registry.register('User', userListItemSchema);
registry.register('CreateUserRequest', createUserSchema);
registry.register('UpdateUserRequest', updateUserSchema);
registry.register('SetPasswordRequest', setPasswordSchema);
registry.register('ForgotPasswordRequest', forgotPasswordSchema);
registry.register('ExpiryType', expiryTypeItemSchema);
registry.register('ExpiryTypeList', expiryTypeListResponseSchema);
registry.register('CreateExpiryTypeRequest', createExpiryTypeSchema);
registry.register('UpdateExpiryTypeRequest', updateExpiryTypeSchema);
registry.register('Expiry', expiryItemSchema);
registry.register('ExpiryList', expiryListResponseSchema);
registry.register('RegisterExpiryRequest', registerExpirySchema);
registry.register('UpdateExpiryRequest', updateExpirySchema);
registry.register('ExpiryAlertsJobResult', expiryAlertsJobResultSchema);
registry.register('ExpiryDashboardItem', expiryDashboardItemSchema);
registry.register('ExpiryDashboardList', expiryDashboardListResponseSchema);
registry.register('Booking', bookingItemSchema);
registry.register('BookingList', bookingListResponseSchema);
registry.register('CreateBookingRequest', createBookingSchema);
registry.register('CreateBookingResponse', createBookingResponseSchema);
registry.register('UpdateBookingRequest', updateBookingSchema);
registry.register('TransitionBookingRequest', transitionBookingSchema);
registry.register('AirfieldBranding', airfieldBrandingSchema);
registry.register('UpdateSettingsRequest', updateSettingsSchema);
registry.register('SettingsSnapshot', settingsSnapshotSchema);
registry.register('Stats', statsResponseSchema);
registry.register('StatsRanking', statsRankingResponseSchema);
// Story 12.13 (F5, review 12.11 action item) — the 9 routes story 12.11
// shipped without ever registering: settings sub-resources, METAR, the
// manual expiry-alerts trigger, and the per-person membership-fee charge.
registry.register('ClubIdentity', clubIdentitySchema);
registry.register('SchedulingSettings', schedulingSettingsDtoSchema);
registry.register('SmtpSettings', smtpSettingsDtoSchema);
registry.register('TestEmailResult', testEmailResultSchema);
registry.register('MetarStation', metarStationDtoSchema);
registry.register('MembershipFeeSetting', membershipFeeSettingSchema);
registry.register('MetarData', metarResponseSchema);
registry.register('ChargeMembershipFeeRequest', chargeMembershipFeeSchema);
registry.register('ChargeMembershipFeeResponse', chargeMembershipFeeResponseSchema);
// Story Billing-1, AC 3 — the treasury opening balances (getter/setter +
// this PUT route only; the Impostazioni card is Billing-2's job).
registry.register('TreasurySettings', treasurySettingsSchema);

const idParams = z.object({ id: z.string().meta({ description: 'User id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });
const personIdParams = z.object({ id: z.string().meta({ description: 'Person id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });
const aircraftIdParams = z.object({ id: z.string().meta({ description: 'Aircraft id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });
const flightIdParams = z.object({ id: z.string().meta({ description: 'Flight id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });
const bookingIdParams = z.object({ id: z.string().meta({ description: 'Booking id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });

const ERROR_DESCRIPTIONS: Record<number, string> = {
  401: 'Not authenticated (AD-8 `UNAUTHENTICATED`).',
  403: 'Forbidden — the actor lacks the required permission (AD-5).',
  404: 'The requested resource does not exist.',
  409: 'The request conflicts with the current state of the resource.',
  422: 'Validation failed (Zod schema or domain-level).',
  429: 'The request limit has been reached.',
};

/**
 * Standard AD-8 error responses reused across every documented path — every
 * endpoint can also fail unexpectedly, so 500 is always included (closes
 * story 1.3 review F2: even unmapped errors now have a documented,
 * leak-free envelope).
 */
function errorResponses(...statuses: Array<401 | 403 | 404 | 409 | 422 | 429>): Record<number, ResponseConfig> {
  const responses: Record<number, ResponseConfig> = {
    500: { description: 'Unexpected server error (AD-8 `INTERNAL_ERROR`).', content: jsonContent(errorEnvelopeSchema) },
  };
  for (const status of statuses) {
    responses[status] = { description: ERROR_DESCRIPTIONS[status], content: jsonContent(errorEnvelopeSchema) };
  }
  return responses;
}

/**
 * Review 19.9 F4 — the 422 of the operations that answer
 * `REQUIREMENTS_NOT_MET` (story 19.9, consumed by 19.10's bookings): the
 * AD-8 envelope of any other 422, OR the one whose `details` is a
 * `RequirementsNotMetDetails` (`$ref`, never inlined), so a generated client
 * learns the type of the list from the schema, not from the prose.
 */
function requirementsErrorResponses(...statuses: Array<401 | 403 | 404 | 409>): Record<number, ResponseConfig> {
  const requirementsNotMetEnvelope = z.object({
    error: z.object({ code: z.literal('REQUIREMENTS_NOT_MET'), message: z.string(), details: requirementsNotMetDetailsRef }),
  });
  return {
    ...errorResponses(...statuses),
    422: {
      description: `${ERROR_DESCRIPTIONS[422]} \`REQUIREMENTS_NOT_MET\` carries a \`RequirementsNotMetDetails\` in \`details\`.`,
      content: jsonContent(z.union([requirementsNotMetEnvelope, errorEnvelopeSchema])),
    },
  };
}

function jsonContent(schema: z.ZodTypeAny) {
  return { 'application/json': { schema } };
}

/**
 * Story 10.1 (AC 1/6): the xlsx counterpart of `jsonContent` — documents
 * the binary `?format=xlsx` branch alongside the unchanged JSON one on the
 * SAME 200 response (`content: { ...jsonContent(schema), ...xlsxContent() }`),
 * one entry per of the 10 covered list endpoints.
 */
function xlsxContent() {
  return { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: z.string().openapi({ format: 'binary' }) } };
}

/** Story 10.2 (AC 2/6): the `application/pdf` counterpart of `xlsxContent` — a dedicated PDF export route's ONLY response content type (unlike the xlsx branch, there is no sibling JSON content on these paths). */
function pdfContent() {
  return { 'application/pdf': { schema: z.string().openapi({ format: 'binary' }) } };
}

// --- Paths ----------------------------------------------------------------

registry.registerPath({
  method: 'get',
  path: '/api/v1/health',
  summary: 'Liveness check',
  tags: ['System'],
  responses: {
    200: { description: 'The service is up.', content: jsonContent(z.object({ status: z.literal('ok') })) },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me',
  summary: "Current user's own data",
  tags: ['Me'],
  security,
  responses: {
    200: { description: 'The caller.', content: jsonContent(meResponseSchema) },
    ...errorResponses(401, 404),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people',
  summary: 'List persons (paginated, searchable)',
  description: 'Search (`q`) matches first name, last name or email, case-insensitively. Archived persons are excluded unless `includeArchived=true` (AC 2).',
  tags: ['People'],
  security,
  request: { query: listPeopleQuerySchema },
  responses: {
    200: { description: 'A page of persons, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1).', content: { ...jsonContent(z.union([personListResponseSchema, z.object({ items: z.array(personListItemSchema.pick({ id: true, firstName: true, lastName: true, profiles: true })), truncated: z.boolean() })])), ...xlsxContent() } },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people',
  summary: 'Create a person — optionally one-step (profiles + expiries + access)',
  description:
    'The base anagrafica create (`firstName`/`lastName`/...) is unchanged; three OPTIONAL blocks (story 13.1, AC 5) turn this into the one-step "Aggiungi pilota" flow, all inside ONE atomic transaction (any failure rolls back the whole person): `profiles` activates pilot/student/instructor (same per-type shape as `PUT /people/{id}/profiles/{type}`); `expiries` registers `{ expiryTypeId, expiresAt }` pairs against the just-activated profiles (`expiresAt` mandatory, R-13.1-c; unknown/inactive type or scope mismatch → 422); `access` creates a linked user + sends the invite email (requires `users.manage` on top of `people.manage` — 403 if missing, never silently dropped). Story 19.3 (R-19-e, Q-19.3-c): `profiles.student` together with `profiles.pilot` or `profiles.instructor` answers 422 `STUDENT_PROFILE_EXCLUSIVE` before anything is written.',
  tags: ['People'],
  security,
  request: { body: { content: jsonContent(createPersonSchema), required: true } },
  responses: {
    201: { description: 'The created person.', content: jsonContent(personListItemSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}',
  summary: 'Get a single person (with full profile data)',
  description:
    'Includes the pilot/student/instructor profiles in full (story 2.2, AC 1) — `null` when a profile was never activated. Readable with `people.read` (any person) or "own" access: `self.read` plus a matching `personId` (story 2.3, AC 2).',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The person, with its profiles.', content: jsonContent(personDetailSchema) },
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/people/{id}',
  summary: 'Update a person — optionally in one atomic save (profiles, expiries, instructor compensation and rate)',
  description:
    'Story 19.4 (A17): the anagrafica keys (`firstName`/`lastName`/`email`/`phone`/`address`, all optional) plus four OPTIONAL blocks, all saved in ONE transaction — a failure in any block saves nothing. The body is declarative on the FINAL state (D-2), so sending the same body twice gives the same state and 200 both times: `profiles.{pilot,student,instructor}` = `{ active: true, …fields }` activates or updates (same fields as `PUT /people/{id}/profiles/{type}`), `{ active: false }` deactivates (a no-op when already inactive or never activated); `expiries` = `{ set: [{ expiryTypeId, expiresAt }], remove: [expiryTypeId] }` by type — `set` creates the missing row or moves the date of the existing one (a new date resets its sent alerts, an equal date writes nothing), `remove` deletes the row of that type (absent = no-op), each type at most once across both arrays; `payoutRateCents` sets the instructor compensation (integer cents ≥ 0, `null` = none); `instructorRate` records the student-charged instructor rate (`validFrom` today or later in Europe/Rome, rewriting the row already on that date). Permissions per block present: `people.manage` always (profiles included), `expiries.manage` for `expiries`, `payouts.manage` for `payoutRateCents`, `settings.manage` for `instructorRate` — a block without its permission answers 403 for the whole request, before anything is read. Order inside the transaction: the `Person` row lock, profile deactivations then activations (the student profile excludes the pilot and instructor ones on the final state: 422 `STUDENT_PROFILE_EXCLUSIVE`), expiries (removals, then `set`: a new row needs an active type — 422 `EXPIRY_TYPE_NOT_FOUND`/`EXPIRY_TYPE_INACTIVE` —, a scope matching the FINAL profiles — 422 `SCOPE_MISMATCH` — and a person not archived — 409 `PERSON_ARCHIVED`; a concurrent create of the same row is 409 `EXPIRY_CONFLICT`; review 19.4 F2: `EXPIRY_TYPE_NOT_FOUND`, `EXPIRY_TYPE_INACTIVE`, `SCOPE_MISMATCH` and `EXPIRY_CONFLICT` name the row they refuse in `details.expiryTypeId`), compensation and rate (an instructor profile active on the final state, else 409 `INSTRUCTOR_PROFILE_INACTIVE`), the anagrafica last (409 `CONFLICT` = email already used). A `validFrom` in the past is 422 `RATE_VALID_FROM_IN_PAST`. Answers the person with its three profiles (`PersonDetail`, a superset of the `Person` this route returned before).',
  tags: ['People'],
  security,
  request: { params: personIdParams, body: { content: jsonContent(updatePersonCompositeSchema), required: true } },
  responses: {
    200: { description: 'The updated person, with its profiles.', content: jsonContent(personDetailSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/archive',
  summary: 'Archive a person',
  description: 'Soft-archive only (AC 2) — there is no physical delete endpoint for a Person.',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The archived person.', content: jsonContent(personListItemSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/unarchive',
  summary: 'Restore a previously archived person',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The restored person.', content: jsonContent(personListItemSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

/**
 * Profiles (story 2.2, AC 1/2, AD-11): implemented by a single dynamic
 * `[type]` route (`src/app/api/v1/people/[id]/profiles/[type]/route.ts`)
 * that validates `type` against `pilot`/`student`/`instructor` at runtime —
 * documented here as three literal paths, one per type, since each has a
 * distinct request/response body and that reads far better in the generated
 * spec than a single `oneOf`-discriminated path would.
 */
registry.registerPath({
  method: 'put',
  path: '/api/v1/people/{id}/profiles/pilot',
  summary: 'Activate or update the pilot profile',
  description:
    'Creates the profile if absent; if present (active or deactivated), updates it and clears `deactivatedAt` (AC 2). Story 19.3 (R-19-e, Q-19.3-c): the student profile excludes the pilot AND the instructor profile — activating the pilot profile while the student profile is active answers 422 `STUDENT_PROFILE_EXCLUSIVE` and writes nothing (deactivate the other profile first). Serialized per person by a `Person` row lock (`FOR NO KEY UPDATE`).',
  tags: ['People'],
  security,
  request: { params: personIdParams, body: { content: jsonContent(pilotProfileRequestSchema), required: true } },
  responses: {
    200: { description: 'The activated/updated pilot profile.', content: jsonContent(pilotProfileSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/profiles/pilot/deactivate',
  summary: 'Deactivate the pilot profile',
  description: 'Soft-deactivation only — the row is never deleted (future epics reference it). Conflict if never activated or already deactivated.',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The profile was deactivated.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/people/{id}/profiles/student',
  summary: 'Activate or update the student profile',
  description:
    'Creates the profile if absent; if present (active or deactivated), updates it and clears `deactivatedAt` (AC 2). Story 19.3 (R-19-e, Q-19.3-c): the student profile excludes the pilot AND the instructor profile — activating the student profile while the pilot or instructor profile is active answers 422 `STUDENT_PROFILE_EXCLUSIVE` and writes nothing (deactivate the other profile first). Serialized per person by a `Person` row lock (`FOR NO KEY UPDATE`).',
  tags: ['People'],
  security,
  request: { params: personIdParams, body: { content: jsonContent(studentProfileRequestSchema), required: true } },
  responses: {
    200: { description: 'The activated/updated student profile.', content: jsonContent(studentProfileSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/profiles/student/deactivate',
  summary: 'Deactivate the student profile',
  description: 'Soft-deactivation only — the row is never deleted (future epics reference it). Conflict if never activated or already deactivated.',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The profile was deactivated.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/people/{id}/profiles/instructor',
  summary: 'Activate or update the instructor profile',
  description:
    'Creates the profile if absent; if present (active or deactivated), updates it and clears `deactivatedAt` (AC 2). Story 19.3 (R-19-e, Q-19.3-c): the student profile excludes the pilot AND the instructor profile — activating the instructor profile while the student profile is active answers 422 `STUDENT_PROFILE_EXCLUSIVE` and writes nothing (deactivate the other profile first). Serialized per person by a `Person` row lock (`FOR NO KEY UPDATE`).',
  tags: ['People'],
  security,
  request: { params: personIdParams, body: { content: jsonContent(instructorProfileRequestSchema), required: true } },
  responses: {
    200: { description: 'The activated/updated instructor profile.', content: jsonContent(instructorProfileSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/profiles/instructor/deactivate',
  summary: 'Deactivate the instructor profile',
  description: 'Soft-deactivation only — the row is never deleted (future epics reference it). Conflict if never activated or already deactivated.',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: 'The profile was deactivated.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}/account',
  summary: "Get a person's prepaid account overview (balance + recent movements preview)",
  description:
    'Balance is always `SUM(AccountMovement.amountCents)` (AD-3) — there is no stored balance column. `account: null` means the person never activated a pilot/student profile (AC 1). `recentMovements` previews at most the 5 most recent entries — the full paginated statement is story 3.2. Readable with `people.read` (any person) or "own" access: `self.read` plus a matching `personId` (same rule as `GET /api/v1/people/{id}`, story 2.3).',
  tags: ['Accounts'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: "The person's account overview.", content: jsonContent(accountOverviewSchema) },
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/account/top-ups',
  summary: 'Record a prepaid-account top-up',
  description:
    'Append-only (AD-3, story 3.1, AC 2/3) — in one transaction, upserts the `Account`, creates an immutable `AccountMovement` (TOP_UP) and its automatic `CashMovement` twin under the seeded "Ricariche" category. There is no update/delete endpoint for either ledger. Requires `finance.manage` (ADMIN-only) — never "own". An `effectiveDate` after today on the Europe/Rome calendar is 422 `EFFECTIVE_DATE_IN_FUTURE` (`details.effectiveDate`), before anything is written — today is accepted, a past date too (story 16.6a). Accepts the opt-in `Idempotency-Key` header (story TD-2).',
  tags: ['Accounts'],
  security,
  request: { params: personIdParams, headers: [idempotencyKeyHeader], body: { content: jsonContent(recordTopUpSchema), required: true } },
  responses: {
    200: { description: 'The account overview, refreshed after the top-up.', content: jsonContent(accountOverviewSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}/account/movements',
  summary: "List a person's account statement for a period (paginated, by value date, with the running balance)",
  description:
    'The paginated ledger (story 3.2) behind `GET /api/v1/people/{id}/account`\'s 5-entry preview, scoped to a period since story 19.11. `from`/`to` are optional and inclusive on the value date (`effectiveDate`); absent means the COMPLETE history (opening balance 0). An inverted pair is a 422 `VALIDATION_ERROR` on `to`. Items are ordered by value date, most recent first (ties: most recently inserted first); each carries `balanceAfterCents`, the balance right after that movement, and — on a linked adjustment — `reversalOfEffectiveDate`, the value date of the movement it corrects. The response adds the period echo (`from`/`to`, `null` when absent), `openingBalanceCents` (every movement dated before `from`) and `closingBalanceCents` (opening + the period\'s movements); `total` counts the period\'s movements, and a page past the end still returns them. A person without an `Account` yet gets an empty statement (`total: 0`, both balances 0), NOT a 404 — only an unknown person is. `actorEmail` (who registered the movement) is included ONLY when the caller has `people.read` (AC 2\'s operational detail for an admin) — absent for a titolare reading their own statement. `?format=xlsx` exports the SAME period (above 10000 rows: 422 `EXPORT_TOO_LARGE`). Readable with `people.read` (any person) or "own" access: `self.read` plus a matching `personId` (same rule as `GET /api/v1/people/{id}/account`).',
  tags: ['Accounts'],
  security,
  request: { params: personIdParams, query: listAccountMovementsQuerySchema },
  responses: {
    200: {
      description: "A page of the person's account statement for the period, or (`?format=xlsx`) every row of the period as an Excel workbook (story 10.1), with a closing \"Saldo iniziale\" line when `from` is given.",
      content: { ...jsonContent(accountStatementResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}/account/pdf',
  summary: "PDF export of a person's account statement, optionally scoped to a period (story 10.2, AC 2; story 12.9, AC 5; story 19.11)",
  description:
    'Dedicated PDF route (spine :105), NOT `?format=pdf` on the movements endpoint above. `from`/`to` are optional bounds (story 12.9), with the same rules as the movements endpoint (an inverted pair is a 422): absent means the COMPLETE history. The rows are the screen\'s (value date, most recent first) with a Saldo column, plus a closing "Saldo iniziale" line when `from` is given; the totals are the PERIOD\'s opening balance (when `from` is given) and closing balance (story 19.11). Same own/`people.read` access rule as `GET /api/v1/people/{id}/account/movements`. Above `5000` rows: 422 `EXPORT_TOO_LARGE` (use the xlsx export instead).',
  tags: ['Accounts'],
  security,
  request: { params: personIdParams, query: accountStatementPdfQuerySchema },
  responses: {
    200: { description: 'The account statement as a PDF document.', content: pdfContent() },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/account/adjustments',
  summary: 'Record a motivated adjustment (rettifica) on a person\'s account',
  description:
    'Append-only (AD-3, story 3.3, AC 1) — creates a NEW, independent `AccountMovement` (`ADJUSTMENT`); the original movement is never touched. `originalMovementId`, when given, links this adjustment to the movement it corrects and must belong to the same account (404 otherwise, never revealing another account\'s movement) and must not already have a linked adjustment (409). A `FLIGHT_CHARGE` original answers 422 `ADJUSTMENT_ORIGINAL_NOT_ADJUSTABLE` (story 16.6b Q4, anticipated by review 19.6 F1): a flight\'s charge is corrected by editing or deleting the flight (`PUT`/`DELETE /api/v1/flights/{id}`); nothing is written. Triggers the negative-balance alert email (AC 2/3) when the balance band worsens. `balanceAlert` (story 14.4 review F7, ratifica R-14.4-d) is a WIDER in-app signal — true whenever the balance was already negative before this write or ends up negative after it, regardless of the email\'s own band transition. Requires `finance.manage` — never "own". Accepts the opt-in `Idempotency-Key` header (story TD-2).',
  tags: ['Accounts'],
  security,
  request: { params: personIdParams, headers: [idempotencyKeyHeader], body: { content: jsonContent(recordAdjustmentSchema), required: true } },
  responses: {
    200: { description: 'The account overview, refreshed after the adjustment.', content: jsonContent(accountOverviewWithAlertSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}/instructor-rates',
  summary: "List a person's historicized instructor-rate history (most recent validFrom first)",
  description:
    'Story 4.2, AC 1 — the twin of `GET /api/v1/aircraft/{id}/rates`, a plain array (no pagination, capped at 500); the history is kept for API clients (story 19.3). A person without an (active) instructor profile gets an empty array, NOT a 404 — only an unknown person is. Requires `people.read` (ADMIN-only — a wider read than the `settings.manage` write below, since instructor data lives under `people`).',
  tags: ['People'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: "The instructor's rate history.", content: jsonContent(instructorRateListResponseSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/instructor-rates',
  summary: 'Record a new historicized instructor rate (AD-4)',
  description:
    'Story 4.2, AC 1/2, rules rewritten by story 19.3 (R-19-f) — the twin of `POST /api/v1/aircraft/{id}/rates`. `validFrom` must be today or later on the Europe/Rome calendar (422 `RATE_VALID_FROM_IN_PAST` otherwise); a second write on the same `(instructorProfileId, validFrom)` REWRITES that row and answers 201 with it (never a 409, never a second row) — registered flights keep the price they froze. A person with no active instructor profile (never activated, or deactivated) answers 409. Requires `settings.manage` (admin-only pricing configuration, same as `POST /api/v1/aircraft/{id}/rates`).',
  tags: ['People'],
  security,
  request: { params: personIdParams, body: { content: jsonContent(createInstructorRateSchema), required: true } },
  responses: {
    201: { description: 'The created or rewritten rate.', content: jsonContent(instructorRateItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/accounts/negative-balances',
  summary: 'List accounts with a negative balance, most negative first',
  description:
    'Story 17.3: now returns the standard paginated envelope instead of the previous plain array. Optional case-insensitive name search treats wildcard characters literally. Sorted by balance then person ID; archived debtors remain included. Requires `finance.manage`.',
  tags: ['Accounts'],
  security,
  request: { query: negativeBalancesQuerySchema },
  responses: {
    200: { description: 'A page of accounts with a negative balance and the matching total.', content: jsonContent(negativeBalancesResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/accounts/negative-balances/summary',
  summary: 'Summarize all negative balances and preview the twenty lowest',
  description: 'Total number of debtors, positive exposure in cents, and the twenty most negative balances. Includes archived debtors. Requires `finance.manage`.',
  tags: ['Accounts'],
  security,
  responses: {
    200: { description: 'Totals and bounded preview.', content: jsonContent(negativeBalanceSummarySchema) },
    ...errorResponses(401, 403),
  },
});

// --- Cash register (story 3.4) ---------------------------------------------

const cashCategoryIdParams = z.object({ id: z.string().meta({ description: 'Cash category id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });
const cashMovementIdParams = z.object({ id: z.string().meta({ description: 'Cash movement id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-categories',
  summary: 'List cash-register categories',
  description:
    'Active categories only by default — pass `includeInactive=true` (the admin management page does) to also get deactivated ones (story 3.4, AC 1). Requires `finance.manage` (the same list feeds the "new movement" category picker).',
  tags: ['Cash'],
  security,
  request: { query: listCashCategoriesQuerySchema },
  responses: {
    200: { description: 'Every cash category, with its movement count.', content: jsonContent(cashCategoryListResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-categories',
  summary: 'Create a cash-register category',
  description: 'Name must be unique — conflict is a 409. Requires `settings.manage` (admin-only configuration, story 3.4, AC 1).',
  tags: ['Cash'],
  security,
  request: { body: { content: jsonContent(createCashCategorySchema), required: true } },
  responses: {
    201: { description: 'The created category.', content: jsonContent(cashCategoryItemSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/cash-categories/{id}',
  summary: 'Rename a cash-register category',
  description: 'Name must stay unique — conflict is a 409. Requires `settings.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashCategoryIdParams, body: { content: jsonContent(renameCashCategorySchema), required: true } },
  responses: {
    200: { description: 'The renamed category.', content: jsonContent(cashCategoryItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-categories/{id}/deactivate',
  summary: 'Deactivate a cash-register category',
  description:
    'Soft only (story 3.4, AC 1): the category disappears from new-movement pickers but historical movements stay intact. Conflict if already inactive. Requires `settings.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashCategoryIdParams },
  responses: {
    200: { description: 'The category was deactivated.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-categories/{id}/reactivate',
  summary: 'Reactivate a previously deactivated cash-register category',
  description: 'Conflict if already active. Requires `settings.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashCategoryIdParams },
  responses: {
    200: { description: 'The category was reactivated.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/cash-categories/{id}',
  summary: 'Delete a cash-register category (only if never used)',
  description:
    'A category with recorded movements cannot be deleted — 409 suggesting deactivation instead (story 3.4, AC 1; the `CashMovement.categoryId` FK RESTRICT backstops the race). Requires `settings.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashCategoryIdParams },
  responses: {
    200: { description: 'The category was deleted.', content: jsonContent(okResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-movements',
  summary: 'List the cash register (paginated, filterable by period/category/sign)',
  description:
    'Ordered by `effectiveDate` (data valuta) descending — deliberately different from the account statement (story 3.2, ordered by registration time): the cash register is consulted per accounting period. `from`/`to` filter inclusively on `effectiveDate`; `sign` is `in` (`amountCents > 0`) or `out` (`< 0`). Requires `finance.manage` (story 3.4, AC 2).',
  tags: ['Cash'],
  security,
  request: { query: listCashMovementsQuerySchema },
  responses: {
    200: {
      description: 'A page of cash movements, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1).',
      content: { ...jsonContent(cashMovementListResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-movements',
  summary: 'Record a manual cash movement (entrata or uscita)',
  description:
    'Append-only (AD-3, story 3.4, AC 2): there is no update/delete endpoint — corrections go through `POST /api/v1/cash-movements/{id}/reverse` (NOT idempotency-key-protected, already covered by `reversalOfId`). The category must exist and be active (409 if deactivated). `amountCents` is SIGNED: positive = entrata, negative = uscita. An `effectiveDate` after today on the Europe/Rome calendar is 422 `EFFECTIVE_DATE_IN_FUTURE` (`details.effectiveDate`), before anything is written — today is accepted, a past date too (story 16.6a). Requires `finance.manage`. Accepts the opt-in `Idempotency-Key` header (story TD-2).',
  tags: ['Cash'],
  security,
  request: { headers: [idempotencyKeyHeader], body: { content: jsonContent(recordCashMovementSchema), required: true } },
  responses: {
    201: { description: 'The recorded movement.', content: jsonContent(cashMovementItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-report',
  summary: 'Period financial report over the cash ledger (totals by category, in/out/net)',
  description:
    'A read-only aggregation over the cash register (story 3.5, AC 1/2) — NO new model or write path. `from`/`to` are both mandatory (`YYYY-MM-DD`), inclusive on `effectiveDate`, and rejected with a 422 if inverted. `netCents = totalInCents + totalOutCents` (`outCents` is already negative, AD-2). Categories with no movements in the period are excluded; the remaining ones are ordered by name. Requires `finance.manage`.',
  tags: ['Cash'],
  security,
  request: { query: cashReportQuerySchema },
  responses: {
    200: { description: 'The financial report for the requested period.', content: jsonContent(cashReportResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/cash-report/pdf',
  summary: 'PDF export of the period financial report (story 10.2, AC 2)',
  description:
    'Dedicated PDF route (spine :105), same mandatory `from`/`to` as `GET /api/v1/cash-report` above, plus `locale`. The categories table mirrors the JSON `categories` array; the totals line carries `totalInCents`/`totalOutCents`/`netCents`. Requires `finance.manage`.',
  tags: ['Cash'],
  security,
  request: { query: cashReportPdfQuerySchema },
  responses: {
    200: { description: 'The financial report as a PDF document.', content: pdfContent() },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cash-movements/{id}/reverse',
  summary: 'Reverse (storna) a manual cash movement',
  description:
    'AD-3 storno (story 3.4, AC 2): creates a NEW movement with the OPPOSITE amount, the SAME category (even if meanwhile deactivated), linked via `reversalOfId` (unique — at most one storno per movement, 409 on a second attempt). A storno itself, automatic account twins, and instructor-payout cash twins cannot be reversed alone — 409. Account twins are corrected via the account rettifica (story 3.3). Requires `finance.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashMovementIdParams, body: { content: jsonContent(reverseCashMovementSchema), required: true } },
  responses: {
    200: { description: 'The reversal movement.', content: jsonContent(cashMovementItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/cash-movements/{id}',
  summary: 'Reclassify an unattributed cash movement (assign its payment method)',
  description:
    'Story Billing-2, AC 3 — the secchiello: assigns `paymentMethod` to a historical movement recorded/backfilled without one. Only `paymentMethod` changes; the movement must currently have NONE (409 otherwise — reclassification is not a general edit, and every automatic twin/storno already carries a method by construction). Requires `finance.manage`.',
  tags: ['Cash'],
  security,
  request: { params: cashMovementIdParams, body: { content: jsonContent(reclassifyCashMovementSchema), required: true } },
  responses: {
    200: { description: 'The reclassified movement.', content: jsonContent(cashMovementItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

// --- Unified billing ledger (epic 12, story 12.9) ---------------------------

registry.registerPath({
  method: 'get',
  path: '/api/v1/billing-view',
  summary: 'Read the Billing page ledger and KPI snapshot after a mutation',
  description:
    'Story 18.3b: authorized canonical view of the filtered, paginated ledger and its unfiltered KPIs. Uses the same filters and read services as GET /api/v1/transactions and the Billing page. Only active instructor preview fields and the bounded negative-balance preview are returned. Requires finance.manage.',
  tags: ['Billing'],
  security,
  request: { query: billingLiveQuerySchema },
  responses: {
    200: { description: 'The reconciled Billing view.', content: jsonContent(billingLiveSnapshotSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/billing-ledger',
  summary: 'Read the filtered transaction page shown in Billing',
  description: 'Requires finance.manage. The page size is fixed at 20. Returns the effective page and an ordered fingerprint for exporting the displayed rows.',
  tags: ['Billing'],
  security,
  request: { query: billingLedgerQuerySchema },
  responses: {
    200: { description: 'The visible ledger page.', content: jsonContent(billingLedgerPageSchema) },
    ...errorResponses(401, 403, 422),
  },
});

for (const format of ['pdf', 'xlsx'] as const) {
  registry.registerPath({
    method: 'get',
    path: `/api/v1/transactions/export/${format}`,
    summary: `Export every filtered Billing transaction as ${format.toUpperCase()}`,
    description: `Requires finance.manage. Uses ledger order across both sources and inclusive value dates. Above ${format === 'pdf' ? '5,000' : '10,000'} rows, returns 422 EXPORT_TOO_LARGE.`,
    tags: ['Billing'],
    security,
    request: { query: filteredTransactionsQuerySchema },
    responses: {
      200: { description: 'All transactions for the applied filters.', content: format === 'pdf' ? pdfContent() : xlsxContent() },
      ...errorResponses(401, 403, 422),
    },
  });
  registry.registerPath({
    method: 'get',
    path: `/api/v1/transactions/visible/${format}`,
    summary: `Download the displayed Billing page as ${format.toUpperCase()}`,
    description: 'Reads the same ordered ledger page under finance.manage. If the rows differ from the supplied fingerprint, refresh the Billing page before downloading.',
    tags: ['Billing'],
    security,
    request: { query: visibleTransactionsQuerySchema },
    responses: {
      200: { description: 'The visible transaction page.', content: format === 'pdf' ? pdfContent() : xlsxContent() },
      409: { description: 'The visible page changed.', content: { 'text/plain': { schema: { type: 'string' } } } },
      ...errorResponses(401, 403, 422),
    },
  });
}

registry.registerPath({
  method: 'get',
  path: '/api/v1/transactions',
  summary: 'List the unified billing ledger — AccountMovement ∪ CashMovement (paginated, filterable)',
  description:
    'Read-only union of the account and cash ledgers, normalized to a club-centric sign (a charge/ricavo is positive, a payment received is negative — the OPPOSITE of the raw `AccountMovement.amountCents` column) and deduplicated so an automatic twin (e.g. a cash top-up) never appears as two rows. Ordered `effectiveDate desc, createdAt desc, id desc` across BOTH sources, paginated correctly on the union (never per-source). `movementType` and `categoryId` are mutually exclusive (422 if both given). Requires `finance.manage`.',
  tags: ['Billing'],
  security,
  request: { query: listTransactionsQuerySchema },
  responses: {
    200: {
      description: 'A page of ledger rows, or (`?format=xlsx`) every filtered row within the export limit.',
      content: { ...jsonContent(transactionListResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/transactions',
  summary: 'Record a new transaction — top-up, account adjustment, or cash movement (AirOps "Nuova transazione")',
  description:
    'A discriminated union over 3 branches (`kind`), each a pure dispatch onto a PRE-EXISTING writer, unchanged and still independently reachable on their own routes: `TOP_UP` -> `POST /api/v1/people/{id}/account/top-ups`\' `recordTopUp`; `ADJUSTMENT` -> `POST /api/v1/people/{id}/account/adjustments`\' `recordAdjustment` (the wire `amountCents` is the positive "importo addebito", negated server-side into that model\'s DB sign convention for a charge); `CASH` -> `POST /api/v1/cash-movements`\' `recordCashMovement`. `finance.manage` is enforced by each delegate, and so is the value-date rule: `TOP_UP` and `CASH` answer their delegate\'s 422 `EFFECTIVE_DATE_IN_FUTURE` for an `effectiveDate` after today (Europe/Rome, story 16.6a). `Idempotency-Key` is MANDATORY here (unlike the 5 opt-in TD-2 routes it delegates to) — same pattern as `POST /api/v1/instructor-payouts` (story 12.7).',
  tags: ['Billing'],
  security,
  request: { headers: [idempotencyKeyHeader], body: { content: jsonContent(recordTransactionSchema), required: true } },
  responses: {
    201: { description: 'The delegated writer\'s fresh result — an account overview (TOP_UP/ADJUSTMENT) or the created cash movement (CASH).', content: jsonContent(recordTransactionResponseSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

// --- Flights (epic 5, story 5.1, FR-9/FR-14/FR-15) --------------------------

registry.registerPath({
  method: 'get',
  path: '/api/v1/flights',
  summary: 'List flights (paginated, most recent first, own-access or all with filters)',
  description:
    'Story 5.1/5.4, AC 1/2/3/4; story 9.3, AC 4 — `flights.manage` (ADMIN-only) sees every flight with all filters (`dateFrom`/`dateTo`/`aircraftId`/`personId`/`instructorPersonId`/`flightType`, AND-combined); otherwise `self.read` and the scope is forced to the flights where the actor is the person OR the instructor aboard. Story 19.6: no `status` filter anymore (a deleted flight no longer exists) — a stale `?status=` is ignored, never a 422. A non-admin `personId`/`instructorPersonId` filter for anyone but themselves answers 403 (this is how the logbook\'s own-instructor drill-down reaches the registry as a non-admin instructor). `breakdown.totalAmountCents` is always computed (aircraft + optional instructor cost), never a persisted column; `actorEmail` is present only for an admin.',
  tags: ['Flights'],
  security,
  request: { query: listFlightsQuerySchema },
  responses: {
    200: {
      description: 'A page of registered flights, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1).',
      content: { ...jsonContent(flightListResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/flights/pdf',
  summary: 'PDF export of the flight log (story 10.2, AC 2)',
  description:
    'Dedicated PDF route (spine :105), same query schema and own/admin scoping as `GET /api/v1/flights` above (`page`/`pageSize`/`format` are accepted but ignored — this always re-pages internally up to the PDF cap). Totals line: sum of `minutes` (`H:MM`) and sum of `breakdown.totalAmountCents`, computed here, never in `flights.service.ts`. Above `5000` filtered rows: 422 `EXPORT_TOO_LARGE`.',
  tags: ['Flights'],
  security,
  request: { query: listFlightsQuerySchema },
  responses: {
    200: { description: 'The flight log as a PDF document.', content: pdfContent() },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/flights',
  summary: 'Register a flight and its automatic charge (FR-9/FR-14/FR-15)',
  description:
    'Story 5.1, AC 1/2/3 — in one transaction: creates the `Flight` (AD-4 rate snapshot at `flightDate`; story 19.3: the aircraft price is the column of the person\'s profile — student-only → `studentPriceCents`, otherwise `pilotPriceCents`, also on a SCHOOL flight — frozen with `breakdown.aircraftPriceCategory`) and the `FLIGHT_CHARGE` `AccountMovement` (amount NEGATIVE — aircraft cost + optional instructor cost; it may push the balance below zero only through the deroga below). `minutes` and `flightDate` are derived from `takeoffAt`/`landingAt` (story 11.1). `isSolo` (story 9.4) is only meaningful on a `SCHOOL` flight (dual/false vs solo/true — a solo still carries and bills the instructor, the student is PIC) and defaults to `false`. `noCharge` (story 19.6, R-19-d — "senza addebito") defaults to `false`: when `true` the rates are still required and frozen on the flight (422 `NO_AIRCRAFT_RATE`/`NO_INSTRUCTOR_RATE` exactly as without it), while both amounts, the total and the `FLIGHT_CHARGE` are 0, and the charge description starts with "Volo senza addebito"; the instructor\'s compensation still accrues. Domain-state failures (archived aircraft/person, missing pilot/student profile, future date, invalid takeoff/landing pair, a SCHOOL flight without an instructor, `isSolo` on a non-SCHOOL flight, an instructor without an active profile, no rate in effect) all answer 422 with a SPECIFIC stable code (AC 3) rather than the generic `VALIDATION_ERROR`. Story 19.9 (CR §4.4, R-19-g/h/i/j/k) — after every check above and the rates, the requirements are evaluated ALL together, on the flight day: the aircraft out of service (always first); the blocking documents of the pilot/student and of the instructor on board (an ACTIVE `blocksBooking` rating expired before the flight day, or applicable by scope and never registered; one valid medical visit of any class — not checked for the instructor of a SCHOOL solo, who is not on board); the membership fee of the same people (missing or expired); the currency of a SOLO flight (no instructor, or SCHOOL with `isSolo`: at least X flights on board in the last Y days, AppSettings); the balance against the flight cost (balance < cost; skipped on a `noCharge` flight — and judged again on the balance read under the account lock inside the transaction, so of two concurrent flights the balance covers only one, the second answers the same 422 with the `BALANCE` item alone). Any failure answers ONE 422 `REQUIREMENTS_NOT_MET` whose `details` is a `RequirementsNotMetDetails` (`failures[]`, one `RequirementFailure` each, in a deterministic order). An admin (permission `requirements.force`) resends the SAME body with `force: true` — no motivo — and the flight is registered with the silent `forcedAt` stamp (only when something was actually derogated; a `force: true` with nothing to derogate stamps nothing). `force: true` without `requirements.force` answers 403 before any query. Story 16.2 (F3): a flight on the SAME aircraft whose `[takeoffAt, landingAt)` interval OVERLAPS the requested one answers **409 `FLIGHT_OVERLAP`**, with `details.flightId`/`details.takeoffAt`/`details.landingAt` (ISO 8601 UTC) naming the earliest conflicting flight. The interval is SEMI-OPEN, exactly like a `Booking`\'s: two flights that merely touch (`landingAt` of one equal to `takeoffAt` of the other) do NOT overlap. Every existing flight occupies its interval — a deleted one frees it. The check runs INSIDE the transaction, under an `Aircraft` `FOR UPDATE` lock, so two concurrent identical requests answer exactly one 201 and one 409. It is NOT derogable by `force` (unlike `REQUIREMENTS_NOT_MET`): the way out is to delete or edit the flight the 409 names (`DELETE`/`PUT /api/v1/flights/{id}`). This is the server-side second line of defence behind the opt-in `Idempotency-Key`: the same request sent twice WITHOUT the header gets 201 then 409 (one flight, one charge), while WITH the header the second call replays the first response (`Idempotency-Replayed: true`, contract unchanged). Story 16.2 (F14) also tightens two declared bounds: `takeoffs`/`landings` are `[1, 500]` (a `0` is a 422 at the Zod boundary — the schema has always documented "at least one of each"), and a flight shorter than ONE minute answers 422 `FLIGHT_TIMES_INVALID` instead of being rounded up to a 1-minute flight (the 1440-minute ceiling answers with that same code, as before). The response\'s `balanceAlert` flags a negative balance before or after the charge (story 3.3/14.4), unchanged by the requirements. Requires `flights.manage` (FR-14: only an admin registers a flight). Accepts the opt-in `Idempotency-Key` header (story TD-2): a replay after the flight was deleted answers the ORIGINAL 201 (`Idempotency-Replayed: true`) and never re-creates it (story 19.6). `PUT`/`DELETE /api/v1/flights/{id}` take no such header — both are idempotent by HTTP semantics.',
  tags: ['Flights'],
  security,
  request: { headers: [idempotencyKeyHeader], body: { content: jsonContent(registerFlightSchema), required: true } },
  responses: {
    201: { description: 'The registered flight, plus the refreshed account overview.', content: jsonContent(registerFlightResponseSchema) },
    ...requirementsErrorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/flights/{id}',
  summary: 'Edit a flight in place, together with its charge (FR-16, R-19-c)',
  description:
    'Story 19.6 (R-19-c) — FULL replacement with the `POST /api/v1/flights` body: in one transaction the SAME flight (same `id`) and its SAME `FLIGHT_CHARGE` movement are rewritten (amount = -(new total), account of the new person, regenerated description, value date = the new `flightDate`) — nothing is created, nothing is reversed. The new data goes through every 404/422 of the registration — `REQUIREMENTS_NOT_MET` and its `force` deroga (`requirements.force`, 403 otherwise) included — with the exemptions keyed on the flight\'s own recorded data: its type (R-14.3-a), its person/instructor/date for the documents and the membership fee (R-14.4-b), its aircraft for the out-of-service requirement (AOG-1a), its person/date when it already was a solo for the currency (which never counts the edited flight itself) and, with the person unchanged, its `aircraftPriceCategory` (Q-19.3-b, at the rate in effect on the new `flightDate`). The balance is ALWAYS re-checked (story 19.9, Q-19.9-b), crediting back the flight\'s current charge when the person is unchanged — and judged again under the account lock, as on the registration. The silent `forcedAt` stamp is rewritten only when this edit derogates; otherwise the stamp already on the flight stays. An omitted `noCharge` turns the flag OFF (full replacement). 409 `FLIGHT_OVERLAP` when the new interval overlaps ANOTHER flight on the new aircraft (this flight is excluded; same `details` as the registration; nothing is written); 409 `FLIGHT_MODIFIED_CONCURRENTLY` when the supplied `expectedUpdatedAt` no longer matches, or another edit of the same flight was saved between this request\'s read of the flight and its write (nothing is written: reload the flight and retry); 409 `CONFLICT` when a manual adjustment recorded before review 19.6 F1 points at the flight\'s charge (the books were settled by hand — a new one is refused with 422, see `POST /api/v1/people/{id}/account/adjustments`); 404 when the flight does not exist (or was deleted concurrently). The negative-balance alert follows the registration\'s rule on the new person\'s balance before and after the edit. No `Idempotency-Key`: a repeated versioned `PUT` preserves the first write and returns the concurrency conflict. Requires `flights.manage`.',
  tags: ['Flights'],
  security,
  request: { params: flightIdParams, body: { content: jsonContent(updateFlightSchema), required: true } },
  responses: {
    200: { description: 'The edited flight (same id), plus the refreshed account overview of its person.', content: jsonContent(registerFlightResponseSchema) },
    ...requirementsErrorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/flights/{id}',
  summary: 'Delete a flight together with its charge (FR-16, R-19-c)',
  description:
    'Story 19.6 (R-19-c) — in one transaction the flight\'s `FLIGHT_CHARGE` movement and the flight itself are deleted: the flight disappears from the registry and from the person\'s account statement, and the balance is recomputed. Always allowed (archived person or aircraft, grounded aircraft, any date, a no-charge flight). A second `DELETE` of the same flight answers 404; 409 `CONFLICT` when a manual adjustment recorded before review 19.6 F1 points at the flight\'s charge (nothing is deleted). A training note linked to the flight keeps its row, unlinked. Requires `flights.manage`.',
  tags: ['Flights'],
  security,
  request: { params: flightIdParams },
  responses: {
    204: { description: 'The flight and its charge were deleted.' },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/aircraft',
  summary: 'List aircraft (paginated, searchable)',
  description:
    'Search (`q`) matches registration or model, case-insensitively. Archived aircraft are excluded unless `includeArchived=true` (AC 2). Requires `aircraft.manage` — there is no `aircraft.read` permission (Dev Notes: pilots see the fleet via the future bookings epic).',
  tags: ['Aircraft'],
  security,
  request: { query: listAircraftQuerySchema },
  responses: {
    200: {
      description: 'A page of aircraft, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1).',
      content: { ...jsonContent(z.union([aircraftListResponseSchema, z.object({ items: z.array(aircraftListItemSchema.pick({ id: true, registration: true, model: true, status: true, statusReason: true, archivedAt: true })), truncated: z.boolean() })])), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft',
  summary: 'Create an aircraft',
  description:
    'Registration (marche) must be unique — conflict is a 409. The optional `rate` block (story 14.8; two prices since story 19.3) creates the first hourly rate in the SAME transaction and additionally requires the `settings.manage` permission (admin-only): a caller with only `aircraft.manage` gets 403 when `rate` is present, 201 without it. Its `validFrom` must be today or later (Europe/Rome) — 422 `RATE_VALID_FROM_IN_PAST`, before anything is written.',
  tags: ['Aircraft'],
  security,
  request: { body: { content: jsonContent(createAircraftSchema), required: true } },
  responses: {
    201: { description: 'The created aircraft.', content: jsonContent(aircraftListItemSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/aircraft/{id}',
  summary: 'Get a single aircraft',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams },
  responses: {
    200: { description: 'The aircraft.', content: jsonContent(aircraftListItemSchema) },
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/aircraft/{id}',
  summary: 'Update an aircraft (registration, type, model; optional rate)',
  description:
    'Partial update of registration, type, model; the optional `rate` block (story 19.3, the editor\'s single Save) is saved in the SAME transaction — a rejected rate rolls the identity change back too. With `rate`: requires `settings.manage` on top of `aircraft.manage`; an archived aircraft answers 409 `AIRCRAFT_ARCHIVED` (checked under a row lock on the aircraft, so a concurrent archive never leaves a rate behind); `validFrom` must be today or later (Europe/Rome, 422 `RATE_VALID_FROM_IN_PAST`); a rate already on that `validFrom` is rewritten (no 409). Either price may be omitted, never both («leave empty to keep it»): it takes that column of the rate in force ON `validFrom` — a scheduled change before that date included — and a 422 `VALIDATION_ERROR` answers when no rate is in force on `validFrom`. Registration conflicts are a 409. The response is the aircraft (no rate fields). Archive and the out-of-service/return-to-service actions stay separate endpoints.',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams, body: { content: jsonContent(updateAircraftSchema), required: true } },
  responses: {
    200: { description: 'The updated aircraft.', content: jsonContent(aircraftListItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft/{id}/archive',
  summary: 'Archive an aircraft',
  description: 'Soft-archive without changing availability status or cancelling bookings. Reports future pending and approved bookings; their holders are notified best-effort for approved bookings only.',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams },
  responses: {
    200: { description: 'The archived aircraft and future-booking counts. effectiveUntil is always null.', content: jsonContent(archiveAircraftResponseSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft/{id}/unarchive',
  summary: 'Restore a previously archived aircraft',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams },
  responses: {
    200: { description: 'The restored aircraft.', content: jsonContent(aircraftListItemSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft/{id}/out-of-service',
  summary: 'Mark an aircraft out of service, with a mandatory reason',
  description:
    'Not archiving (story 2.5, AC 1) — the aircraft stays in the default fleet list, just flagged as ungrounded/not currently airworthy. Conflict if already out of service or archived (AIRCRAFT_ARCHIVED). Story AOG-1a: the optional `outOfServiceUntil` (`YYYY-MM-DD`, nullable — an omitted key and an explicit `null` both mean "return date not yet known") records the LAST day the aircraft is grounded, INCLUSIVE (ratifica R-AOG-a); it is informative only and never returns the aircraft to service by itself — `POST /return-to-service` clears it together with the reason.',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams, body: { content: jsonContent(setOutOfServiceSchema), required: true } },
  responses: {
    200: {
      description:
        'The aircraft, now out of service, PLUS the number of live bookings the grounding just impacted (story AOG-1b, ratifica R-AOG-b). The count is recomputed INSIDE the grounding transaction, so it is authoritative for that instant; it is split into `pending` (already frozen — an approval on a grounded aircraft answers 422) and `approved` (nothing in the app stops these, and their holders receive the best-effort grounding email). `impactedBookings.effectiveUntil` is the bound the count was actually taken over: it equals `outOfServiceUntil` for a live bound, and is `null` both when no date was given AND when the given day had already passed (such a bound is no bound, so the count is not delimited). Present the number with the sentence that field implies, never with one rebuilt from `outOfServiceUntil`.',
      content: jsonContent(setOutOfServiceResponseSchema),
    },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/aircraft/{id}/out-of-service-impact',
  summary: 'Preview how many live bookings a grounding or archive would impact',
  description:
    'Story AOG-1b (AD-2): the number the admin sees BEFORE grounding an aircraft. `until` is the CANDIDATE expected-return date (`YYYY-MM-DD`); the counting window is `[now, end of that calendar day]`, INCLUSIVE (ratifica R-AOG-a). OMITTING `until` means the window is NOT delimited (`[now, +infinity)`), which is also the archive preview. An `until` whose day has ALREADY PASSED is no bound either: the count is not delimited and `effectiveUntil` answers `null`, so a client can tell that case apart from the omitted one (it sent the date) and word it accordingly. Only `PENDING` and `APPROVED` bookings count; a booking that has already started never does. This is a STIMA: the authoritative number is the one the corresponding `POST /out-of-service` or `POST /archive` returns, computed inside its own transaction.',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams, query: outOfServiceImpactQuerySchema },
  responses: {
    200: { description: 'The impacted-booking counts, split by state, plus the bound the count was actually taken over.', content: jsonContent(aogBookingImpactSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft/{id}/return-to-service',
  summary: 'Return an out-of-service aircraft to service',
  description: 'Clears the status reason. Conflict if already operational or archived (AIRCRAFT_ARCHIVED).',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams },
  responses: {
    200: { description: 'The aircraft, now operational.', content: jsonContent(aircraftListItemSchema) },
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/aircraft/{id}/rates',
  summary: "List an aircraft's historicized rate history (most recent validFrom first)",
  description:
    'Story 4.1, AC 1 — a plain array (no pagination, small admin-managed list, capped at 500); since story 19.3 each row carries `studentPriceCents`/`pilotPriceCents`. The history is kept for API clients; the UI never shows it. Requires `aircraft.manage` (ADMIN-only — sees fleet pricing, a wider read than the `settings.manage` write below).',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams },
  responses: {
    200: { description: "The aircraft's rate history.", content: jsonContent(aircraftRateListResponseSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/aircraft/{id}/rates',
  summary: 'Record or rewrite an aircraft rate (AD-4)',
  description:
    'Story 4.1, rules rewritten by story 19.3 (R-19-e/R-19-f): two billed prices, `studentPriceCents` and `pilotPriceCents` (both mandatory) — a flight takes the column of the flying person\'s profile. `validFrom` must be today or later on the Europe/Rome calendar (422 `RATE_VALID_FROM_IN_PAST` otherwise); a second write on the same `(aircraftId, validFrom)` REWRITES that row and answers 201 with it (never a 409, never a second row) — registered flights keep the price they froze. An archived aircraft answers 409 `AIRCRAFT_ARCHIVED`. Requires `settings.manage` (admin-only pricing configuration, story 3.4\'s cash-category pattern).',
  tags: ['Aircraft'],
  security,
  request: { params: aircraftIdParams, body: { content: jsonContent(createAircraftRateSchema), required: true } },
  responses: {
    201: { description: 'The created or rewritten rate.', content: jsonContent(aircraftRateItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/users',
  summary: 'Create (invite) a user',
  description: "Story 12.13: the sibling GET (list) handler was removed — the Piloti page reads its roster from `people.service.ts#listPilotsPageData` directly, never from this endpoint.",
  tags: ['Users'],
  security,
  request: { body: { content: jsonContent(createUserSchema), required: true } },
  responses: {
    201: { description: 'The created user.', content: jsonContent(userListItemSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/users/{id}',
  summary: 'Update a user (roles, locale, linked person, active status)',
  tags: ['Users'],
  security,
  request: { params: idParams, body: { content: jsonContent(updateUserSchema), required: true } },
  responses: {
    200: { description: 'The updated user.', content: jsonContent(userListItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'post', path: '/api/v1/users/{id}/request-email-change', summary: 'Start the verified holder’s sequential address change (self or users.manage, isolated trial)',
  tags: ['Users'], security,
  request: { params: idParams, headers: z.object({ Origin: z.string(), 'Idempotency-Key': z.string().min(8).max(128).optional() }) },
  responses: { 200: { description: 'First link queued for the registered address.', content: jsonContent(okResponseSchema) }, ...errorResponses(401,403,404,409,422) },
});

registry.registerPath({
  method: 'post', path: '/api/v1/users/{id}/request-reactivation', summary: 'Request reactivation of a verified suspended account in the isolated trial',
  tags: ['Users'], security,
  request: { params: idParams, headers: z.object({ 'Idempotency-Key': z.string().min(8).max(128).optional() }) },
  responses: { 200: { description: 'Reactivation request recorded.', content: jsonContent(okResponseSchema) }, ...errorResponses(401,403,404,409,422) },
});

registry.registerPath({
  method: 'get', path: '/api/v1/users/{id}/resend-invite', summary: 'Read invitation status (users.manage)', tags: ['Users'], security,
  request: { params: idParams }, responses: { 200: { description: 'Latest invitation, if available.', content: jsonContent(z.object({ invite: z.object({
    state: z.string(), credentialValidUntil: z.iso.datetime().nullable(), reason: z.string().nullable(), observedAt: z.iso.datetime(), nextAt: z.iso.datetime(), expiresAt: z.iso.datetime(), revokedAt: z.iso.datetime().nullable(),
    history: z.array(z.object({ outcome: z.string().nullable(), phase: z.string(), smtpCode: z.number().nullable() })) }).nullable() })) }, ...errorResponses(401,403) },
});

registry.registerPath({
  method: 'post', path: '/api/v1/users/{id}/resend-invite', summary: 'Queue a new invitation for an eligible account', tags: ['Users'], security,
  request: { params: idParams, headers: z.object({ 'Idempotency-Key': z.string().min(8).max(128).optional() }) },
  responses: { 200: { description: 'The immutable result of this issuance request, including a duplicate request.', content: jsonContent(z.object({
    ok: z.literal(true), invite: z.object({ id: z.string(), state: z.literal('QUEUED') }) })) }, ...errorResponses(401,403,404,409,422) },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/set-password',
  summary: 'Consume a single-use invite/reset token and set a password',
  tags: ['Auth'],
  request: { body: { content: jsonContent(setPasswordSchema), required: true } },
  responses: {
    200: { description: 'The password was set.', content: jsonContent(okResponseSchema) },
    ...errorResponses(404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/forgot-password',
  summary: 'Request a password-reset email',
  description:
    'Always answers 200, whether or not the email matches an active account — the response must not reveal account existence (AC 3).',
  tags: ['Auth'],
  request: { body: { content: jsonContent(forgotPasswordSchema), required: true } },
  responses: {
    200: { description: 'Always returned, regardless of whether the account exists.', content: jsonContent(okResponseSchema) },
    ...errorResponses(422),
  },
});

// --- Expiry types (epic 6, story 6.1, FR-35) --------------------------------
// First resource of epic 6 — a new `Expiries` tag. Catalogue only (see
// `ExpiryType` doc-comment): the actual scadenze registered against these
// types (`Expiry`), the alert job and the urgency dashboard arrive in
// stories 6.2/6.3/6.4.

const expiryTypeIdParams = z.object({ id: z.string().meta({ description: 'Expiry type id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });

registry.registerPath({
  method: 'get',
  path: '/api/v1/expiry-types',
  summary: 'List the expiry-type catalogue (standard + custom, FR-35)',
  description:
    'Active types only by default — pass `includeInactive=true` (the admin management page does) to also get deactivated ones (story 6.1, AC 1). `kind` filters by `RATING`, `MEDICAL` or `MEMBERSHIP` (story 19.7a: the membership fee is its own system kind, exactly one row). Requires `expiries.manage` (ADMIN-only — registers scadenze against this catalogue, story 6.2).',
  tags: ['Expiries'],
  security,
  request: { query: listExpiryTypesQuerySchema },
  responses: {
    200: { description: 'Every expiry type.', content: jsonContent(expiryTypeListResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/expiry-types',
  summary: 'Create an expiry type',
  description:
    'Name must be unique — conflict is a 409 (story 6.1, AC 1/2). Story 19.7a: `kind` accepts `RATING` (default) or `MEDICAL` — `MEMBERSHIP` is a system type, a 422 `VALIDATION_ERROR`. `scope` and `blocksBooking` are optional and resolved by `kind`: a MEDICAL type has no scope and always counts toward the medical requirement (one valid visit of any class, R-19-j), so it is always `ALL`/`true` — omitted means those values, explicit and different is a 422 `MEDICAL_TYPE_FIELDS`; a RATING takes `ALL`/`false` when they are omitted. Requires `settings.manage` (admin-only catalogue configuration, same split as `POST /api/v1/cash-categories`).',
  tags: ['Expiries'],
  security,
  request: { body: { content: jsonContent(createExpiryTypeSchema), required: true } },
  responses: {
    201: { description: 'The created expiry type.', content: jsonContent(expiryTypeItemSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/expiry-types/{id}',
  summary: 'Update an expiry type (partial patch)',
  description:
    'Every field optional; `isActive` toggling the lifecycle is a plain field on this same PATCH — there is no dedicated deactivate/reactivate endpoint (story 6.1, AC 1/2). Editing a type already in use is legal (a registered scadenza, story 6.2, references it by id, never a name snapshot). Story 19.7a, checked in this order after the 404: the membership-fee type (`kind: MEMBERSHIP`) is a system type — any PATCH, `isActive` included, is a 409 `MEMBERSHIP_TYPE_LOCKED`; `kind` accepts only `RATING`/`MEDICAL` (422 `VALIDATION_ERROR` otherwise); the RESULTING state of a MEDICAL type must keep `scope: ALL` and `blocksBooking: true`, else 422 `MEDICAL_TYPE_FIELDS` (also for a RATING moved to MEDICAL without them). Requires `settings.manage`.',
  tags: ['Expiries'],
  security,
  request: { params: expiryTypeIdParams, body: { content: jsonContent(updateExpiryTypeSchema), required: true } },
  responses: {
    200: { description: 'The updated expiry type.', content: jsonContent(expiryTypeItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/expiry-types/{id}',
  summary: 'Delete an expiry type (only if never used)',
  description:
    'An expiry type referenced by a recorded scadenza cannot be deleted — 409 suggesting deactivation instead (story 6.1, AC 2; story 6.2 adds the `Expiry.expiryTypeId` FK RESTRICT this backstops). The membership-fee type (`kind: MEMBERSHIP`, story 19.7a) is never deleted: 409 `MEMBERSHIP_TYPE_LOCKED`, checked right after the 404. Requires `settings.manage`.',
  tags: ['Expiries'],
  security,
  request: { params: expiryTypeIdParams },
  responses: {
    204: { description: 'The expiry type was deleted.' },
    ...errorResponses(401, 403, 404, 409),
  },
});

// --- Expiries (epic 6, story 6.2/6.4) ---------------------------------------
// Person expiries with computed status (`ok`/`expiring`/`expired`, never
// persisted).

const expiryIdParams = z.object({ id: z.string().meta({ description: 'Expiry id (cuid).', example: 'clx1a2b3c4d5e6f7g8h9' }) });

registry.registerPath({
  method: 'get',
  path: '/api/v1/people/{id}/expiries',
  summary: "List a person's scadenze, with computed status (AC 1/2, FR-36)",
  description:
    'Ordered by `expiresAt asc` (soonest-expiring first), capped at 200. `status` (`ok`/`expiring`/`expired`) is always server-computed, never persisted. `typeKind` (story 19.7a) is the type\'s kind — visit, rating or membership fee. Readable with `expiries.manage` (any person) or own-access (`self.read` plus a matching `personId`, same rule as the account statement/packages endpoints).',
  tags: ['Expiries'],
  security,
  request: { params: personIdParams },
  responses: {
    200: { description: "The person's scadenze.", content: jsonContent(expiryListResponseSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/expiries',
  summary: 'The urgency dashboard: the unified registry of every person, filterable (story 6.4, AC 1, FR-38; story 19.7b)',
  description:
    'Story 19.7b changes the contract: the items are the rows of the UNIFIED registry — every registered scadenza of a non-archived person (`source: DOCUMENT`, `category` = its type\'s kind `MEDICAL`/`RATING`/`MEMBERSHIP`) plus the `CURRENCY` rows DERIVED at read time and never stored (`source: DERIVED`): one per non-archived person with an active pilot or student profile and at least X flights on board ever (`expiresAt` = date of the X-th most recent one + Y days, X/Y the currency settings, echoed in `currency`). Every row has a date: nothing is listed for what is missing (a currency never acquired, a membership fee never paid, a medical visit never registered). A currency row\'s `id` is `currency:` + the person id — no endpoint accepts it (`PATCH`/`DELETE /api/v1/expiries/{id}` answer 404) — and its `expiryTypeId`/`typeName`/`typeScope` are `null`. Ordered by `expiresAt`, then `id` (stable pagination). "Today" is the Europe/Rome date. Filters are optional and AND-combinable: `category` (4 values), `expiryTypeId` and `scope` (the currency rows never match), `personId`, `personQuery` (case-insensitive substring of first or last name, wildcards matched literally), `window` (`7`/`30`/`60` = `expiresAt <= today + N` with no lower bound, `expired` = before today) or `status` (`ok`/`expiring`/`expired` on the same `today`/`EXPIRY_WARNING_DAYS` boundary as the per-row `status` field), all applied server-side, never post-filtered. Requires `expiries.manage`.',
  tags: ['Expiries'],
  security,
  request: { query: listAllExpiriesQuerySchema },
  responses: {
    200: {
      description: 'A page of registry rows, ordered by urgency, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1) — a currency row shows its category as the type and a dash as the scope.',
      content: { ...jsonContent(expiryDashboardListResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/expiries/pdf',
  summary: 'PDF export of the urgency dashboard (story 10.2, AC 2)',
  description:
    'Dedicated PDF route (spine :105), same query schema and the same unified rows as `GET /api/v1/expiries` above (story 19.7b: currency rows included). The status column is colored with the SAME red/yellow/green palette as the dashboard badge. No totals (a status list has nothing summable). Requires `expiries.manage`.',
  tags: ['Expiries'],
  security,
  request: { query: listAllExpiriesQuerySchema },
  responses: {
    200: { description: 'The urgency dashboard as a PDF document.', content: pdfContent() },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/expiries',
  summary: 'Register a new scadenza for a person (AC 1)',
  description:
    "Verification order: person exists -> archived -> expiry type exists -> deactivated -> ambito/profile compatibility (422 `SCOPE_MISMATCH`) -> duplicate (person, type) -> 409 pointing at the update endpoint instead. A scadenza already in the past may legitimately be registered (the real state of the world). Requires `expiries.manage`.",
  tags: ['Expiries'],
  security,
  request: { body: { content: jsonContent(registerExpirySchema), required: true } },
  responses: {
    201: { description: 'The created scadenza.', content: jsonContent(expiryItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/expiries/{id}',
  summary: 'Update a scadenza (partial patch, AC 1)',
  description:
    "Every field optional; `personId`/`expiryTypeId` are NOT patchable (a wrong type/person is corrected by delete + re-register). A PENDING proposal already filed against this scadenza is left untouched. Only a registered scadenza has an id here: a derived currency row of the registry (`currency:…`, story 19.7b) answers 404. Requires `expiries.manage`.",
  tags: ['Expiries'],
  security,
  request: { params: expiryIdParams, body: { content: jsonContent(updateExpirySchema), required: true } },
  responses: {
    200: { description: 'The updated scadenza.', content: jsonContent(expiryItemSchema) },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/expiries/{id}',
  summary: 'Delete a scadenza (admin correction tool, AC 1)',
  description:
    'For correcting a wrong type/person registration — deletes the scadenza and cascades to any `ExpiryUpdateProposal` rows (pending included). A derived currency row id (story 19.7b) answers 404. Requires `expiries.manage`.',
  tags: ['Expiries'],
  security,
  request: { params: expiryIdParams },
  responses: {
    204: { description: 'The scadenza was deleted.' },
    ...errorResponses(401, 403, 404),
  },
});

// --- Bookings (epic 7, story 7.1, FR-18) ------------------------------------
// Reserves a `[startsAt, endsAt)` interval on an aircraft for a person — see
// `bookings.service.ts`'s module doc-comment for the full creation matrix.

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings',
  summary: 'List bookings (paginated, filterable by period/aircraft/person, AC 1)',
  description:
    'Ordered by `startsAt asc, id asc` (soonest-first, tie-broken for stable pagination). `from`/`to` use the SAME semi-open `[startsAt, endsAt)` semantics as the overlap guard (`endsAt > from`, `startsAt < to`). Readable with `self.read` — every authenticated role holds it (FR-19, anticipated to its minimum for this story). Privacy masking (story 14.5): an actor without the `bookings.read.names` permission (PILOT/STUDENT) gets `personId`/`personName`/`instructorName`/`instructorProfileId`/`notes`/`forcedAt`/`denyReason` forced to `null` on every booking that is not their own — `null` means "Occupato" (the slot is taken, identity withheld), never "no person". For such an actor the holder\'s id never reaches the payload (story 16.7), and `personId` may only be used as a filter to query the actor\'s OWN bookings (403 otherwise); an actor holding `bookings.read.names` sees every field unmasked and may filter by any `personId`.',
  tags: ['Bookings'],
  security,
  request: { query: listBookingsQuerySchema },
  responses: {
    200: {
      description: 'A page of bookings, or (`?format=xlsx`) the same rows as an Excel workbook (story 10.1).',
      content: { ...jsonContent(bookingListResponseSchema), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/pdf',
  summary: 'PDF export of the bookings list (story 13.7, AC 2)',
  description:
    "Dedicated PDF route (spine :105), NOT `?format=pdf` on the endpoint above — same query schema and period/aircraft/person/status filters as `GET /api/v1/bookings` (`page`/`pageSize`/`format`, also present on that schema, are ignored here; this always re-pages internally up to the PDF cap). Same columns as the `?format=xlsx` export. Readable with `self.read` (every authenticated role, same as the list). Same privacy masking as `GET /api/v1/bookings` (story 14.5): the Pilota column reads \"Occupato\" — never a name — for every booking that is not the requesting actor's own, unless the actor holds `bookings.read.names`.",
  tags: ['Bookings'],
  security,
  request: { query: listBookingsQuerySchema },
  responses: {
    200: { description: 'The bookings list as a PDF document.', content: pdfContent() },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings',
  summary: 'Book an aircraft for a person over a future interval (AC 1/2/3, FR-18; story 19.10: requirements warning + admin deroga)',
  description:
    "`bookings.manage.any` (ADMIN-only) books for anyone, with an optional instructor (never the person themself: 422 `INSTRUCTOR_SAME_AS_PILOT`, story 19.10). `bookings.manage.own` books for the actor's own person (an active pilot or instructor only, no instructor may be indicated — 403 otherwise) OR, for an instructor, on behalf of an allievo with an active student profile (mandatory `instructorProfileId` matching the actor's own profile, 403 checked BEFORE any query on the target person). Concurrency (AC 2): a `FOR UPDATE` lock on the `Aircraft` row inside one transaction serializes the overlap pre-check against every concurrent request on the same aircraft — two overlapping concurrent POSTs always yield exactly one 201 and one 409. `[startsAt, endsAt)` is semi-open: back-to-back bookings do not overlap. Story 16.3 (ops F2, ratifica R-16-a) and story 19.10 (R-19-o): the same PERSON, or the same INSTRUCTOR, may not hold two APPROVED bookings over overlapping intervals on ANY aircraft, IN EITHER ROLE (the person of one booking and the instructor of another are the same human) — 409 `PERSON_BUSY` when the requested person is busy, `INSTRUCTOR_BUSY` when the requested instructor is, with `details.bookingId`/`details.startsAt`/`details.endsAt` (ISO 8601 UTC) naming the earliest conflicting booking of that same human. Same semantics as the aircraft check (semi-open interval, only `APPROVED` occupies a slot, a `PENDING` never blocks), NOT derogable by `force`, and serialized by row locks on the `Person` rows of the person and of the instructor (one statement, ordered by id; `FOR NO KEY UPDATE`: they never block a foreign-key check elsewhere) taken after the `Aircraft` one. Precedence when several subjects are busy: the aircraft 409 (code `CONFLICT`, no `details`, unchanged) wins, then `PERSON_BUSY`, then `INSTRUCTOR_BUSY`. Domain failures answer 422 with a stable code: `AIRCRAFT_OUT_OF_SERVICE` (with the reason), `BOOKING_IN_PAST`, `BOOKING_OUTSIDE_WINDOW`, `PERSON_NOT_BOOKABLE`. Story 19.10 (CR §4.4, R-19-g/h/i/j/k/l) — the booking's requirements are those of a flight: the blocking documents of the person and of the instructor (an ACTIVE `blocksBooking` rating expired before the flight day, or applicable by scope and never registered; one valid medical visit of any class), judged on the FLIGHT DAY; the membership fee of both and the currency of a booking WITHOUT an instructor (at least X flights on board in the last Y days, AppSettings), judged on TODAY (Europe/Rome); the balance against the ESTIMATED cost (aircraft price of the person's profile × the slot's duration, plus the instructor's rate × the duration, at the rates in effect on the flight day; a missing rate counts 0; not judged for a person without an account). Any failure answers ONE 422 `REQUIREMENTS_NOT_MET` whose `details` is a `RequirementsNotMetDetails`, the same list as `POST /api/v1/flights`. It is decided LAST, after every check above and every 409, so `force` only ever meets a request that would otherwise pass. An admin (permission `requirements.force`) resends the SAME body with `force: true` — no motivo — and the booking is created with the silent `forcedAt` stamp (only when something was actually derogated); `force: true` without `requirements.force` answers 403 before any further query, so a pilot or an instructor is blocked with the list. A non-blocking expired rating is only a `warnings` entry in the 201 body.",
  tags: ['Bookings'],
  security,
  request: { body: { content: jsonContent(createBookingSchema), required: true } },
  responses: {
    201: {
      description: 'The created booking, plus any non-blocking expired-document warnings (`{ booking, warnings }`).',
      content: jsonContent(createBookingResponseSchema),
    },
    ...requirementsErrorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/calendar',
  summary: 'List every booking overlapping a bounded date/time range, for the calendar view (AC 1, FR-19)',
  description:
    'Deliberately UNPAGINATED (a calendar renders a bounded window, never "page 2") — see `bookings.service.ts#listCalendarBookings`\'s doc-comment. `from`/`to` are BOTH required and compared as instants; `to` must be strictly after `from` and the range cannot exceed 8 days (`RANGE_TOO_WIDE`). Same semi-open overlap predicate and ordering as `GET /api/v1/bookings`. Readable with `self.read` (every authenticated role, FR-19). Same privacy masking as `GET /api/v1/bookings` (story 14.5, story 16.7): `personId`/`personName`/`instructorName`/`instructorProfileId`/`notes`/`forcedAt`/`denyReason` are `null` on every entry that is not the requesting actor\'s own, for an actor without `bookings.read.names` — `null` means "Occupato", never "no person"; no `personId` filter exists on this endpoint.',
  tags: ['Bookings'],
  security,
  request: { query: calendarBookingsQuerySchema },
  responses: {
    200: { description: 'First 1000 overlapping approved bookings and whether the range was truncated.', content: jsonContent(calendarBookingsResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

const optionNameFields = { firstName: z.string(), lastName: z.string() };
const bookingOptions = {
  aircraft: z.object({ id: z.string(), registration: z.string(), model: z.string(), status: z.enum(['OPERATIONAL', 'OUT_OF_SERVICE']), statusReason: z.string().nullable() }),
  people: z.object({ id: z.string(), ...optionNameFields }),
  students: z.object({ id: z.string(), ...optionNameFields }),
  instructors: z.object({ instructorProfileId: z.string(), ...optionNameFields }),
};
for (const [domain, item] of Object.entries(bookingOptions)) {
  registry.registerPath({
    method: 'get', path: '/api/v1/bookings/options/' + domain,
    summary: 'Search booking options: ' + domain, tags: ['Bookings'], security,
    request: { query: bookingOptionQuerySchema },
    responses: {
      200: { description: 'Up to 20 matching options.', content: jsonContent(z.object({ items: z.array(item), truncated: z.boolean() })) },
      ...errorResponses(401, 403, 422),
    },
  });
}

// --- Booking edit/cancel (epic 7, story 7.3, FR-20) -------------------------
// Soft-cancel + tracked edit — see `bookings.service.ts#updateBooking`/
// `#cancelBooking`'s doc-comments for the full matrix.

registry.registerPath({
  method: 'patch',
  path: '/api/v1/bookings/{id}',
  summary: 'Move a booking: change its aircraft/interval/notes (AC 1/2, FR-20)',
  description:
    "Partial PATCH — `aircraftId`/`startsAt`/`endsAt`/`notes` only (`personId`/`instructorProfileId` are immutable, absent from the schema; `force` alone is not a change, 422); the resulting merged booking is what gets validated. `bookings.manage.any` (ADMIN-only) may move ANY booking, with NO temporal constraint (can even correct one already in progress). `bookings.manage.own` may move only a booking where `personId`/`instructorProfileId` matches the actor's own person/active instructor profile, and only while it has not yet started (422 `BOOKING_ALREADY_STARTED`) — the NEW interval must also be future (422 `BOOKING_IN_PAST`). The scheduling window (422 `BOOKING_OUTSIDE_WINDOW`) and, since story 19.10, the requirements of `POST /api/v1/bookings` are re-judged on EVERY edit, on the merged booking (a notes-only edit included): any failure answers 422 `REQUIREMENTS_NOT_MET` (`RequirementsNotMetDetails`), decided after every other check; an admin derogates with the same body plus `force: true` (`requirements.force`, 403 otherwise — checked before the booking is even read), stamping `forcedAt`, which no later edit clears. Concurrency (same discipline as `POST /api/v1/bookings`): inside one transaction the booking's own row is locked first (`FOR UPDATE`, as `POST /api/v1/bookings/{id}/transition` does, so a concurrent approval of the same booking waits for this move, or the move for it, instead of deadlocking), then the destination aircraft AND the current one (if different) together (`ORDER BY id FOR UPDATE`), then the `Person` rows of the person and of the instructor; the destination is re-validated (404/409 archived/422 `AIRCRAFT_OUT_OF_SERVICE`, even for an admin) and the overlap pre-check excludes this booking and counts only APPROVED bookings. Story 16.3 / 19.10: the pre-check covers the booking's own person and instructor too, in either role, on the NEW interval — 409 `PERSON_BUSY` / `INSTRUCTOR_BUSY` with the same `details` shape as `POST /api/v1/bookings`, same precedence (the aircraft 409 first). An already-cancelled booking answers 409. An optional `expected` snapshot (aircraft, interval, notes, status) protects a form opened before another edit: the service compares it under the booking lock and returns 409 if stale; clients without it keep the existing PATCH contract.",
  tags: ['Bookings'],
  security,
  request: { params: bookingIdParams, body: { content: jsonContent(updateBookingSchema), required: true } },
  responses: {
    200: { description: 'The updated booking.', content: jsonContent(bookingItemSchema) },
    ...requirementsErrorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/{id}/cancel',
  summary: 'Cancel (soft) a booking, freeing its slot (AC 1/2, FR-20)',
  description:
    "No body — FR-20 tracks who/when (`cancelledAt`/`cancelledByUserId`), not why (no motivo, like `DELETE /api/v1/flights/{id}`). Same permission/temporal matrix as `PATCH /api/v1/bookings/{id}` (`bookings.manage.any` always allowed; `bookings.manage.own` only before the booking starts, 422 `BOOKING_ALREADY_STARTED` otherwise). Never locks any `Aircraft` row (cancelling can only free a slot, never create a conflict) — an atomic `updateMany` guard makes a double-cancel race answer 409 for the loser.",
  tags: ['Bookings'],
  security,
  request: { params: bookingIdParams },
  responses: {
    200: { description: 'The cancelled booking.', content: jsonContent(bookingItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

// --- Booking approval workflow (epic 12, story 12.2) ------------------------
// PENDING/APPROVED/DENIED/FLOWN/NO_SHOW — see
// `bookings.service.ts#transitionBooking`'s doc-comment for the full matrix.

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/{id}/transition',
  summary: 'Move a booking through the approval workflow: approve/deny/flown/no-show/riapri (AC 3, epic 12 story 12.2)',
  description:
    "`bookings.manage.any` only, for EVERY transition (`to` excludes `CANCELLED` — cancelling stays `POST /api/v1/bookings/{id}/cancel`'s own endpoint). `PENDING -> APPROVED` re-runs the create-time checks, in the create-time order and with the create-time codes — story 16.3 (ops F4): the booking's person (409 archived, 422 `PERSON_NOT_BOOKABLE` without an active flying profile) and instructor (409 deactivated, 422 `INSTRUCTOR_SAME_AS_PILOT`) FIRST; then 422 `BOOKING_OUTSIDE_WINDOW`, 409 archived / 422 `AIRCRAFT_OUT_OF_SERVICE` under an `Aircraft` `FOR UPDATE` lock, and the overlap pre-check on the aircraft (409 `CONFLICT`) AND on the booking's person and instructor in either role (409 `PERSON_BUSY` / `INSTRUCTOR_BUSY`, same `details` shape and precedence as `POST /api/v1/bookings`); LAST the requirements of `POST /api/v1/bookings` (story 19.10): any failure answers 422 `REQUIREMENTS_NOT_MET` (`RequirementsNotMetDetails`), which an admin derogates by resending `{ to: 'APPROVED', force: true }` (`requirements.force`, 403 otherwise; `force` with any other `to` is a 422 `VALIDATION_ERROR`) — and stamps `decidedAt`/`decidedByUserId` (plus the silent `forcedAt` when something was derogated). Ratified (R-16-b): approving a booking that has ALREADY STARTED, or is entirely in the past, is PERMITTED — there is no `BOOKING_IN_PAST` on approval (staff regularize bookings after the fact). `PENDING -> DENIED` requires a `reason` (422 `BOOKING_DENY_REASON_REQUIRED` otherwise), stamps `denyReason`+`decidedAt`/`decidedByUserId`, and sends a best-effort email to the booking-holder. `APPROVED -> FLOWN | NO_SHOW` stamps `closedAt`/`closedByUserId` — only once the slot has STARTED (story 16.3, ops F9, ratifica R-16-b): on a booking whose `startsAt` is still in the future it answers 422 `BOOKING_NOT_STARTED` (a slot in progress can already be closed). `DENIED | FLOWN | NO_SHOW -> PENDING` (\"riapri\") clears every decision/closure field (never `forcedAt`), whenever the booking starts. Any other pair answers 422 `BOOKING_TRANSITION_INVALID`. Race-safe: an atomic `updateMany` guard answers 409 if the booking's status changed since it was read; an approval also answers 409 when the booking was moved between the read its requirements were judged on and its row lock (review 19.10 F2: they are read before the transaction) — resend it.",
  tags: ['Bookings'],
  security,
  request: { params: bookingIdParams, body: { content: jsonContent(transitionBookingSchema), required: true } },
  responses: {
    200: { description: 'The booking in its new status.', content: jsonContent(bookingItemSchema) },
    ...requirementsErrorResponses(401, 403, 404, 409),
  },
});

// --- Jobs (epic 6, story 6.3, AD-9) -----------------------------------------
// Bearer-protected routes invoked by an EXTERNAL cron, never a user session
// (`jobsSecurity`/`bearerAuth` above) — the only route family besides `Auth`
// that isn't `cookieAuth`-gated.

registry.registerPath({
  method: 'post',
  path: '/api/v1/jobs/expiry-alerts',
  summary: 'Run the automatic expiry-alert job (FR-37)',
  description:
    "Story 6.3, AC 1/2 — for every scadenza whose 60/30/7/0-day alert threshold(s) are newly due, sends ONE email to the titolare (their own locale) plus, if the run consumed at least one alert, ONE digest email to every active ADMIN user (their own locale). Idempotent (AD-9): `SentAlert` has a unique `(expiryId, threshold)` constraint, so running this twice for the same day sends no duplicate email and creates no duplicate row. Authenticated with a `JOBS_SECRET` bearer token — NOT a user session/RBAC (401 on missing/wrong token; 500 if `JOBS_SECRET` itself is unconfigured, never an insecure fallback).",
  tags: ['Jobs'],
  security: jobsSecurity,
  responses: {
    200: { description: 'Both expiry channels off returns status disabled and zero counts. A settings change during a run can return settings_changed. `candidates` is the number of pending expiries processed in this run (at most 200); `remaining` counts due expiries still waiting after the run, including failed deliveries.', content: jsonContent(expiryAlertsJobResultSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/airfield',
  summary: 'Read the airfield branding used in exported PDFs (story 10.2, AC 1; name-only since story 13.8, AC 4)',
  description:
    "`{ name }` — the name shown in every exported PDF's header. Absent/never-configured reads as `{ name: 'AirManager' }`. NO permission gate beyond an authenticated session: every role that can export a PDF needs the header, and the branding itself is not sensitive.",
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current airfield branding.', content: jsonContent(airfieldBrandingSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/airfield',
  summary: 'Set the airfield branding (story 10.2, AC 1; name-only since story 13.8, AC 4)',
  description: "Body `{ name }` — `name` 1..200 chars. Admin-only (`settings.manage`).",
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(airfieldBrandingSchema), required: true } },
  responses: {
    200: { description: 'The saved airfield branding.', content: jsonContent(airfieldBrandingSchema) },
    ...errorResponses(401, 403, 422),
  },
});

// --- Settings sub-resources + METAR (epic 12, story 12.11 — registered in
// 12.13, F5/review 12.11 action item) ----------------------------------------

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/club',
  summary: 'Read the club identity (ICAO + contact email, story 12.11, AC 1)',
  description:
    "`{ icao, contactEmail }` — two `AppSetting` keys read/written together as one DTO (`airfield.name` stays on the separate `settings/airfield` above). NO permission gate beyond an authenticated session (same asymmetry as `settings/airfield`).",
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current club identity.', content: jsonContent(clubIdentitySchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/club',
  summary: 'Set the club identity (story 12.11, AC 1/2)',
  description: 'Body `{ icao, contactEmail }`. Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(clubIdentitySchema), required: true } },
  responses: {
    200: { description: 'The saved club identity.', content: jsonContent(clubIdentitySchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/scheduling',
  summary: 'Read the booking-window scheduling settings (story 12.11, AC 1/4)',
  description:
    "`{ openTime, closeTime, minSlotMinutes, turnaroundMinutes, maxAdvanceDays }` — advisory defaults booking create/approve enforce (422 `BOOKING_OUTSIDE_WINDOW`); each field reads `null` until an admin saves the card once (backward-safe: absent keys impose no new constraint). NO permission gate: any actor creating a booking needs these, not just an admin.",
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current scheduling settings.', content: jsonContent(schedulingSettingsDtoSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/scheduling',
  summary: 'Set the booking-window scheduling settings (story 12.11, AC 1/4)',
  description: 'Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(schedulingSettingsSchema), required: true } },
  responses: {
    200: { description: 'The saved scheduling settings.', content: jsonContent(schedulingSettingsDtoSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/smtp',
  summary: 'Read the SMTP settings (story 12.11, AC 1/2)',
  description:
    '`{ host, port, security, user, from, hasPassword }` — `pass` is write-only, NEVER present on the GET response (`hasPassword` tells the UI whether one is already stored). Admin-only (`settings.manage`): unlike `settings/scheduling`, nobody but the admin editing this card needs to see it.',
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current SMTP settings (password omitted).', content: jsonContent(smtpSettingsDtoSchema) },
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/smtp',
  summary: 'Set the SMTP settings (story 12.11, AC 1/2)',
  description: 'Body `{ host, port, security, user, pass?, from }` — `pass` optional (omit to keep the existing one). Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(smtpSettingsInputSchema), required: true } },
  responses: {
    200: { description: 'The saved SMTP settings (password omitted).', content: jsonContent(smtpSettingsDtoSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get', path: '/api/v1/settings/access-security', summary: 'Inspect aggregated access security incidents and mail status',
  tags: ['Settings'], security, responses: { 200: { description: 'Administrative status.', content: jsonContent(accessSecurityStatusSchema) }, ...errorResponses(401, 403) },
});
registry.registerPath({
  method: 'put', path: '/api/v1/settings/access-security', summary: 'Pause or resume sending email sign-in links',
  tags: ['Settings'], security, request: { body: { required: true, content: jsonContent(loginPauseSchema) } },
  responses: { 200: { description: 'Saved login email policy.', content: jsonContent(loginPauseSchema) }, ...errorResponses(401, 403, 422) },
});

registry.registerPath({
  method: 'get', path: '/api/v1/settings/smtp/test-email', summary: 'Inspect credential queue, worker and latest SMTP observations',
  tags: ['Settings'], security, responses: { 200: { description: 'Administrative diagnostics.', content: jsonContent(smtpHealthSchema) }, ...errorResponses(401,403) },
});

registry.registerPath({
  method: 'post', path: '/api/v1/settings/smtp/test-email', summary: 'Send a manual test email',
  description: 'Normally uses saved SMTP and club contact. In the closed Preview, an explicitly enabled admin test requires the exact same origin and an Idempotency-Key (v4 UUID) per click, accepts no body or query, and uses only the server-configured recipient. Acceptance is a transport observation.',
  tags: ['Settings'], security,
  request: { headers: z.object({ 'Idempotency-Key': z.uuidv4().optional() }) },
  responses: {
    200: { description: 'Result from the configured test transport.', content: jsonContent(z.union([
      testEmailResultSchema, z.object({ outcome: z.enum(['ACCEPTED', 'REJECTED', 'UNCERTAIN']) }),
    ])) },
    ...errorResponses(401, 403, 409, 422, 429),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/metar-station',
  summary: 'Read the METAR station ICAO (story 12.11, AC 1/5)',
  description: '`{ station }` — the ICAO the sidebar weather widget fetches. NO permission gate: the widget renders for every authenticated role.',
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current METAR station.', content: jsonContent(metarStationDtoSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/metar-station',
  summary: 'Set the METAR station ICAO (story 12.11, AC 1/5)',
  description: 'Body `{ station }`. Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(metarStationInputSchema), required: true } },
  responses: {
    200: { description: 'The saved METAR station.', content: jsonContent(metarStationDtoSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/membership-fee',
  summary: 'Read the default annual membership fee (ratifica utente 1, story 12.11, AC 1)',
  description:
    '`{ annualFeeCents }` — the admin-configured default, prefilled by the Scadenze "Quota associativa" action. Requires `finance.manage` (ADMIN-only).',
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current default membership fee.', content: jsonContent(membershipFeeSettingSchema) },
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/membership-fee',
  summary: 'Set the default annual membership fee (ratifica utente 1, story 12.11, AC 1)',
  description: 'Body `{ annualFeeCents }` (integer euro cents). Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(membershipFeeSettingSchema), required: true } },
  responses: {
    200: { description: 'The saved default membership fee.', content: jsonContent(membershipFeeSettingSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/treasury',
  summary: 'Set the treasury opening balances (story Billing-1, AC 3)',
  description:
    'Body `{ openingCashCents, openingBankCents, openingDate }` — the baseline `getBillingSummary`\'s cash/bank running balances add every subsequent `CASH`/`BANK_TRANSFER`+`POS` `CashMovement` from `openingDate` onward to. Admin-only (`settings.manage`). No GET route yet (Billing-2\'s Impostazioni card is the first reader-through-HTTP; `getBillingSummary` reads the stored values directly, server-side).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(treasurySettingsSchema), required: true } },
  responses: {
    200: { description: 'The saved treasury opening balances.', content: jsonContent(treasurySettingsSchema) },
    ...errorResponses(401, 403, 422),
  },
});

// --- The Impostazioni page in one request (story 19.8, AD-1, A17) -----------

registry.registerPath({
  method: 'patch',
  path: '/api/v1/settings',
  summary: 'Save the settings page in one atomic request (story 19.8)',
  description:
    'ONE transaction for the whole Impostazioni page: either every block present is saved, or nothing is (A17). Every block is optional. The notifications block accepts any nonempty subset of the six operational-mail booleans (omitted flags remain unchanged). Other scalar blocks mirror the matching single-setting PUT — `airfield` (`PUT /settings/airfield`), `club`, `metarStation`, `membershipFee`, `currency`, `scheduling`, `smtp`, `treasury`; an absent block is left untouched, an empty body is a 422. `smtp.pass` absent or empty keeps the stored password. The two catalogue lists carry operations: `expiryTypes` and `cashCategories` = `{ create, update, delete }`, applied per list in the order `delete → update → create` (so "delete X and create a new X" or "rename A to B and create A" work in one request; so does a chain of renames — A takes B\'s name while B gets a new one — whatever its order in the array; swapping the names of two existing rows does not: a 409 `NAME_TAKEN`). `create` of an expiry type needs `kind` (`RATING` or `MEDICAL`, the same rules as `POST /expiry-types`); `update` carries the row `id` plus only the fields to change (`kind` is not editable here); a category\'s `isActive` is declarative (`false` on an inactive category is a no-op); `delete` of an id that no longer exists is a no-op, `update` of one is a 409 with `details.reason: NOT_FOUND`. In the request an id appears at most once per list and a name at most once across `create` and `update` (422). Errors: a shape 422 `VALIDATION_ERROR` keys `details.fieldErrors` by the FULL dotted path (`smtp.host`, `scheduling.closeTime`, `expiryTypes.create.0.name`, the root under `""`); a refused row answers the code of its rule — 409 `CONFLICT` with `details.reason` `NAME_TAKEN` / `NAME_RESERVED` (the name of the membership-fee type, which no list returns) / `IN_USE` / `SYSTEM_CATEGORY` / `NOT_FOUND`, 409 `MEMBERSHIP_TYPE_LOCKED`, 422 `MEDICAL_TYPE_FIELDS` — and always `details.item = { list, op, index, id? }` (`index` = position in the array sent). Two concurrent saves the database aborted to break a lock cycle answer 409 `CONFLICT` with `details.reason: CONCURRENT_SAVE` and no `item`: nothing was saved, the request can be retried as is. Not idempotent for `create`: a retry after a lost answer finds the name taken (409 `NAME_TAKEN`) and writes nothing twice. Answers the whole page as saved (`SettingsSnapshot`). Requires `settings.manage`, checked before anything is read.',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(updateSettingsSchema), required: true } },
  responses: {
    200: { description: 'The settings page after the save.', content: jsonContent(settingsSnapshotSchema) },
    ...errorResponses(401, 403, 409, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/settings/currency',
  summary: 'Read the currency settings (story 19.8, R-19-i)',
  description:
    '`{ minFlights, windowDays }` — a pilot or student is current with at least `minFlights` flights on board in the last `windowDays` days. Absent or invalid stored values read as the defaults (1 and 90). NO permission gate: the flight and booking checks of any actor read it.',
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current currency settings.', content: jsonContent(currencySettingsSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/settings/currency',
  summary: 'Set the currency settings (story 19.8, R-19-i)',
  description: 'Body `{ minFlights, windowDays }` — integers, `minFlights` 1..99, `windowDays` 1..3650. Admin-only (`settings.manage`).',
  tags: ['Settings'],
  security,
  request: { body: { content: jsonContent(currencySettingsSchema), required: true } },
  responses: {
    200: { description: 'The saved currency settings.', content: jsonContent(currencySettingsSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/metar',
  summary: 'Read the current METAR for the configured station (story 12.11, AC 5)',
  description:
    'Authenticated, no further gate: every role sees the sidebar weather card. `null` whenever no station is configured or the upstream fetch to aviationweather.gov failed — NEVER a 4xx/5xx for that case, this is a best-effort widget (10-min in-memory cache).',
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'The current METAR, or `null` if unavailable.', content: jsonContent(metarResponseSchema) },
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/expiry-alerts/trigger',
  summary: 'Manually re-run the expiry-alerts job (story 12.11, AC 3; ratifica utente 4)',
  description:
    "Session-authenticated counterpart to the bearer-only `POST /api/v1/jobs/expiry-alerts` (INTACT, unchanged) — re-runs the SAME idempotent job (`SentAlert`-guarded, story 6.3, AD-9): a manual re-run is a no-op when nothing new is due. Admin-only (`settings.manage`, gated directly in the route).",
  tags: ['Settings'],
  security,
  responses: {
    200: { description: 'Returns completed, disabled (both channels off, no claims), or settings_changed. `candidates` counts pending expiries processed in this run; `remaining` counts due expiries still waiting after it.', content: jsonContent(expiryAlertsJobResultSchema) },
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/people/{id}/membership-fee',
  summary: "Charge a person's annual membership fee and renew their membership expiry (story 12.11, AC 7; ratifiche utente 1/1a/1b)",
  description:
    'Body `{ amountCents, force? }`. An addebito the balance does not cover (balance < amount; landing exactly on zero is allowed) answers 422 `REQUIREMENTS_NOT_MET` with ONE `BALANCE` failure (`RequirementsNotMetDetails`: the balance before the charge and the amount as the cost), judged under the account lock (story 19.10, CR §4.6 — the one warning-and-deroga pattern of flights and bookings); an admin (permission `requirements.force`, 403 otherwise, checked before any query) resends the same body with `force: true` — no motivo. `Idempotency-Key` is MANDATORY (422 `IDEMPOTENCY_KEY_REQUIRED` without it, same "money-mutating discriminated write" convention as `POST /api/v1/transactions`) — a network retry of this addebito+renewal gesture must replay, never double-charge; a refused attempt (the 422) frees its key, so the resend with `force` may reuse it. Requires `finance.manage`.',
  tags: ['People'],
  security,
  request: { params: personIdParams, headers: [requiredIdempotencyKeyHeader], body: { content: jsonContent(chargeMembershipFeeSchema), required: true } },
  responses: {
    200: { description: 'The refreshed account overview plus the renewed membership expiry.', content: jsonContent(chargeMembershipFeeResponseSchema) },
    ...requirementsErrorResponses(401, 403, 404),
  },
});

// --- Instructor compensation (epic 12, story 12.7) ---------------------------

const instructorPersonIdParams = z.object({
  personId: z.string().meta({ description: "Instructor's Person id (cuid).", example: 'clx1a2b3c4d5e6f7g8h9' }),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/instructor-compensation',
  summary: 'Compensation summary (active instructors, and those no longer active who are still owed), or one instructor DETAIL with `?personId=`',
  description:
    "No `personId`: every active instructor's mtd/ytd/total flown minutes and owed cents, then every instructor no longer active (person archived or profile deactivated, `isActive: false`) whose all-time owed is not zero. `owed*Cents` is always a number: the sum of the compensation each SCHOOL flight froze at registration (its instructor's payout rate of that day, `0` without one) minus the payouts by `periodEnd` — changing the rate never moves the owed of a flight already registered. With `?personId=` (an ACTIVE instructor only — the summary's `isActive: true` — 404 otherwise): the SAME row plus the 5 most recent SCHOOL flights as CFI and the distinct students among them (the profile slide-over — no additional endpoint). `?format=xlsx` exports the summary (never the detail). Requires `finance.manage` (ADMIN-only).",
  tags: ['InstructorCompensation'],
  security,
  request: { query: instructorCompensationQuerySchema },
  responses: {
    200: {
      description: 'The summary array, or (`?personId=`) the single detail object, or (`?format=xlsx`) the summary as an Excel workbook.',
      content: { ...jsonContent(z.union([instructorCompensationSummaryResponseSchema, instructorCompensationDetailSchema])), ...xlsxContent() },
    },
    ...errorResponses(401, 403, 404, 422),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/instructor-payouts',
  summary: 'Record an instructor payout',
  description:
    "Body `{ instructorPersonId, amountCents, periodStart, periodEnd, method, notes? }` — `amountCents > 0`, `periodStart <= periodEnd`. 404 on an unknown `instructorPersonId`; 409 if the person has no instructor profile; 409 `INSTRUCTOR_NOTHING_OWED` if the instructor is no longer active (person archived or profile deactivated) and their all-time owed is not positive — an active instructor can always be paid. That owed is checked under a per-instructor lock, so of two concurrent payouts to such an instructor the second sees the first and answers 409 when nothing is left. `Idempotency-Key` is MANDATORY (422 `IDEMPOTENCY_KEY_REQUIRED` without it) — see `requiredIdempotencyKeyHeader`'s doc-comment. Requires `payouts.manage` (ADMIN-only).",
  tags: ['InstructorCompensation'],
  security,
  request: { headers: [requiredIdempotencyKeyHeader], body: { content: jsonContent(recordInstructorPayoutSchema), required: true } },
  responses: {
    201: { description: 'The recorded payout.', content: jsonContent(instructorPayoutItemSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/instructor-compensation/{personId}/rate',
  summary: "Set (or clear) an instructor's hourly payout rate",
  description:
    'Body `{ payoutRateCents }` — an integer `>= 0`, or `null` to unset it (the summary/detail then show "—" for the rate). The rate applies from the next flights on: every registered flight keeps the rate it froze, so this never moves an owed. Distinct from `PUT /api/v1/people/{id}/instructor-rates` (the STUDENT-charged rate, `settings.manage`, D8) — this is the amount PAID to the instructor. 404 on an unknown person; 409 if the person has no active instructor profile or is archived. Requires `payouts.manage` (ADMIN-only).',
  tags: ['InstructorCompensation'],
  security,
  request: { params: instructorPersonIdParams, body: { content: jsonContent(setInstructorPayoutRateSchema), required: true } },
  responses: {
    200: { description: 'The current payout rate.', content: jsonContent(setInstructorPayoutRateSchema) },
    ...errorResponses(401, 403, 404, 409, 422),
  },
});

// --- Statistics/reports (epic 12, story 12.10) ---------------------------

registry.registerPath({
  method: 'get',
  path: '/api/v1/stats',
  summary: 'Aggregated statistics (KPIs, monthly series, fleet/movement/instructor/pilot breakdowns)',
  description:
    "Read-only aggregation over flights/ledger/compensation, no new model. `period` (`month`|`year`, REQUIRED) picks the KPI window's granularity; `ref` (`YYYY-MM`, optional, defaults to the current Europe/Rome month) anchors it — full history is supported, a FUTURE `ref` answers 422. The chart series is always a ROLLING window ending at `ref` (6 points for `period=month`, 12 for `period=year`), independent of the KPI window's own calendar alignment. `kpis.revenueCents`/`series.revenueCents` are the club-centric ledger total (`transactions.service.ts#getLedgerRevenueCents`, same sign-normalization as `GET /api/v1/transactions`'s KPIs); `rankings` contains the first eight entries and the total for each metric; use `/api/v1/stats/rankings` for the rest. Fleet revenue and pilot spend are flight-charge totals. Instructor compensation is only included for the current period. Requires `finance.manage` (ADMIN-only).",
  tags: ['Stats'],
  security,
  request: { query: statsQuerySchema },
  responses: {
    200: { description: 'The aggregated statistics for the requested period.', content: jsonContent(statsResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/stats/rankings',
  summary: 'Paginated statistics ranking, sorted by the selected metric',
  description: 'Story 17.4. Uses the requested month/year window in the Rome calendar. Sorts by the selected metric, then binary label and ID. Compensation values are only available for the current period. Requires `finance.manage`.',
  tags: ['Stats'],
  security,
  request: { query: statsRankingQuerySchema },
  responses: {
    200: { description: 'The requested ranking page, total and resolved period.', content: jsonContent(statsRankingResponseSchema) },
    ...errorResponses(401, 403, 422),
  },
});

/** Generates the OpenAPI 3.1 document from everything registered above. */
export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV31(registry.definitions);

  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      version: '1.0.0',
      title: 'AirManager API',
      description: 'AirManager REST API (AD-1/AD-8) — the same contract the future Flutter client (FR-42) consumes.',
    },
    servers: [{ url: '/' }],
  });
}
