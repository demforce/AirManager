import type { ReactNode } from 'react';
import { hasPermission } from '@/server/auth/rbac';
import { getLogbookReference } from '@/server/services/registry-reference.service';
import { getRegistryActor } from '../registry-actor';
import { LogbookReference } from './logbook-reference';

export default async function LogbookLayout({ children }: { children: ReactNode }) {
  const actor = await getRegistryActor();
  if (!actor || !hasPermission(actor, 'flights.manage')) return children;
  const reference = await getLogbookReference(actor);
  return <LogbookReference value={{ userId: actor.userId, ...reference }}>{children}</LogbookReference>;
}
