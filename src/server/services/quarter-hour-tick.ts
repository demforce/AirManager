import { prisma } from '@/server/db/prisma';
import { databaseNow } from './credential-mail.service';
import { DEFAULT_SCAN_MS, processMailAttempt, reserveMail } from './credential-mail-worker';
import { lockMailChannel } from './mail-transport-budget';
import { quarterHourTargetApproved, stageMatches, type QuarterHourTarget } from './quarter-hour-target';
import { runQuarterHourTasks, scheduledSlot } from './quarter-hour-work';

const SLOT_KEY = 'ops.schedule.slot';

/** Only a private scheduler binding supplies the observed Vercel identity and original event time. */
export async function runQuarterHourTick(target: QuarterHourTarget, scheduledAt: Date) {
  if (!stageMatches(target)) return { status: 'disabled' } as const;
  const status = await prisma.$transaction(async tx => {
    // Existing channel lock also serializes two invocations in the same slot.
    if (!await quarterHourTargetApproved(tx, target)) return 'disabled' as const;
    await lockMailChannel(tx);
    const slot = scheduledSlot(scheduledAt, await databaseNow(tx));
    if (slot === null) return 'stale' as const;
    const saved = await tx.appSetting.findUnique({ where: { key: SLOT_KEY }, select: { value: true } });
    if (saved && (!/^\d+$/.test(saved.value) || !Number.isSafeInteger(Number(saved.value)))) {
      throw new Error('Invalid scheduler checkpoint.');
    }
    if (saved && Number(saved.value) >= slot) return 'duplicate' as const;
    // A crash leaves the slot consumed. Later slots inspect durable per-message outcomes.
    await tx.appSetting.upsert({ where: { key: SLOT_KEY }, create: { key: SLOT_KEY, value: String(slot) },
      update: { value: String(slot) } });
    return 'ran' as const;
  });
  if (status !== 'ran') return { status };
  const jobs = await runQuarterHourTasks({
    // Operational SMTP is prohibited in this Preview. Do not even take reminder claims.
    retries: async limit => {
      let reservations = 0;
      for (; reservations < limit; reservations++) {
        const attempt = await reserveMail(false, DEFAULT_SCAN_MS, undefined, target);
        if (!attempt) break;
        await processMailAttempt(attempt, undefined, true, target);
      }
      return reservations;
    },
  });
  return { status, ...jobs };
}
