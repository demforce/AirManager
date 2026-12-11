'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { RegistryReferenceGate, RegistryReferenceRefresh } from '../registry-reference-refresh';
import { LogbookConsole, type LogbookConsoleProps } from './logbook-console';

type Options = Pick<LogbookConsoleProps, 'airfieldName' | 'aircraftOptions' | 'aircraftFilterOptions' | 'personOptions' | 'instructorOptions'>;
type Reference = { userId: string; options: Options; version: string };
const ReferenceContext = createContext<Reference | null>(null);
const personal: Options = { airfieldName: '', aircraftOptions: [], aircraftFilterOptions: [], personOptions: [], instructorOptions: [] };

export function LogbookReference({ value, children }: { value: Reference; children: ReactNode }) {
  return <ReferenceContext.Provider value={value}>{children}</ReferenceContext.Provider>;
}

export function LogbookView({ userId, referenceVersion, selectedAircraft, ...props }: Omit<LogbookConsoleProps, keyof Options> & {
  userId: string; referenceVersion?: string; selectedAircraft?: Options['aircraftFilterOptions'][number];
}) {
  const reference = useContext(ReferenceContext);
  if (props.canManage && reference?.userId !== userId) return <RegistryReferenceRefresh />;
  const stale = props.canManage && reference?.version !== referenceVersion;
  const options = props.canManage && reference ? reference.options : personal;
  const known = options.aircraftFilterOptions;
  let aircraftFilterOptions = known;
  if (selectedAircraft) {
    aircraftFilterOptions = known.some(option => option.id === selectedAircraft.id)
      ? known.map(option => option.id === selectedAircraft.id ? selectedAircraft : option)
      : [...known, selectedAircraft];
  }
  return (
    <RegistryReferenceGate stale={stale} version={referenceVersion}>
      <LogbookConsole {...props} {...options} aircraftFilterOptions={aircraftFilterOptions} />
    </RegistryReferenceGate>
  );
}
