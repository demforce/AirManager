import { privatePreviewOrigin } from './private-demo.mjs';
import { resendAccessSelected, stageRuntimeReady } from './private-preview-profile.mjs';
export { resendAccessSelected };

export function resendDemoIdentity(vars) {
  const to = vars.AIRMANAGER_DEMO_MAIL_TO;
  const key = vars.AIRMANAGER_DEMO_RESEND_API_KEY;
  if (!to || to !== to.trim() || to.length > 64 + '@gmail.com'.length
    || !/^[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+[a-z0-9._+-]+)?@gmail\.com$/.test(to)
    || !key || key !== key.trim() || !/^re_[A-Za-z0-9_-]+$/.test(key)) return null;
  return { to, key };
}

// Auth.js passes through the browser's Origin on the email-link credentials POST.
export function accessCallbackAllowed(origin, vars = process.env) {
  if (!resendAccessSelected(vars)) return true;
  const config = readResendAccessConfig(vars);
  return Boolean(config && origin === config.origin);
}

export function readResendAccessConfig(vars = process.env) {
  if (vars.AIRMANAGER_DEMO_ACCESS_TRANSPORT !== 'resend-staging' || !stageRuntimeReady(vars)) return null;
  const origin = privatePreviewOrigin(vars);
  const identity = resendDemoIdentity(vars);
  const domain = vars.AIRMANAGER_EMAIL_STAGE_SENDER_DOMAIN;
  if (!domain || domain.length > 253 || domain !== domain.trim() ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return null;
  const from = 'AirManager <no-reply@' + domain + '>';
  return origin && origin === 'https://' + vars.VERCEL_URL && identity ? { ...identity, origin, from } : null;
}
