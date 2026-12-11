'use server';

import { getSessionActor } from '@/server/auth/session';
import { requestProfilePassword, saveProfilePassword } from '@/server/services/profile-password';
import { scheduleIssuedAccessMail } from '@/server/services/after-access-mail';
import { headers } from 'next/headers';
import { formMailbox } from '@/lib/schemas/email-trial';
import { readResendAccessConfig } from '@/lib/resend-access.mjs';
import { accessLinksEnabled, emailTrialEnabled } from '@/server/auth/email-trial-policy';
import { submitAddressChange } from '@/server/services/account-email-change';
import { consumeTrialLink, loginRequestOrigin, requestEmailLogin } from '@/server/services/email-trial.service';

async function localRequest(accessLink = false) {
  if (!(accessLink ? accessLinksEnabled() : emailTrialEnabled())) return null;
  const h = await headers();
  const origin = readResendAccessConfig()?.origin ?? new URL(process.env.APP_URL!).origin;
  return h.get('origin') === origin ? h : null;
}

export async function requestLink(form: FormData): Promise<boolean> {
  const h = await localRequest(true);
  if (!h || !(form instanceof FormData)) return false;
  const email = formMailbox(form);
  if (!email) return false;
  const id = await requestEmailLogin(email, loginRequestOrigin(h));
  // Same public response for every valid mailbox. Provider latency is outside that response.
  scheduleIssuedAccessMail(id);
  return true;
}

export async function confirmReactivation(token: string): Promise<boolean> {
  const h = await localRequest();
  return Boolean(h && await consumeTrialLink('REACTIVATE_ACCOUNT', token, undefined, loginRequestOrigin(h)));
}

export async function confirmMailbox(token: string, newPassword?: string) {
  const h = await localRequest(true);
  const result = h && await consumeTrialLink('VERIFY_EMAIL', token, newPassword, loginRequestOrigin(h));
  if (result === 'passwordRequired') return result;
  return result ? 'verified' : 'invalid';
}

export async function proposeNewAddress(token: string, form: FormData): Promise<boolean> {
  const h = await localRequest();
  if (!h || !(form instanceof FormData)) return false;
  const email = formMailbox(form);
  return Boolean(email && await submitAddressChange('CHANGE_EMAIL_CURRENT', token, email, loginRequestOrigin(h)));
}

export async function confirmNewAddress(token: string): Promise<boolean> {
  const h = await localRequest();
  return Boolean(h && await submitAddressChange('CHANGE_EMAIL_NEW', token, undefined, loginRequestOrigin(h)));
}

// The action has no recipient or account argument. Its only principal is the current session.
export async function requestMyPasswordChange() {
  if (!await localRequest()) return false;
  try {
    const actor = await getSessionActor();
    if (!actor) return false;
    await requestProfilePassword(actor);
    return true;
  } catch { return false; }
}

export async function confirmMyPasswordChange(token: string, form: FormData) {
  const h = await localRequest();
  if (!h || !(form instanceof FormData) || form.getAll('password').length !== 1
    || form.getAll('confirmPassword').length !== 1) return 'invalid';
  try {
    return await saveProfilePassword(token, form.get('password'), form.get('confirmPassword'), loginRequestOrigin(h));
  } catch {
    console.error('email-trial: password change unavailable');
    return 'invalid';
  }
}
