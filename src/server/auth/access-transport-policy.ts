import { constants } from 'node:os';
export type TransportObservation = 'healthy' | 'unavailable' | 'unknown';
type Sample = { target: string; at: number; since: number; status: TransportObservation };
const FRESH_MS = 90_000;
const CORROBORATION_MS = 5_000;

function isSample(data: unknown): data is Sample {
  if (!data || typeof data !== 'object') return false;
  const s = data as Partial<Sample>;
  return typeof s.target === 'string' && typeof s.at === 'number' && Number.isSafeInteger(s.at)
    && typeof s.since === 'number' && Number.isSafeInteger(s.since) && s.since <= s.at
    && (s.status === 'healthy' || s.status === 'unavailable' || s.status === 'unknown');
}

export function evaluateTransportSample(previous: unknown, target: string, at: number, status: TransportObservation, lastAccepted?: number): Sample {
  const continuing = status === 'unavailable' && isSample(previous) && previous.status === status
    && previous.target === target && previous.at <= at && at - previous.at < FRESH_MS
    && (lastAccepted === undefined || lastAccepted < previous.since);
  return { target, at, status, since: continuing ? previous.since : at };
}

export function fallbackAvailable(data: unknown, target: string, now: number): boolean {
  return isSample(data) && data.status === 'unavailable' && data.target === target
    && data.at <= now && now - data.at < FRESH_MS && data.at - data.since >= CORROBORATION_MS;
}

/** Only structured failures of the independent pre-envelope SMTP check are outage evidence. */
export function monitorSmtpFailure(err: unknown): TransportObservation {
  const e = err as { code?: string; errno?: string | number; command?: string; syscall?: string; responseCode?: number };
  return e?.command === 'CONN' && (e.responseCode === 421 || e.code === 'ECONNREFUSED' || e.errno === 'ECONNREFUSED'
    || (e.syscall === 'connect' && e.errno === -constants.errno.ECONNREFUSED)) ? 'unavailable' : 'unknown';
}
