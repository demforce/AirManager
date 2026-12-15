import { stagedAccount } from './staged-enrollment';
import { readResendAccessConfig, resendAccessSelected } from '@/lib/resend-access.mjs';
import { isHostedDemo, privateDemoMailDisabled } from '@/lib/private-demo.mjs';
import { singleMailbox } from '@/lib/schemas/email-trial';
import { credentialEligible, emailTrialEnabled } from './email-trial-policy';

// The selected mode never reopens ordinary passwords when a prerequisite is missing.
export function emailAccessSelected() {
  const value = process.env.AIRMANAGER_EMAIL_ACCESS;
  return value !== undefined && value !== '0';
}

function labRecipients(): string[] {
  if (process.env.AIRMANAGER_EMAIL_ACCESS !== '1' || isHostedDemo(process.env) || privateDemoMailDisabled() || !emailTrialEnabled()) return [];
  const extra = process.env.AIRMANAGER_ACCESS_TEST_MAILBOXES;
  const values = [process.env.AIRMANAGER_ACCESS_MAILBOX, ...(extra === undefined ? [] : extra.split(','))];
  if (!values.every((v): v is string => typeof v === 'string' && v.endsWith('.invalid') && singleMailbox.safeParse(v).data === v)) return [];
  return values;
}

export function accessMailbox() { return resendAccessSelected() ? readResendAccessConfig()?.to ?? null : labRecipients()[0] ?? null; }
export function accessRecipientAllowed(email: string) {
  return resendAccessSelected() ? readResendAccessConfig()?.to === email : labRecipients().includes(email);
}

export function canResendVerificationInvite(user: Parameters<typeof credentialEligible>[0] & { credentialMail?: { id: string }[] }) {
  return (!resendAccessSelected() || stagedAccount(user)) && credentialEligible(user, 'VERIFY_EMAIL') && (!emailAccessSelected() || accessRecipientAllowed(user.email));
}

export function immediatePurpose(purpose: string) {
  return purpose === 'VERIFY_EMAIL' || purpose === 'LOGIN_LINK';
}
