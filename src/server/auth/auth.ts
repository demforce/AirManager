import { previewBuildProfile } from '@/lib/private-preview-profile.mjs';
import { accessCallbackAllowed } from '@/lib/resend-access.mjs';
import { accessLinksEnabled } from './email-trial-policy';
import { consumeTrialLink, loginRequestOrigin, trustedProxyIp } from '@/server/services/email-trial.service';
import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { extractClientIp } from '@/lib/api/client-ip';
import { authConfig } from './auth.config';
import { authorizeCredentials } from './authorize';
import { applyActiveRecheck } from './jwt-active-check';

const passwordProviders = [
  Credentials({
    credentials: {
      email: {},
      password: {},
    },
    // H1 (CWE-307): the Credentials provider's `authorize()` receives the
    // original `Request` as its second argument — extract the client IP
    // from it (`x-forwarded-for`, `client-ip.ts`) and
    // forward it to `authorizeCredentials` so the login throttle can
    // apply its per-IP dimension.
    authorize: (credentials, request) => authorizeCredentials(credentials, extractClientIp(request.headers.get('x-forwarded-for'))),
  }),
  Credentials({
    id: 'admin-password',
    name: 'Administrator password',
    credentials: { email: {}, password: {} },
    authorize: (credentials, request) => {
      return authorizeCredentials(credentials, trustedProxyIp(request.headers), 'admin-password');
    },
  }),
];

/**
 * Full Auth.js v5 instance (Node runtime — route handlers, server
 * components, server actions). Adds the Credentials provider on top of the
 * edge-safe `authConfig`.
 *
 * Deviation from the architecture spine's stack table (AD-10 mentions
 * `@auth/prisma-adapter`): the adapter is intentionally **not** installed.
 * With the Credentials provider + JWT session strategy, Auth.js never
 * persists Account/Session/VerificationToken rows — the adapter exists to
 * back OAuth account linking and database sessions, neither of which this
 * app uses. Omitting it avoids three permanently-empty OAuth tables. See
 * the Dev Agent Record for the full reasoning; revisit if a future story
 * adds an OAuth provider or moves to database sessions.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...(accessLinksEnabled() ? [Credentials({
      id: 'email-link', name: 'Email link', credentials: { token: {}, email: {}, newPassword: {}, confirmPassword: {} },
      authorize: async (credentials, request) => {
        if (!accessCallbackAllowed(request.headers.get('origin'))) return null;
        const setup = credentials.newPassword !== undefined || credentials.confirmPassword !== undefined
          ? { password: credentials.newPassword, confirmation: credentials.confirmPassword } : undefined;
        const user = await consumeTrialLink('LOGIN_LINK', credentials.token, credentials.email, loginRequestOrigin(request.headers), setup);
        return user ? { ...user, emailTrialLogin: true } : null;
      },
    })] : []),
    ...(previewBuildProfile(process.env) === 'email-stage' ? [] : passwordProviders),
  ],
  callbacks: {
    ...authConfig.callbacks,
    // Overrides the edge-safe `jwt` above: same sign-in field assignment,
    // plus the `isActive` DB recheck (AC 2) — Node runtime only, since this
    // instance (unlike `src/proxy.ts`'s `getToken` read) has Prisma available.
    async jwt(params) {
      const token = authConfig.callbacks.jwt(params);
      if (params.user) {
        // Fresh sign-in: authorizeCredentials() already required an active
        // user with a password — nothing to recheck yet.
        return token;
      }
      return applyActiveRecheck(token);
    },
  },
});
