import { DemoIdentityMismatch } from '@/server/db/demo-operator-identity';
import type { readResendAccessConfig } from '@/lib/resend-access.mjs';
import type { MailMessage } from './mail-sender';
import type { SmtpObservation } from './smtp-observation';

type Config = NonNullable<ReturnType<typeof readResendAccessConfig>>;
type Result = SmtpObservation;
const uncertain: Result = { outcome: 'UNCERTAIN', phase: 'FINAL', channel: false };

/** An attempt owns one rendered payload, one token and one idempotency key.
 * Only a definite rate-limit rejection can generate another automatic attempt. */
export async function submitResendAccess(config: Config, purpose: string, attemptId: string, message: MailMessage,
  eligible: () => Promise<boolean>, send: typeof fetch = fetch): Promise<Result> {
  if ((purpose !== 'LOGIN_LINK' && purpose !== 'VERIFY_EMAIL') || message.to !== config.to) {
    return { outcome: 'SUPPRESSED', phase: 'RECIPIENT', channel: false };
  }
  try {
    if (!await eligible()) return { outcome: 'SUPPRESSED', phase: 'RECIPIENT', channel: false };
  } catch (error) {
    return { outcome: error instanceof DemoIdentityMismatch ? 'SUPPRESSED' : 'TEMPORARY', phase: 'CONFIG', channel: false };
  }
  try {
    const response = await send('https://api.resend.com/emails', {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json', 'Idempotency-Key': attemptId },
      body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject,
        text: message.text, html: message.html }),
    });
    if (response.status === 200) {
      const result: unknown = await response.json();
      if (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string' && result.id.trim()) {
        return { outcome: 'ACCEPTED', phase: 'FINAL', channel: false };
      }
      return uncertain;
    }
    if (response.status === 429) {
      const result: unknown = await response.json();
      if (result && typeof result === 'object' && 'name' in result && result.name === 'rate_limit_exceeded') {
        const seconds = Number(response.headers.get('retry-after') ?? '0');
        // A retry after an unbounded or unparseable window needs an operator.
        if (Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 7 * 86_400) {
          return { outcome: 'TEMPORARY', phase: 'FINAL', channel: false, retryAfterMs: seconds * 1000 };
        }
      }
      return { outcome: 'PERMANENT', phase: 'FINAL', channel: false };
    }
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 409) {
      return { outcome: 'PERMANENT', phase: 'FINAL', channel: false };
    }
  } catch { /* A lost acknowledgement can follow acceptance. Never automatically replay. */ }
  return uncertain;
}
