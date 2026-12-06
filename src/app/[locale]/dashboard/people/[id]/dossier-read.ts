import { createHash } from 'node:crypto';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { redirect } from '@/i18n/navigation';
import { hasPermission } from '@/server/auth/rbac';
import { ForbiddenError, NotFoundError } from '@/server/services/errors';
import { listPersonExpiries } from '@/server/services/expiries.service';
import { listFlights } from '@/server/services/flights.service';
import { getPerson, getPersonUser } from '@/server/services/people.service';
import { getRegistryActor } from '../../registry-actor';

export function dossierReadError(error: unknown, locale: string): never {
  if (error instanceof NotFoundError) notFound();
  if (error instanceof ForbiddenError) return redirect({ href: '/dashboard', locale });
  throw error;
}

export const getDossierActor = cache(async (locale: string, id: string) => {
  const actor = await getRegistryActor();
  if (!actor) return redirect({ href: '/login', locale });
  if (!hasPermission(actor, 'people.read') && !(hasPermission(actor, 'self.read') && actor.personId === id)) {
    return redirect({ href: '/dashboard', locale });
  }
  return actor;
});

// The page checks current permissions and every value displayed in the dossier,
// including the editor's inputs. Only a changed digest requires new panel markup.
// React cache shares the first read with the segment layout in this request.
export const getDossier = cache(async (locale: string, id: string) => {
  const actor = await getDossierActor(locale, id);
  const manageFlights = hasPermission(actor, 'flights.manage');
  const showRecentFlights = manageFlights || (hasPermission(actor, 'self.read') && actor.personId === id);
  const [person, personUser, expiries, flightPage] = await Promise.all([
    getPerson(actor, id), hasPermission(actor, 'people.manage') ? getPersonUser(id) : null, listPersonExpiries(actor, id),
    showRecentFlights ? listFlights(actor, { page: 1, pageSize: 5, personId: manageFlights ? id : undefined }) : null,
  ]).catch(error => dossierReadError(error, locale));
  const recentFlights = (flightPage?.items ?? []).map(({ id, departureAirfield, arrivalAirfield, flightDate, minutes }) =>
    ({ id, departureAirfield, arrivalAirfield, flightDate, minutes }));
  const scope = createHash('sha256').update(JSON.stringify([id, actor.userId, actor.personId, [...actor.roles].sort()])).digest('hex');
  const version = createHash('sha256').update(JSON.stringify([person, personUser, expiries, recentFlights])).digest('hex');
  return { actor, person, personUser, expiries, recentFlights, showRecentFlights, scope, version };
});
