'use client';

import { useTranslations } from 'next-intl';
import { AccessSecurityControl, SmtpHealth } from '@/components/ui/mail-status';
import { useId, useState } from 'react';
import { Field, Input, Select } from '@/components/ui/field';
import type { SettingsDraft, SmtpSecurity } from '@/lib/settings-draft';

type SmtpValue = SettingsDraft['smtp'];

export type SmtpCardLabels = {
  title: string;
  sub: string;
  testEmail: string;
  testEmailSent: string;
  testEmailFailed: string;
  testEmailNoContact: string;
  /** Story 19.8 (D-9): why the test button waits — it sends through the SAVED configuration. */
  testEmailNeedsSave: string;
  host: string;
  port: string;
  security: string;
  securityOptions: Record<SmtpSecurity, string>;
  from: string;
  user: string;
  pass: string;
  passHint: string;
  passConfigured: string;
};

export type SmtpCardProps = {
  probeMode: 'smtp' | 'disabled' | 'manual';
  value: SmtpValue;
  onChange: (patch: Partial<SmtpValue>) => void;
  errors: Partial<Record<keyof SmtpValue, string>>;
  /** SMTP or the contact email have unsaved changes (`settings-draft.ts#testEmailBlocked`). */
  testEmailBlocked: boolean;
  labels: SmtpCardLabels;
};

const SECURITY_VALUES: readonly SmtpSecurity[] = ['NONE', 'STARTTLS', 'SSL_TLS'];

/**
 * "Email (SMTP)" section (story 12.11, AC 1/2) — settings-first mailer
 * config (`smtp-mail-sender.ts`), `pass` write-only (a blank field leaves the
 * stored password untouched). Controlled by the page's draft since story
 * 19.8. "Invia email di prova" stays an ACTION of its own (R-19-m, D-9):
 * `POST /api/v1/settings/smtp/test-email` sends through the SAVED mailer to
 * the SAVED contact email, so it is disabled — with the reason next to it —
 * while either has unsaved changes. It never touches the draft.
 */
export function SmtpCard({ value, onChange, errors, testEmailBlocked, labels, probeMode }: SmtpCardProps) {
  const [testSending, setTestSending] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const hintId = useId();
  const t = useTranslations('CredentialMail');
  const [refresh, setRefresh] = useState(0);
  const preview = useTranslations('SettingsPage.smtp.previewTest');
  const hint = probeMode === 'manual' ? preview('destination') : probeMode === 'disabled' ? preview('disabled')
    : testEmailBlocked ? labels.testEmailNeedsSave : null;
  const blocked = probeMode === 'disabled' || (probeMode === 'smtp' && testEmailBlocked);

  async function sendTestEmail(): Promise<void> {
    let headers: HeadersInit | undefined;
    if (probeMode === 'manual') {
      try {
        headers = { 'Idempotency-Key': globalThis.crypto.randomUUID() };
      } catch {
        setTestFeedback(preview('unavailable'));
        return;
      }
    }
    setTestSending(true);
    setTestFeedback(null);

    const response = await fetch('/api/v1/settings/smtp/test-email', {
      method: 'POST',
      headers,
    }).catch(() => null);
    if (probeMode === 'manual') {
      let feedback = preview('UNCERTAIN');
      if (response?.status === 429) feedback = preview('limited');
      else if (response && [401, 403, 422].includes(response.status)) feedback = preview('unavailable');
      else if (response?.ok) {
        const result = await response.json().catch(() => null);
        if (result?.outcome === 'ACCEPTED' || result?.outcome === 'REJECTED') feedback = preview(result.outcome);
      }
      setTestFeedback(feedback);
      setTestSending(false);
      return;
    }

    setTestSending(false);
    setRefresh(value => value + 1);

    if (response?.status === 422) {
      setTestFeedback(labels.testEmailNoContact);
      return;
    }
    if (response?.status === 409) {
      setTestFeedback(t('probeBusy'));
      return;
    }
    if (!response?.ok) {
      setTestFeedback(labels.testEmailFailed);
      return;
    }
    const body = (await response.json()) as { sent: boolean; outcome?: string };
    setTestFeedback(body.outcome ? t(body.outcome) : body.sent ? labels.testEmailSent : labels.testEmailFailed);
  }

  return (
    <div className="card settings-card" data-testid="smtp-settings-card">
      <div className="card-head">
        <div className="card-title">{labels.title}</div>
        <span className="card-sub">{labels.sub}</span>
        <div className="spacer" />
        <button
          type="button"
          className="btn"
          disabled={testSending || blocked}
          aria-describedby={hint ? hintId : undefined}
          onClick={() => void sendTestEmail()}
          data-testid="smtp-test-email-button"
        >
          {labels.testEmail}
        </button>
      </div>
      <div style={{ padding: '18px 20px' }}>
        {hint ? (
          <p id={hintId} className="fld-hint" data-testid="smtp-test-email-hint" style={{ marginBottom: 12 }}>
            {hint}
          </p>
        ) : null}
        {testFeedback ? (
          <p role="status" data-testid="smtp-test-email-feedback" style={{ marginBottom: 12, fontSize: 12.5, color: (testFeedback === preview('ACCEPTED') || testFeedback === t('ACCEPTED') || testFeedback === labels.testEmailSent) ? 'var(--ok)' : 'var(--bad)' }}>
            {testFeedback}
          </p>
        ) : null}

        <SmtpHealth refresh={refresh} />
        <AccessSecurityControl />
        <div className="form-grid">
          <Field label={labels.host} error={errors.host}>
            <Input
              value={value.host}
              onChange={(event) => onChange({ host: event.target.value })}
              aria-invalid={Boolean(errors.host)}
              maxLength={255}
              placeholder="smtp.example.com"
              data-testid="smtp-host-input"
            />
          </Field>
          <Field label={labels.port} error={errors.port}>
            <Input type="number" value={value.port} onChange={(event) => onChange({ port: event.target.value })} aria-invalid={Boolean(errors.port)} placeholder="587" data-testid="smtp-port-input" />
          </Field>
          <Field label={labels.security} error={errors.security}>
            <Select
              value={value.security}
              onChange={(event) => onChange({ security: event.target.value as SmtpSecurity })}
              aria-invalid={Boolean(errors.security)}
              data-testid="smtp-security-select"
            >
              {SECURITY_VALUES.map((security) => (
                <option key={security} value={security}>
                  {labels.securityOptions[security]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={labels.from} error={errors.from}>
            <Input
              value={value.from}
              onChange={(event) => onChange({ from: event.target.value })}
              aria-invalid={Boolean(errors.from)}
              maxLength={255}
              placeholder="Club Ops <ops@example.com>"
              data-testid="smtp-from-input"
            />
          </Field>
          <Field label={labels.user} error={errors.user}>
            <Input
              value={value.user}
              onChange={(event) => onChange({ user: event.target.value })}
              aria-invalid={Boolean(errors.user)}
              maxLength={255}
              autoComplete="off"
              data-testid="smtp-user-input"
            />
          </Field>
          <Field label={labels.pass} error={errors.pass}>
            <Input
              type="password"
              value={value.pass}
              onChange={(event) => onChange({ pass: event.target.value })}
              aria-invalid={Boolean(errors.pass)}
              maxLength={255}
              placeholder={value.hasPassword ? labels.passConfigured : '••••••••'}
              autoComplete="new-password"
              data-testid="smtp-pass-input"
            />
          </Field>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          {labels.passHint}
        </p>
      </div>
    </div>
  );
}
