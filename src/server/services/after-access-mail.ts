import { resendAccessSelected } from '@/lib/resend-access.mjs';
import { after } from 'next/server';
import { emailAccessSelected } from '@/server/auth/email-access-mode';
import { attemptIssuedAccessMail } from './immediate-access-mail';

/** Return the web response independently of provider latency. Scheduling failure leaves the durable intent intact. */
export function scheduleIssuedAccessMail(id: string | undefined) {
  if (!emailAccessSelected() && !resendAccessSelected()) return;
  try { after(() => attemptIssuedAccessMail(id)); }
  catch { console.warn('email-access: post-response scheduling unavailable'); }
}
