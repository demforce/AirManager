'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { RegistryReferenceGate, RegistryReferenceRefresh } from '../../registry-reference-refresh';

type Reference = { scope: string; version: string; before: ReactNode; after: ReactNode };
const Context = createContext<Reference | null>(null);

export function DossierReference({ children, ...reference }: Reference & { children: ReactNode }) {
  return <Context.Provider value={reference}>{children}</Context.Provider>;
}

export function DossierView({ scope, version, children }: { scope: string; version: string; children: ReactNode }) {
  const reference = useContext(Context);
  if (reference?.scope !== scope) return <RegistryReferenceRefresh key={scope} />;
  return (
    <RegistryReferenceGate key={scope} stale={reference.version !== version} version={version}>
      <main className="page">{reference.before}{children}{reference.after}</main>
    </RegistryReferenceGate>
  );
}
