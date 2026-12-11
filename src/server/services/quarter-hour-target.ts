import { readResendAccessConfig } from '@/lib/resend-access.mjs';
import { assertDemoOperator } from '@/server/db/demo-operator-identity';
import type { Prisma } from '@/generated/prisma/client';

export type QuarterHourTarget = Readonly<{ projectId: string; deploymentId: string; origin: string }>;
type Tx = Prisma.TransactionClient;

export function stageMatches(target: QuarterHourTarget) {
  return process.env.AIRMANAGER_SCHEDULE_MODE === 'stage-retry'
    && Boolean(target.projectId && target.deploymentId && target.origin)
    && target.projectId === process.env.VERCEL_PROJECT_ID
    && target.deploymentId === process.env.VERCEL_DEPLOYMENT_ID
    && readResendAccessConfig()?.origin === target.origin;
}

/** Never create the operator's approval. A replacement waits for the current short DB fence. */
export async function quarterHourTargetApproved(tx: Tx, target: QuarterHourTarget) {
  if (!stageMatches(target)) return false;
  await assertDemoOperator(tx, 'airmanager_email_stage');
  const [row] = await tx.$queryRaw<{ value: string }[]>`SELECT value FROM "AppSetting"
    WHERE key = 'ops.schedule.target' FOR SHARE`;
  if (!row) return false;
  try {
    const pin: unknown = JSON.parse(row.value);
    return typeof pin === 'object' && pin !== null &&
      'projectId' in pin && pin.projectId === target.projectId &&
      'deploymentId' in pin && pin.deploymentId === target.deploymentId &&
      'origin' in pin && pin.origin === target.origin;
  } catch { return false; }
}
