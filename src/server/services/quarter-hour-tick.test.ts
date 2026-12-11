import { describe, expect, it, vi } from 'vitest';
import { runQuarterHourTasks, scheduledSlot } from './quarter-hour-work';

describe('quarter-hour work', () => {
  const at = new Date('2026-10-25T01:00:00Z');
  it('uses the original UTC slot, tolerating delivery jitter without replaying missed slots', () => {
    expect(scheduledSlot(at, new Date(+at + 15 * 60_000))).toBe(+at);
    expect(scheduledSlot(at, new Date(+at + 30 * 60_000))).toBeNull();
    expect(scheduledSlot(at, new Date(+at - 1))).toBeNull();
    expect(scheduledSlot(new Date(NaN), at)).toBeNull();
  });
  it('keeps independently bounded work moving after the other transport fails', async () => {
    const retries = vi.fn(async () => 2);
    const expiries = vi.fn(async () => { throw new Error('fixture'); });
    const result = await runQuarterHourTasks({ expiries, retries });
    expect(expiries).toHaveBeenCalledExactlyOnceWith(200);
    expect(retries).toHaveBeenCalledExactlyOnceWith(2);
    expect(result).toEqual({ expiry: { status: 'failed' }, retry: { status: 'ran', reservations: 2 } });
  });
  it('does not call the job if its transport has no authorization', async () => {
    expect(await runQuarterHourTasks({})).toEqual({
      expiry: { status: 'disabled' }, retry: { status: 'disabled' },
    });
  });
});
