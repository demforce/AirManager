import { describe, expect, it, vi } from 'vitest';

// `settings.ts` (SMTP host SSRF check, CWE-918 fix) imports `@/lib/env` for
// its `smtpSettingsInputSchema` refine — same "mock env, don't load the real
// schema" convention as every other test that transitively touches
// `@/lib/env` (e.g. `auth-tokens.service.test.ts`).
vi.mock('@/lib/env', () => ({ env: { SMTP_HOST: 'localhost' } }));

const { generateOpenApiDocument } = await import('./registry');

describe('generateOpenApiDocument (Story 1.5 Task 2, AC 1)', () => {
  const doc = generateOpenApiDocument();

  it('generates an OpenAPI 3.x document', () => {
    expect(doc.openapi.startsWith('3.')).toBe(true);
    expect(doc.info.title).toBe('AirManager API');
  });

  it('documents archive as aircraft plus advisory booking counts and leaves unarchive unchanged', () => {
    type Response = { content?: Record<string, { schema?: { properties?: Record<string, unknown> } }> };
    const paths = doc.paths as Record<string, { post?: { responses?: Record<string, Response> } }>;
    const props = (name: string) => paths[`/api/v1/aircraft/{id}/${name}`]?.post?.responses?.['200']?.content?.['application/json']?.schema?.properties;
    expect(Object.keys(props('archive') ?? {})).toEqual(['aircraft', 'impactedBookings']);
    expect(props('unarchive')).toHaveProperty('archivedAt');
    expect(doc.components?.schemas).toHaveProperty('ArchiveAircraftResponse');
  });

  it('includes every existing endpoint', () => {
    const paths = Object.keys(doc.paths ?? {});
    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/health',
        '/api/v1/me',
        '/api/v1/people',
        '/api/v1/people/{id}',
        '/api/v1/people/{id}/archive',
        '/api/v1/people/{id}/unarchive',
        '/api/v1/people/{id}/profiles/pilot',
        '/api/v1/people/{id}/profiles/pilot/deactivate',
        '/api/v1/people/{id}/profiles/student',
        '/api/v1/people/{id}/profiles/student/deactivate',
        '/api/v1/people/{id}/profiles/instructor',
        '/api/v1/people/{id}/profiles/instructor/deactivate',
        '/api/v1/people/{id}/account',
        '/api/v1/people/{id}/account/top-ups',
        '/api/v1/people/{id}/account/movements',
        '/api/v1/people/{id}/account/adjustments',
        '/api/v1/people/{id}/instructor-rates',
        '/api/v1/accounts/negative-balances',
        '/api/v1/accounts/negative-balances/summary',
        '/api/v1/cash-categories',
        '/api/v1/cash-categories/{id}',
        '/api/v1/cash-categories/{id}/deactivate',
        '/api/v1/cash-categories/{id}/reactivate',
        '/api/v1/cash-movements',
        '/api/v1/cash-movements/{id}',
        '/api/v1/cash-movements/{id}/reverse',
        '/api/v1/cash-report',
        '/api/v1/expiry-types',
        '/api/v1/expiry-types/{id}',
        '/api/v1/flights',
        '/api/v1/flights/{id}',
        '/api/v1/aircraft',
        '/api/v1/aircraft/{id}',
        '/api/v1/aircraft/{id}/archive',
        '/api/v1/aircraft/{id}/unarchive',
        '/api/v1/aircraft/{id}/out-of-service',
        '/api/v1/aircraft/{id}/return-to-service',
        '/api/v1/aircraft/{id}/rates',
        '/api/v1/users',
        '/api/v1/users/{id}',
        '/api/v1/users/{id}/request-reactivation',
        '/api/v1/users/{id}/resend-invite',
        '/api/v1/auth/set-password',
        '/api/v1/auth/forgot-password',
        '/api/v1/people/{id}/expiries',
        '/api/v1/expiries',
        '/api/v1/expiries/{id}',
        '/api/v1/jobs/expiry-alerts',
        '/api/v1/bookings',
        '/api/v1/bookings/pdf',
        '/api/v1/bookings/calendar',
        '/api/v1/bookings/options/aircraft',
        '/api/v1/bookings/options/people',
        '/api/v1/bookings/options/students',
        '/api/v1/bookings/options/instructors',
        '/api/v1/bookings/{id}',
        '/api/v1/bookings/{id}/cancel',
        '/api/v1/people/{id}/account/pdf',
        '/api/v1/cash-report/pdf',
        '/api/v1/billing-view',
        '/api/v1/billing-ledger',
        '/api/v1/transactions/export/pdf',
        '/api/v1/transactions/export/xlsx',
        '/api/v1/transactions/visible/pdf',
        '/api/v1/transactions/visible/xlsx',
        '/api/v1/flights/pdf',
        '/api/v1/expiries/pdf',
        '/api/v1/settings/airfield',
        // Story 12.13 (F5, review 12.11 action item) — the 9 routes 12.11
        // shipped without ever registering.
        '/api/v1/settings/club',
        '/api/v1/settings/scheduling',
        '/api/v1/settings/smtp',
        '/api/v1/settings/smtp/test-email',
        '/api/v1/settings/metar-station',
        '/api/v1/settings/membership-fee',
        '/api/v1/metar',
        '/api/v1/expiry-alerts/trigger',
        '/api/v1/people/{id}/membership-fee',
        // Story Billing-1, AC 3.
        '/api/v1/settings/treasury',
        // Story 19.8 (AD-1, D-8): the composite save and the currency route.
        '/api/v1/settings',
        '/api/v1/settings/currency',
      ]),
    );
  });

  it('documents the optional settings PATCH blocks, the full notification snapshot and the admin permission', () => {
    type JsonSchema = { properties?: Record<string, JsonSchema>; required?: string[] };
    type Operation = { description?: string; security?: unknown; requestBody?: { content: Record<string, { schema: JsonSchema }> }; responses: Record<string, { content?: Record<string, { schema: JsonSchema }> }> };
    const patch = (doc.paths as Record<string, Record<string, Operation>>)['/api/v1/settings']?.['patch'];
    const blocks = ['airfield', 'cashCategories', 'club', 'currency', 'expiryTypes', 'membershipFee', 'metarStation', 'notifications', 'scheduling', 'smtp', 'treasury'];

    const request = patch?.requestBody?.content['application/json']?.schema;
    const response = patch?.responses['200']?.content?.['application/json']?.schema;
    expect(Object.keys(request?.properties ?? {}).sort()).toEqual(blocks);
    expect(Object.keys(response?.properties ?? {}).sort()).toEqual(blocks);
    expect(request?.required ?? []).toEqual([]);
    expect(response?.required).toContain('notifications');

    const keys = ['aircraftArchived', 'aircraftGrounded', 'bookingDenied', 'expiryDigest', 'expiryHolder', 'negativeBalance'];
    for (const schema of [request, response]) {
      const flags = schema?.properties?.notifications;
      expect(Object.keys(flags?.properties ?? {}).sort()).toEqual(keys);
      for (const key of keys) expect(flags?.properties?.[key]).toMatchObject({ type: 'boolean' });
      expect(flags).toMatchObject({ type: 'object', additionalProperties: false });
    }
    expect(request?.properties?.notifications).toHaveProperty('minProperties', 1);
    expect(request?.properties?.notifications.required ?? []).toEqual([]);
    expect(response?.properties?.notifications.required?.slice().sort()).toEqual(keys);
    expect(patch?.security).toEqual([{ cookieAuth: [] }]);
    expect(patch?.description).toContain('Requires `settings.manage`');
    expect(Object.keys(patch?.responses ?? {}).sort()).toEqual(['200', '401', '403', '409', '422', '500']);

    // Named components, same convention as every other registered request/response.
    const schemas = doc.components?.schemas as Record<string, JsonSchema> | undefined;
    expect(Object.keys(schemas?.['UpdateSettingsRequest']?.properties ?? {}).sort()).toEqual(blocks);
    expect(Object.keys(schemas?.['SettingsSnapshot']?.properties ?? {}).sort()).toEqual(blocks);
  });

  it('documents the protected Billing live view with its canonical snapshot and errors', () => {
    const operation = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown>; parameters?: Array<{ name: string }> }>>)['/api/v1/billing-view']?.['get'];
    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
    expect(operation?.parameters?.map((parameter) => parameter.name).sort()).toEqual([
      'bookType', 'categoryId', 'from', 'page', 'pageSize', 'personQuery', 'to', 'unattributed',
    ]);
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    expect(Object.keys(schemas?.['BillingLiveSnapshot']?.properties ?? {}).sort()).toEqual([
      'asOf', 'compensation', 'negativeBalances', 'summary', 'transactions',
    ]);
  });

  it('documents the authorized ledger endpoint, visible filters and fingerprint', () => {
    const operation = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown>; security?: unknown; parameters?: Array<{ name: string }> }>>)['/api/v1/billing-ledger']?.['get'];
    expect(operation?.security).toEqual([{ cookieAuth: [] }]);
    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
    expect(operation?.parameters?.map(parameter => parameter.name).sort()).toEqual([
      'bookType', 'categoryId', 'from', 'page', 'pageSize', 'personQuery', 'to', 'unattributed',
    ]);
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }>;
    expect(Object.keys(schemas.BillingLedgerPage?.properties ?? {}).sort()).toEqual(['fingerprint', 'items', 'page', 'pageSize', 'total']);
  });

  it('documents GET/PUT /api/v1/settings/currency — GET without a permission gate (401 only), PUT 401/403/422 (story 19.8, D-8)', () => {
    const currency = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)['/api/v1/settings/currency'];
    expect(Object.keys(currency?.['get']?.responses ?? {}).sort()).toEqual(['200', '401', '500']);
    expect(Object.keys(currency?.['put']?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
  });

  it('documents a cookie-based session security scheme', () => {
    const securitySchemes = doc.components?.securitySchemes as Record<string, { type: string; in?: string }> | undefined;
    expect(securitySchemes?.['cookieAuth']).toMatchObject({ type: 'apiKey', in: 'cookie' });
  });

  it('documents a bearer security scheme for the jobs route (story 6.3, AD-9)', () => {
    const securitySchemes = doc.components?.securitySchemes as Record<string, { type: string; scheme?: string }> | undefined;
    expect(securitySchemes?.['bearerAuth']).toMatchObject({ type: 'http', scheme: 'bearer' });
  });

  it('documents only 401/500 error responses on the jobs route (no session, no RBAC 403)', () => {
    const jobRoute = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)[
      '/api/v1/jobs/expiry-alerts'
    ]?.['post'];
    expect(Object.keys(jobRoute?.responses ?? {}).sort()).toEqual(['200', '401', '500']);
  });

  it('documents 201/401/403/409/422/500 error responses on the protected user-invite endpoint (story 12.13: list/get handlers removed, unused after the Piloti page took over)', () => {
    const createUser = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)['/api/v1/users']?.[
      'post'
    ];
    expect(Object.keys(createUser?.responses ?? {}).sort()).toEqual(['201', '401', '403', '409', '422', '500']);
  });

  it('documents 401/403/422/500 error responses on the expiry dashboard endpoint (story 6.4)', () => {
    const listExpiries = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)['/api/v1/expiries']?.[
      'get'
    ];
    expect(Object.keys(listExpiries?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
  });

  it('documents 401/403/404/409/422/500 error responses on the booking creation endpoint (story 7.1, AC 1/2/3)', () => {
    const createBooking = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)['/api/v1/bookings']?.[
      'post'
    ];
    expect(Object.keys(createBooking?.responses ?? {}).sort()).toEqual(['201', '401', '403', '404', '409', '422', '500']);
  });

  it('documents the CreateBookingResponse envelope { booking, warnings } on the 201 (story 7.4, AC 1/2)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    const createBookingResponse = schemas?.['CreateBookingResponse'];
    expect(createBookingResponse?.properties).toHaveProperty('booking');
    expect(createBookingResponse?.properties).toHaveProperty('warnings');
  });

  it('documents Booking.personId as nullable — null on a masked row, like personName (story 16.7, ops F6, AC 3)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, { type?: unknown }> }> | undefined;
    const booking = schemas?.['Booking']?.properties;
    expect(booking?.['personId']?.type).toEqual(['string', 'null']);
    expect(booking?.['personName']?.type).toEqual(['string', 'null']);
  });

  it('documents the optional composite rate block on CreateAircraftRequest (story 14.8, review F3)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    expect(schemas?.['CreateAircraftRequest']?.properties).toHaveProperty('rate');
  });

  describe('Student/pilot rates and exclusive profiles (story 19.3)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    const paths = doc.paths as Record<string, Record<string, { description?: string }>>;

    it('documents the two prices on the rate schemas, without the two old price columns (AC 7)', () => {
      for (const name of ['AircraftRate', 'CreateAircraftRateRequest']) {
        expect(schemas?.[name]?.properties, name).toHaveProperty('studentPriceCents');
        expect(schemas?.[name]?.properties, name).toHaveProperty('pilotPriceCents');
        expect(schemas?.[name]?.properties, name).not.toHaveProperty('priceCentsPerHour');
        expect(schemas?.[name]?.properties, name).not.toHaveProperty('dryHourlyRateCents');
      }
    });

    it('documents the composite rate block on UpdateAircraftRequest (AC 7, A17)', () => {
      expect(schemas?.['UpdateAircraftRequest']?.properties).toHaveProperty('rate');
    });

    it('keeps the rate history paths for API clients (AC 7-8, D-2)', () => {
      expect(paths['/api/v1/aircraft/{id}/rates']).toHaveProperty('get');
      expect(paths['/api/v1/aircraft/{id}/rates']).toHaveProperty('post');
      expect(paths['/api/v1/people/{id}/instructor-rates']).toHaveProperty('get');
      expect(paths['/api/v1/people/{id}/instructor-rates']).toHaveProperty('post');
    });

    it('documents the applied price category on the flight breakdown (AC 9)', () => {
      const flightList = schemas?.['FlightList']?.properties?.['items'] as
        | { items?: { properties?: { breakdown?: { properties?: Record<string, unknown> } } } }
        | undefined;
      expect(flightList?.items?.properties?.breakdown?.properties).toHaveProperty('aircraftPriceCategory');
    });

    it('documents the new 422 codes on the paths that raise them (AC 7, AC 15)', () => {
      for (const [path, method] of [
        ['/api/v1/aircraft/{id}/rates', 'post'],
        ['/api/v1/aircraft', 'post'],
        ['/api/v1/aircraft/{id}', 'patch'],
        ['/api/v1/people/{id}/instructor-rates', 'post'],
      ] as const) {
        expect(paths[path]?.[method]?.description, `${method} ${path}`).toContain('RATE_VALID_FROM_IN_PAST');
      }
      for (const path of ['/api/v1/people', '/api/v1/people/{id}/profiles/pilot', '/api/v1/people/{id}/profiles/student', '/api/v1/people/{id}/profiles/instructor']) {
        const method = path === '/api/v1/people' ? 'post' : 'put';
        expect(paths[path]?.[method]?.description, `${method} ${path}`).toContain('STUDENT_PROFILE_EXCLUSIVE');
      }
    });
  });

  describe('Future value date (story 16.6a, R-16-h)', () => {
    const paths = doc.paths as Record<string, Record<string, { description?: string }>>;

    it('documents the 422 EFFECTIVE_DATE_IN_FUTURE on the three routes that reach its two writers', () => {
      for (const path of ['/api/v1/people/{id}/account/top-ups', '/api/v1/cash-movements', '/api/v1/transactions']) {
        expect(paths[path]?.['post']?.description, `post ${path}`).toContain('EFFECTIVE_DATE_IN_FUTURE');
      }
    });
  });

  describe('Person composite save (story 19.4, AC 12)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    const patch = (doc.paths as Record<string, Record<string, { description?: string; responses: Record<string, { content?: Record<string, { schema?: unknown }> }> }>>)[
      '/api/v1/people/{id}'
    ]?.['patch'];

    it('documents the four optional blocks next to the anagrafica on UpdatePersonRequest', () => {
      for (const field of ['firstName', 'lastName', 'email', 'phone', 'address', 'profiles', 'expiries', 'payoutRateCents', 'instructorRate']) {
        expect(schemas?.['UpdatePersonRequest']?.properties, field).toHaveProperty(field);
      }
    });

    it('answers PersonDetail, with 401/403/404/409/422/500, and names the composite codes', () => {
      // Inlined like the GET's (the registry only `$ref`s request bodies): the three full profiles are what `PersonDetail` adds to `Person`.
      const body = patch?.responses?.['200']?.content?.['application/json']?.schema as { properties?: Record<string, unknown> } | undefined;
      for (const field of ['profiles', 'pilotProfile', 'studentProfile', 'instructorProfile']) {
        expect(body?.properties, field).toHaveProperty(field);
      }
      expect(Object.keys(patch?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '409', '422', '500']);
      for (const code of ['STUDENT_PROFILE_EXCLUSIVE', 'RATE_VALID_FROM_IN_PAST', 'SCOPE_MISMATCH', 'PERSON_ARCHIVED', 'INSTRUCTOR_PROFILE_INACTIVE', 'EXPIRY_CONFLICT']) {
        expect(patch?.description, code).toContain(code);
      }
    });
  });

  describe('Removed fields (story 19.2)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;

    it('documents no fiscalCode on the person schemas (AC 2)', () => {
      for (const name of ['Person', 'PersonDetail', 'CreatePersonRequest', 'UpdatePersonRequest']) {
        expect(schemas?.[name]?.properties, name).toBeDefined();
        expect(schemas?.[name]?.properties, name).not.toHaveProperty('fiscalCode');
      }
    });

    it('documents no seats/fuelType/based/notes/hourMeterMinutes on the aircraft schemas (AC 6, AC 11)', () => {
      for (const name of ['Aircraft', 'CreateAircraftRequest', 'UpdateAircraftRequest']) {
        expect(schemas?.[name]?.properties, name).toBeDefined();
        for (const field of ['seats', 'fuelType', 'based', 'notes', 'hourMeterMinutes']) {
          expect(schemas?.[name]?.properties, `${name}.${field}`).not.toHaveProperty(field);
        }
      }
    });

    it('documents no hourMeterStart/hourMeterEnd/notes on the flight schemas (AC 12, AC 18)', () => {
      // The flight DTO is not registered on its own: it is the `FlightList` item.
      const flightList = schemas?.['FlightList']?.properties?.['items'] as { items?: { properties?: Record<string, unknown> } } | undefined;
      const flightSchemas: Record<string, Record<string, unknown> | undefined> = {
        Flight: flightList?.items?.properties,
        RegisterFlightRequest: schemas?.['RegisterFlightRequest']?.properties,
      };
      for (const [name, properties] of Object.entries(flightSchemas)) {
        expect(properties, name).toHaveProperty('takeoffs');
        for (const field of ['hourMeterStart', 'hourMeterEnd', 'notes']) {
          expect(properties, `${name}.${field}`).not.toHaveProperty(field);
        }
      }
    });

    it('documents no hour-meter adjustment path nor schema (AC 10)', () => {
      expect(Object.keys(doc.paths ?? {})).not.toContain('/api/v1/aircraft/{id}/hour-meter-adjustments');
      expect(schemas).not.toHaveProperty('CreateHourMeterAdjustmentRequest');
      expect(schemas).not.toHaveProperty('HourMeterAdjustmentList');
    });
  });

  it('documents the shared requirements warning (story 19.9, AC 21): its components, the code on both flight writes, no motivo left', () => {
    const schemas = doc.components?.schemas as Record<string, { oneOf?: unknown[]; properties?: Record<string, unknown> }> | undefined;
    expect(schemas?.['RequirementFailure']?.oneOf).toHaveLength(5);
    expect(schemas?.['RequirementsNotMetDetails']?.properties).toHaveProperty('failures');

    const flightList = schemas?.['FlightList']?.properties?.['items'] as { items?: { properties?: Record<string, unknown> } } | undefined;
    expect(schemas?.['RegisterFlightRequest']?.properties).toHaveProperty('force');
    expect(schemas?.['RegisterFlightRequest']?.properties).not.toHaveProperty('forceReason');
    expect(flightList?.items?.properties).toHaveProperty('forcedAt');
    expect(flightList?.items?.properties).not.toHaveProperty('forceReason');

    const paths = doc.paths as Record<string, Record<string, { description?: string }>>;
    for (const operation of [paths['/api/v1/flights']?.['post'], paths['/api/v1/flights/{id}']?.['put']]) {
      expect(operation?.description).toContain('REQUIREMENTS_NOT_MET');
      expect(operation?.description).not.toMatch(/FLIGHT_BLOCKED_BY_EXPIRY|forceReason|flights\.forceExpiry/);
    }
  });

  it('review 19.9 F4: the 422 of both flight writes is the AD-8 envelope OR the REQUIREMENTS_NOT_MET one, whose details reference RequirementsNotMetDetails', () => {
    type Schema = { anyOf?: Schema[]; oneOf?: Schema[]; properties?: Record<string, Schema>; $ref?: string; enum?: unknown[]; const?: unknown };
    const paths = doc.paths as Record<string, Record<string, { responses: Record<string, { content?: Record<string, { schema: Schema }> }> }>>;
    for (const operation of [paths['/api/v1/flights']?.['post'], paths['/api/v1/flights/{id}']?.['put']]) {
      const schema = operation?.responses['422']?.content?.['application/json']?.schema;
      const variants = schema?.anyOf ?? schema?.oneOf ?? [];
      expect(variants).toHaveLength(2);
      const requirements = variants.find((variant) => variant.properties?.['error']?.properties?.['details']?.$ref !== undefined);
      expect(requirements?.properties?.['error']?.properties?.['details']?.$ref).toBe('#/components/schemas/RequirementsNotMetDetails');
      expect(JSON.stringify(requirements?.properties?.['error']?.properties?.['code'])).toContain('REQUIREMENTS_NOT_MET');
    }
    // Every other operation keeps the plain envelope.
    const deleteSchema = paths['/api/v1/flights/{id}']?.['delete']?.responses['409']?.content?.['application/json']?.schema;
    expect(deleteSchema?.anyOf ?? deleteSchema?.oneOf).toBeUndefined();
  });

  it('story 19.10 (AC 31): the three booking writes and the membership fee answer REQUIREMENTS_NOT_MET with the $ref, take `force`, and carry no retired deroga', () => {
    type Schema = { anyOf?: Schema[]; oneOf?: Schema[]; properties?: Record<string, Schema>; $ref?: string };
    type Operation = { description?: string; responses: Record<string, { content?: Record<string, { schema: Schema }> }>; requestBody?: { content?: Record<string, { schema: Schema }> } };
    const paths = doc.paths as Record<string, Record<string, Operation>>;
    const schemas = doc.components?.schemas as Record<string, Schema> | undefined;
    const operations = [
      paths['/api/v1/bookings']?.['post'],
      paths['/api/v1/bookings/{id}']?.['patch'],
      paths['/api/v1/bookings/{id}/transition']?.['post'],
      paths['/api/v1/people/{id}/membership-fee']?.['post'],
    ];
    for (const operation of operations) {
      expect(operation?.description).toContain('REQUIREMENTS_NOT_MET');
      expect(operation?.description).toContain('requirements.force');
      expect(operation?.description).not.toMatch(/EXPIRED_DOCUMENTS|forceReason|override|MEMBERSHIP_FEE_INSUFFICIENT_BALANCE|settings\.manage|TD 16\.3-a/);
      const variants = operation?.responses['422']?.content?.['application/json']?.schema?.anyOf ?? [];
      expect(variants.map((variant) => variant.properties?.['error']?.properties?.['details']?.$ref).filter(Boolean)).toEqual([
        '#/components/schemas/RequirementsNotMetDetails',
      ]);
      const body = operation?.requestBody?.content?.['application/json']?.schema;
      const bodyProperties = body?.$ref ? schemas?.[body.$ref.replace('#/components/schemas/', '')]?.properties : body?.properties;
      expect(bodyProperties).toHaveProperty('force');
      expect(bodyProperties).not.toHaveProperty('forceReason');
      expect(bodyProperties).not.toHaveProperty('override');
    }
  });

  it('documents blocksBooking on the ExpiryType schema (story 7.4)', () => {
    const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
    expect(schemas?.['ExpiryType']?.properties).toHaveProperty('blocksBooking');
    expect(schemas?.['CreateExpiryTypeRequest']?.properties).toHaveProperty('blocksBooking');
    expect(schemas?.['UpdateExpiryTypeRequest']?.properties).toHaveProperty('blocksBooking');
  });

  it('documents 401/403/422/500 error responses on the booking calendar endpoint (story 7.2, AC 1)', () => {
    const calendarBookings = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)[
      '/api/v1/bookings/calendar'
    ]?.['get'];
    expect(Object.keys(calendarBookings?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
  });

  it('documents 401/403/404/409/422/500 error responses on the booking edit endpoint (story 7.3, AC 1/2)', () => {
    const updateBooking = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)[
      '/api/v1/bookings/{id}'
    ]?.['patch'];
    expect(Object.keys(updateBooking?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '409', '422', '500']);
  });

  it('documents 401/403/404/409/422/500 error responses on the booking cancel endpoint (story 7.3, AC 1/2)', () => {
    const cancelBooking = (doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>)[
      '/api/v1/bookings/{id}/cancel'
    ]?.['post'];
    expect(Object.keys(cancelBooking?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '409', '422', '500']);
  });

  describe('PDF exports (story 10.2, FR-40)', () => {
    const paths = doc.paths as Record<string, Record<string, { responses: Record<string, unknown>; security?: unknown[] }>>;

    it('documents 200/401/403/404/422/500 on the account statement PDF route', () => {
      const route = paths['/api/v1/people/{id}/account/pdf']?.['get'];
      expect(Object.keys(route?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '422', '500']);
      expect(route?.responses?.['200']).toMatchObject({ content: { 'application/pdf': {} } });
    });

    it('documents 200/401/403/422/500 on the cash report, flights, expiries, and bookings PDF routes', () => {
      for (const path of [
        '/api/v1/cash-report/pdf',
        '/api/v1/flights/pdf',
        '/api/v1/expiries/pdf',
        '/api/v1/bookings/pdf',
      ] as const) {
        const route = paths[path]?.['get'];
        expect(Object.keys(route?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
      }
    });

    it('documents 200/401/500 GET (no permission gate) and 200/401/403/422/500 PUT on the airfield settings endpoint', () => {
      const get = paths['/api/v1/settings/airfield']?.['get'];
      const put = paths['/api/v1/settings/airfield']?.['put'];
      expect(Object.keys(get?.responses ?? {}).sort()).toEqual(['200', '401', '500']);
      expect(Object.keys(put?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
      expect(get?.security).toEqual([{ cookieAuth: [] }]);
    });

    it('documents the AirfieldBranding schema as name-only (story 13.8, AC 4 — logoDataUrl removed)', () => {
      const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
      expect(schemas?.['AirfieldBranding']?.properties).toHaveProperty('name');
      expect(schemas?.['AirfieldBranding']?.properties).not.toHaveProperty('logoDataUrl');
    });
  });

  describe('account statement period (story 19.11, AC 31)', () => {
    type Operation = { parameters?: Array<{ name: string; in: string }>; responses: Record<string, { content?: Record<string, { schema?: unknown }> }> };
    const paths = doc.paths as Record<string, Record<string, Operation>>;

    it('documents from/to as query parameters on BOTH the movements list and the PDF', () => {
      for (const path of ['/api/v1/people/{id}/account/movements', '/api/v1/people/{id}/account/pdf'] as const) {
        const names = (paths[path]?.['get']?.parameters ?? []).filter((parameter) => parameter.in === 'query').map((parameter) => parameter.name);
        expect(names).toEqual(expect.arrayContaining(['from', 'to']));
      }
    });

    it('documents the two balances and the period echo on the statement response, and the running balance on its items', () => {
      const schemas = (doc.components?.schemas ?? {}) as Record<string, { properties?: Record<string, { items?: unknown }>; required?: string[] }>;
      const statement = schemas['AccountStatement'];
      expect(Object.keys(statement?.properties ?? {})).toEqual(expect.arrayContaining(['from', 'to', 'openingBalanceCents', 'closingBalanceCents', 'items', 'total']));
      expect(statement?.required).toEqual(expect.arrayContaining(['openingBalanceCents', 'closingBalanceCents']));
      const item = JSON.stringify(statement?.properties?.['items']);
      expect(item).toContain('balanceAfterCents');
      expect(item).toContain('reversalOfEffectiveDate');
    });
  });

  describe('Unified ledger — bookType/unattributed query params (story Billing-2, AC 2/3)', () => {
    it('GET /api/v1/transactions documents the new bookType and unattributed query parameters, alongside the pre-existing movementType/categoryId', () => {
      const get = (doc.paths as Record<string, Record<string, { parameters?: Array<{ name?: string; in?: string }> }>>)['/api/v1/transactions']?.['get'];
      const names = (get?.parameters ?? []).filter((param) => param.in === 'query').map((param) => param.name);
      expect(names).toEqual(expect.arrayContaining(['bookType', 'unattributed', 'movementType', 'categoryId']));
    });
  });

  describe('Reclassify cash movement (story Billing-2, AC 3)', () => {
    it('documents PATCH /api/v1/cash-movements/{id} with a paymentMethod-only body and 401/403/404/409/422 responses', () => {
      const paths = doc.paths as Record<string, Record<string, { requestBody?: unknown; responses: Record<string, unknown> }>>;
      const patch = paths['/api/v1/cash-movements/{id}']?.['patch'];
      expect(patch).toBeDefined();
      expect(Object.keys(patch?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '409', '422', '500']);

      const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
      expect(schemas?.['ReclassifyCashMovement']?.properties).toEqual({ paymentMethod: expect.anything() });
    });
  });

  describe('Treasury opening balances (story Billing-1, AC 3)', () => {
    it('documents 200/401/403/422/500 PUT (no GET route this story) and the openingCashCents/openingBankCents/openingDate fields', () => {
      const paths = doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>;
      const put = paths['/api/v1/settings/treasury']?.['put'];
      expect(Object.keys(put?.responses ?? {}).sort()).toEqual(['200', '401', '403', '422', '500']);
      expect(paths['/api/v1/settings/treasury']?.['get']).toBeUndefined();

      const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
      expect(schemas?.['TreasurySettings']?.properties).toHaveProperty('openingCashCents');
      expect(schemas?.['TreasurySettings']?.properties).toHaveProperty('openingBankCents');
      expect(schemas?.['TreasurySettings']?.properties).toHaveProperty('openingDate');
    });
  });

  it('produces valid JSON (round-trips through JSON.stringify/parse)', () => {
    expect(() => JSON.parse(JSON.stringify(doc))).not.toThrow();
  });

  describe('Idempotency-Key header (story TD-2, AC 7)', () => {
    it('registers a reusable IdempotencyKey header component', () => {
      const parameters = doc.components?.parameters as Record<string, { name?: string; in?: string }> | undefined;
      expect(parameters?.['IdempotencyKey']).toMatchObject({ name: 'Idempotency-Key', in: 'header' });
    });

    it.each([
      ['/api/v1/people/{id}/account/top-ups', 'post'],
      ['/api/v1/people/{id}/account/adjustments', 'post'],
      ['/api/v1/flights', 'post'],
      ['/api/v1/cash-movements', 'post'],
    ] as const)('references the IdempotencyKey header on %s', (path, method) => {
      const route = (doc.paths as Record<string, Record<string, { parameters?: Array<{ $ref?: string }> }>>)[path]?.[method];
      const refs = (route?.parameters ?? []).map((param) => param.$ref);
      expect(refs).toContain('#/components/parameters/IdempotencyKey');
    });

    it.each([
      ['/api/v1/flights/{id}', 'put'],
      ['/api/v1/flights/{id}', 'delete'],
      ['/api/v1/cash-movements/{id}/reverse', 'post'],
    ] as const)('does NOT reference it on the already-idempotent endpoint %s %s (HTTP semantics or reversalOfId cover it)', (path, method) => {
      const route = (doc.paths as Record<string, Record<string, { parameters?: Array<{ $ref?: string }> }>>)[path]?.[method];
      const refs = (route?.parameters ?? []).map((param) => param.$ref);
      expect(refs).not.toContain('#/components/parameters/IdempotencyKey');
    });
  });

  it('no longer documents the removed AERIAL_WORK flight type anywhere (story 19.5, AC 3)', () => {
    expect(JSON.stringify(doc)).not.toContain('AERIAL_WORK');
  });

  describe('flight delete and edit in place (story 19.6, AC 18/32)', () => {
    const paths = doc.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>;

    it('documents PUT (200) and DELETE (204) on /api/v1/flights/{id}, with their error responses', () => {
      expect(Object.keys(paths['/api/v1/flights/{id}']?.['put']?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404', '409', '422', '500']);
      expect(Object.keys(paths['/api/v1/flights/{id}']?.['delete']?.responses ?? {}).sort()).toEqual(['204', '401', '403', '404', '409', '500']);
    });

    it('documents the two codes of review 19.6: 409 FLIGHT_MODIFIED_CONCURRENTLY on PUT, 422 ADJUSTMENT_ORIGINAL_NOT_ADJUSTABLE on the rettifica', () => {
      const described = paths as unknown as Record<string, Record<string, { description?: string }>>;
      expect(described['/api/v1/flights/{id}']?.['put']?.description).toContain('FLIGHT_MODIFIED_CONCURRENTLY');
      expect(described['/api/v1/people/{id}/account/adjustments']?.['post']?.description).toContain('ADJUSTMENT_ORIGINAL_NOT_ADJUSTABLE');
    });

    it('no longer documents the storno/correction paths, their schemas, the status filter nor the reversal type', () => {
      expect(Object.keys(paths)).not.toContain('/api/v1/flights/{id}/cancel');
      expect(Object.keys(paths)).not.toContain('/api/v1/flights/{id}/correct');
      const serialized = JSON.stringify(doc);
      for (const absent of ['CancelFlightRequest', 'CorrectFlightRequest', 'FLIGHT_CHARGE_REVERSAL', 'cancelReason', 'correctionOfId', 'correctedByFlightId']) {
        expect(serialized, absent).not.toContain(absent);
      }
      const listParams = (doc.paths as Record<string, Record<string, { parameters?: Array<{ name?: string }> }>>)['/api/v1/flights']?.['get']?.parameters ?? [];
      expect(listParams.map((param) => param.name)).not.toContain('status');
    });

    it('documents noCharge on the request body and on the flight DTO', () => {
      const schemas = doc.components?.schemas as Record<string, { properties?: Record<string, unknown> }> | undefined;
      expect(schemas?.['RegisterFlightRequest']?.properties).toHaveProperty('noCharge');
      const flightList = schemas?.['FlightList']?.properties?.['items'] as { items?: { properties?: Record<string, unknown> } } | undefined;
      expect(flightList?.items?.properties).toHaveProperty('noCharge');
    });
  });
});
