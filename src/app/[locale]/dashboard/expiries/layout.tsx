import type { ReactNode } from 'react';
import { hasPermission } from '@/server/auth/rbac';
import { getExpiryReference } from '@/server/services/registry-reference.service';
import { getRegistryActor } from '../registry-actor';
import { ScadenzeReference } from './scadenze-reference';

export default async function ExpiriesLayout({ children }: { children: ReactNode }) {
  const actor = await getRegistryActor();
  if (!actor || !hasPermission(actor, 'expiries.manage')) return children;
  const reference = await getExpiryReference(actor);
  return <ScadenzeReference value={{ userId: actor.userId, ...reference }}>{children}</ScadenzeReference>;
}
