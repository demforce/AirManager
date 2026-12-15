import { createHash } from 'node:crypto';
import { cache } from 'react';
import { Prisma, type AircraftStatus, type ExpiryTypeKind } from '@/generated/prisma/client';
import { PICKER_LIMIT } from '@/lib/picker';
import { authorize, type Actor } from '@/server/auth/rbac';
import { prisma } from '@/server/db/prisma';
import { AIRFIELD_NAME_KEY, DEFAULT_AIRFIELD_NAME } from './app-settings.service';

type PersonName = { id: string; firstName: string; lastName: string };
type AircraftName = { id: string; registration: string };
type LogbookOptions = {
  airfieldName: string;
  aircraftOptions: (AircraftName & { status: AircraftStatus; statusReason: string | null })[];
  aircraftFilterOptions: (AircraftName & { archived: boolean })[];
  personOptions: (PersonName & { profiles: { pilot: boolean; student: boolean } })[];
  instructorOptions: PersonName[];
};
type ExpiryOptions = {
  personOptions: PersonName[];
  typeOptions: { id: string; name: string; kind: ExpiryTypeKind }[];
};

// Sort both the bounded selection and its aggregate. The id breaks ties between
// homonyms; a different physical scan order must not invalidate unchanged options.
const byPerson = Prisma.sql`ORDER BY "lastName", "firstName", "id"`;
function pilotStudentOptions(withProfiles: boolean) {
  const profiles = withProfiles ? Prisma.sql`, jsonb_build_object('pilot', pilot."personId" IS NOT NULL, 'student', student."personId" IS NOT NULL) AS profiles` : Prisma.empty;
  return Prisma.sql`(SELECT COALESCE(jsonb_agg(opt ${byPerson}), '[]'::jsonb) FROM (
    SELECT p."id", p."firstName", p."lastName" ${profiles} FROM "Person" p
    LEFT JOIN "PilotProfile" pilot ON pilot."personId" = p."id" AND pilot."deactivatedAt" IS NULL
    LEFT JOIN "StudentProfile" student ON student."personId" = p."id" AND student."deactivatedAt" IS NULL
    WHERE p."archivedAt" IS NULL AND (pilot."personId" IS NOT NULL OR student."personId" IS NOT NULL)
    ORDER BY p."lastName", p."firstName", p."id" LIMIT ${PICKER_LIMIT + 1}
  ) opt)`;
}

function reference<T>(options: T) {
  return { options, version: createHash('sha256').update(JSON.stringify(options)).digest('hex') };
}

// React cache is limited to this server render, so layout and page share the
// first read. Later filter responses carry the digest alone. Every digest
// covers the actual visible fields, including membership in the bounded page.
export const getLogbookReference = cache(async (actor: Actor) => {
  authorize(actor, 'flights.manage');
  authorize(actor, 'aircraft.manage');
  authorize(actor, 'people.read');
  const [options] = await prisma.$queryRaw<LogbookOptions[]>`
    SELECT COALESCE((SELECT NULLIF("value", '') FROM "AppSetting" WHERE "key" = ${AIRFIELD_NAME_KEY}), ${DEFAULT_AIRFIELD_NAME}) AS "airfieldName",
      (SELECT COALESCE(jsonb_agg(opt ORDER BY "registration"), '[]'::jsonb) FROM (
        SELECT "id", "registration", "status", "statusReason" FROM "Aircraft"
        WHERE "archivedAt" IS NULL ORDER BY "registration" LIMIT ${PICKER_LIMIT + 1}
      ) opt) AS "aircraftOptions",
      (SELECT COALESCE(jsonb_agg(opt ORDER BY "registration"), '[]'::jsonb) FROM (
        SELECT "id", "registration", ("archivedAt" IS NOT NULL) AS "archived" FROM "Aircraft"
        ORDER BY "registration" LIMIT ${PICKER_LIMIT + 1}
      ) opt) AS "aircraftFilterOptions",
      ${pilotStudentOptions(true)} AS "personOptions",
      (SELECT COALESCE(jsonb_agg(opt ${byPerson}), '[]'::jsonb) FROM (
        SELECT p."id", p."firstName", p."lastName" FROM "Person" p
        JOIN "InstructorProfile" i ON i."personId" = p."id" AND i."deactivatedAt" IS NULL
        WHERE p."archivedAt" IS NULL ORDER BY p."lastName", p."firstName", p."id" LIMIT ${PICKER_LIMIT + 1}
      ) opt) AS "instructorOptions"`;
  return reference(options!);
});

export const getExpiryReference = cache(async (actor: Actor) => {
  authorize(actor, 'expiries.manage');
  authorize(actor, 'people.read');
  const [options] = await prisma.$queryRaw<ExpiryOptions[]>`
    SELECT ${pilotStudentOptions(false)} AS "personOptions",
      (SELECT COALESCE(jsonb_agg(opt ORDER BY "name"), '[]'::jsonb) FROM (
        SELECT "id", "name", "kind" FROM "ExpiryType" WHERE "isActive" ORDER BY "name" LIMIT 500
      ) opt) AS "typeOptions"`;
  return reference(options!);
});
