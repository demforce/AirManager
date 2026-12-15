'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { RegistryReferenceGate, RegistryReferenceRefresh } from '../registry-reference-refresh';
import { ScadenzeConsole, type ScadenzeConsoleProps } from './scadenze-console';

type Options = Pick<ScadenzeConsoleProps, 'personOptions' | 'typeOptions'>;
type Reference = { userId: string; version: string; options: Options };
const ReferenceContext = createContext<Reference | null>(null);

export function ScadenzeReference({ value, children }: { value: Reference; children: ReactNode }) {
  return <ReferenceContext.Provider value={value}>{children}</ReferenceContext.Provider>;
}

export function ScadenzeRegistry({ userId, referenceVersion, ...props }: Omit<ScadenzeConsoleProps, keyof Options> & { userId: string; referenceVersion: string }) {
  const reference = useContext(ReferenceContext);
  const t = useTranslations('ExpiriesPage');
  if (reference?.userId !== userId) return <RegistryReferenceRefresh />;
  const stale = reference.version !== referenceVersion;
  const { tierCounts } = props;
  return (
    <RegistryReferenceGate stale={stale} version={referenceVersion}>
      <main className="page fold-expiries">
      <div className="page-head">
        <div className="page-title-block">
          <h1 className="fold-duplicate-title">{t('title')}</h1>
          <div className="sub">{t('sub', { count: tierCounts.expired + tierCounts.within7 + tierCounts.within30 + tierCounts.within60 })}</div>
        </div>
      </div>
      <ScadenzeConsole {...props} {...reference.options} />
      </main>
    </RegistryReferenceGate>
  );
}
