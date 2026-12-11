import { apiRoute, errorEnvelope } from '@/lib/api/handler';
import { mailProbeMode, runPreviewMailProbe } from '@/server/services/preview-mail-probe';
import { readMailHealth, sendSmtpTestEmail } from '@/server/services/smtp-test-email.service';

export const GET = apiRoute({ handle: ({ actor }) => readMailHealth(actor) });
export const POST = apiRoute({
  sanitizeUnexpected: true,
  handle: async ({ actor, request }) => {
    if (mailProbeMode() === 'smtp') return sendSmtpTestEmail(actor);
    const result = await runPreviewMailProbe(actor, request);
    if (result.outcome === 'RATE_LIMITED') {
      return Response.json(errorEnvelope('PROBE_RATE_LIMITED', 'One manual test is allowed every 15 minutes.'), { status: 429 });
    }
    return result;
  },
});
