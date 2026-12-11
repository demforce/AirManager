import { previewBuildProfile } from '@/lib/private-preview-profile.mjs';
import { EmailAccessForm } from '../email-access/form';
import { emailAccessSelected } from '@/server/auth/email-access-mode';
import { adminOutageAvailable } from '@/server/services/access-transport-health';
import { accessLinksEnabled } from '@/server/auth/email-trial-policy';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Icon } from '@/components/ui/icons';
import { Link, redirect } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getSessionActor } from '@/server/auth/session';
import { LoginForm } from './login-form';
import { AuthLanguageSwitch } from '../auth-language-switch';

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ callbackUrl?: string; access?: string }>;
};

/**
 * AirOps visual pass (story 12.1, AC 5) — card on `--bg`, brand mark,
 * `.fld`/`.input`/`.btn.primary`. Same fields, API call, redirect and
 * error copy as before (`auth.login.*` in `messages/*.json`, unchanged
 * content, only relocated from the old top-level `LoginPage` namespace).
 */
export default async function LoginPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { callbackUrl, access } = await searchParams;
  const emailStage = previewBuildProfile(process.env) === 'email-stage';
  const emailOnly = emailStage || emailAccessSelected();
  const emailUnavailable = emailStage && !accessLinksEnabled();
  const offerAdminPassword = !emailStage && (!emailOnly || await adminOutageAvailable());
  const adminPassword = access === 'admin' && offerAdminPassword;
  setRequestLocale(locale);

  // Already signed in — no reason to show the form again.
  const actor = await getSessionActor();
  if (actor) {
    redirect({ href: '/dashboard', locale });
  }

  const t = await getTranslations('auth.login');
  const tEmail = await getTranslations('auth.emailTrial');
  const safeCallbackUrl = callbackUrl && /^\/(?![/\\])/.test(callbackUrl) ? callbackUrl : undefined;

  return (
    <main
      className="auth-page"
      style={{
        display: 'flex',
        minHeight: '100vh',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '64px 24px',
        background: 'var(--bg)',
        color: 'var(--ink)',
      }}
    >
      <AuthLanguageSwitch locale={locale as AppLocale} pathname="/login" adminPassword={adminPassword} callbackUrl={safeCallbackUrl} />
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 28 }}>
          <div className="brand-mark">
            <Icon.logo />
          </div>
          <div className="brand-name" style={{ fontSize: 15 }}>
            AirManager
          </div>
        </div>

        <div className="card" style={{ padding: 28 }}>
          <div className="page-title-block" style={{ marginBottom: 20 }}>
            <div className="so-sub">{t('kicker')}</div>
            <h1>{t(adminPassword ? 'adminPassword' : 'title')}</h1>
            <div className="sub">{emailUnavailable ? tEmail('changeUnavailable') : emailOnly && !adminPassword ? tEmail('requestHelp') : t('description')}</div>
          </div>

          {!emailOnly && accessLinksEnabled() && !adminPassword && <p><Link href="/email-access">{t('trialLink')}</Link></p>}
          {emailOnly && !adminPassword && !emailUnavailable && <EmailAccessForm purpose="request" locale={locale} />}
          {(!emailOnly || adminPassword) && <LoginForm
            key={adminPassword ? 'admin-password' : 'credentials'}
            provider={adminPassword ? 'admin-password' : 'credentials'}
            callbackUrl={
              // Internal paths only: "//evil.com" and "/\evil.com" are
              // protocol-relative external URLs, not local paths.
              safeCallbackUrl
                ? safeCallbackUrl
                : `/${locale}/dashboard`
            }
            labels={{
              email: t('emailLabel'),
              password: t('passwordLabel'),
              submit: t('submit'),
              submitting: t('submitting'),
              errorGeneric: t('errorGeneric'),
              requiredField: t('requiredField'),
            }}
          />}

          {offerAdminPassword && <p style={{ marginTop: 20, textAlign: 'center' }}>
            <Link
              href={{ pathname: '/login', query: {
                ...(!adminPassword && { access: 'admin' }),
                ...(safeCallbackUrl && { callbackUrl: safeCallbackUrl }),
              } }}
              locale={locale as AppLocale}
            >
              {t(adminPassword ? 'standardLogin' : 'adminPassword')}
            </Link>
          </p>}
          {!emailOnly && <p style={{ marginTop: 20, textAlign: 'center', fontSize: 12.5 }}>
            <Link href="/forgot-password" locale={locale as AppLocale}>
              {t('forgotPassword')}
            </Link>
          </p>}
        </div>
      </div>
    </main>
  );
}
