import { accessMailbox } from '@/server/auth/email-access-mode';

export type DispatchIssuedMail = (id: string | undefined) => Promise<void> | void;

/** Only called after the issuing transaction commits. The normal worker still owns retries. */
export async function attemptIssuedAccessMail(id: string | undefined) {
  if (!id || !accessMailbox()) return;
  try {
    const { reserveMail, processMailAttempt, DEFAULT_SCAN_MS } = await import('./credential-mail-worker');
    const attempt = await reserveMail(false, DEFAULT_SCAN_MS, id);
    if (attempt) await processMailAttempt(attempt, undefined, true);
  } catch {
    console.warn('email-access: immediate submission unavailable');
  }
}
