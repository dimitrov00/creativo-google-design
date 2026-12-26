import { LogEvent } from '@creativo/domains/contracts/primitives';
import { NoticeEmailOutcome } from '@creativo/domains/notifications/components';
import type { Log } from '@creativo/domains/contracts/ports';
import type { NoticeEmailPorts } from '@creativo/domains/notifications/ports';
import { noticeEmailOf } from './notice-message.words';
import { isOff } from './web-push-sender.adapter';

/**
 * The `NoticeEmailPorts` bundle over Postmark's Email API
 * (`docs/designs/notifications.md` §4) — the APPOINTMENT notices' sender
 * identity, and nothing else's: its own Postmark server, its own server
 * token (`NOTICE_POSTMARK_TOKEN`) and its own from-address
 * (`NOTICE_EMAIL_FROM`), never the sign-in code's (owner rule, 2026-11-17:
 * a reminder sender is another server, token, address and adapter).
 *
 * One `POST https://api.postmarkapp.com/email` per notice, on the server's
 * transactional stream, opens and links untracked, the words of
 * `notice-message.words.ts` with one link into the app at the deployment's
 * origin (`APP_ORIGIN`). Postmark answers `ErrorCode: 0` on a send (a 2xx
 * whose body cannot be read counts as sent too) → SENT. Anything else —
 * a refusal, Postmark's own fault, no answer within
 * {@link SEND_TIMEOUT_MS} — → FAILED, one `notice.email_refused` line with
 * the HTTP status and Postmark's `ErrorCode`, never the address. Nothing
 * retries: the inbox and the push already carry the notice, and a second
 * e-mail is worse than none. A token, address or origin not configured
 * (empty, or `off`) → OFF, silently: notice e-mail is the owner's to
 * switch on.
 */

const POSTMARK_EMAIL_URL = 'https://api.postmarkapp.com/email';

/** The server's default transactional stream — never a broadcast stream. */
const MESSAGE_STREAM = 'outbound';

/** Postmark's tag for these messages, so its activity view can filter them. */
const MESSAGE_TAG = 'appointment-notice';

/** How long a send may take before it counts as failed. */
export const SEND_TIMEOUT_MS = 8_000;

export type PostmarkNoticeSenderConfig = {
  /** The notice server's token, read at each send (`NOTICE_POSTMARK_TOKEN`). */
  readonly serverToken: () => string;
  /** The sending address, «Creativo <visits@…>» (`NOTICE_EMAIL_FROM`). */
  readonly fromAddress: () => string;
  /** The app's origin, `https://…` without a trailing slash (`APP_ORIGIN`). */
  readonly appOrigin: () => string;
  /** The HTTP client — the runtime's `fetch`; a spec hands its own. */
  readonly post: typeof fetch;
  readonly log: Log;
};

/** Postmark's `ErrorCode`, or `null` when the body says none. */
async function providerErrorCodeOf(response: Response): Promise<number | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null) return null;
    const code = (body as { readonly ErrorCode?: unknown }).ErrorCode;
    return typeof code === 'number' ? code : null;
  } catch {
    return null;
  }
}

export const postmarkNoticeSender = (
  config: PostmarkNoticeSenderConfig,
): NoticeEmailPorts => ({
  sendNoticeEmail: async (to, notification) => {
    const token = config.serverToken().trim();
    const from = config.fromAddress().trim();
    const origin = config.appOrigin().trim().replace(/\/+$/, '');
    if (isOff(token) || isOff(from) || isOff(origin)) {
      return NoticeEmailOutcome.Off;
    }
    const refused = (
      httpStatus: number | null,
      providerErrorCode: number | null,
    ): NoticeEmailOutcome => {
      config.log('warn', LogEvent.NoticeEmailRefused, {
        httpStatus,
        providerErrorCode,
        notificationTopic: notification.notificationTopic,
      });
      return NoticeEmailOutcome.Failed;
    };

    const email = noticeEmailOf(notification, origin);
    let response: Response;
    try {
      response = await config.post(POSTMARK_EMAIL_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Postmark-Server-Token': token,
        },
        body: JSON.stringify({
          From: from,
          To: to,
          Subject: email.subject,
          TextBody: email.textBody,
          HtmlBody: email.htmlBody,
          Tag: MESSAGE_TAG,
          MessageStream: MESSAGE_STREAM,
          TrackOpens: false,
          TrackLinks: 'None',
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch {
      return refused(null, null);
    }
    const providerErrorCode = await providerErrorCodeOf(response);
    if (
      response.ok &&
      (providerErrorCode === null || providerErrorCode === 0)
    ) {
      return NoticeEmailOutcome.Sent;
    }
    return refused(response.status, providerErrorCode);
  },
});

/** The emulator's sender: the e-mail goes to the log, as the sign-in code does. */
export const consoleNoticeEmail = (log: Log): NoticeEmailPorts => ({
  sendNoticeEmail: async (_to, notification) => {
    const email = noticeEmailOf(notification, 'http://localhost:4200');
    log('info', LogEvent.NoticeDelivered, {
      channel: 'console-email',
      subject: email.subject,
    });
    return NoticeEmailOutcome.Off;
  },
});
