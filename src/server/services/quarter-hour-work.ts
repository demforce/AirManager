import type { ExpiryAlertsJobResult } from './expiry-alerts.service';

const QUARTER = 15 * 60_000;
const MAX_EXPIRIES = 200;
const MAX_RETRIES = 2;

/** Use the scheduler's event time; refuse future events and backlog older than two ticks. */
export function scheduledSlot(scheduledAt: Date, now: Date) {
  const time = scheduledAt.getTime();
  if (!Number.isFinite(time) || time > +now || +now - time >= 2 * QUARTER) return null;
  return Math.floor(time / QUARTER) * QUARTER;
}

type Jobs = {
  expiries?: (limit: number) => Promise<ExpiryAlertsJobResult>;
  retries?: (limit: number) => Promise<number>;
};

function budget(value: number, ceiling: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > ceiling) throw new RangeError('Invalid schedule budget.');
  return value;
}

async function runIfAllowed<T>(job: ((limit: number) => Promise<T>) | undefined, limit: number) {
  if (!job || !limit) return { status: 'disabled' } as const;
  try {
    return { status: 'ran', result: await job(limit) } as const;
  } catch {
    return { status: 'failed' } as const;
  }
}

/** A transport enters the tick only if its caller can supply an authorized job.
 * All exception messages and record identities stay out of the scheduler receipt. */
export async function runQuarterHourTasks(jobs: Jobs, limits = { expiries: MAX_EXPIRIES, retries: MAX_RETRIES }) {
  const expiryBudget = budget(limits.expiries, MAX_EXPIRIES);
  const retryBudget = budget(limits.retries, MAX_RETRIES);
  const [expiry, retry] = await Promise.all([
    runIfAllowed(jobs.expiries, expiryBudget),
    runIfAllowed(jobs.retries, retryBudget),
  ]);
  return {
    expiry,
    retry: retry.status === 'ran' ? { status: 'ran' as const, reservations: retry.result } : retry,
  };
}
