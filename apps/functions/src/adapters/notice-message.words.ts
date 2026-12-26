import {
  LocalDate,
  Locale,
  type MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import {
  NoticeLink,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';

/**
 * The words of a notice outside the app — a push notification and a
 * notice e-mail (`docs/designs/notifications.md` §4). The inbox words the
 * same notice from i18n (`notifications.topic.<TOPIC>`); these say the same
 * thing, pinned in both languages by the spec beside this file.
 *
 * Facts only, never a name: what reaches a lock screen or a counter
 * tablet's shade is the kind of change and the visit's day and time. Pure:
 * the notice and a language in, strings out; formatters cached per locale.
 */

/** What a push notification shows, and where its tap leads (app-relative; `null`: nowhere). */
export type NoticeMessage = {
  readonly title: string;
  readonly body: string;
  readonly href: string | null;
};

/** The three bodies of one notice e-mail, as the provider's send call names them. */
export type NoticeEmail = {
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string;
};

const BRAND = 'Creativo';

/** The BCP-47 tag each language formats in — the web's own table (`intl-locale.ts`). */
const INTL_LOCALE: Readonly<Record<Locale, string>> = {
  [Locale.Bg]: 'bg-BG',
  [Locale.En]: 'en-GB',
};

const MS_PER_DAY = 86_400_000;

const dayFormats = new Map<Locale, Intl.DateTimeFormat>();

/** «вт, 17 декември» / «Tue 17 December» — the inbox's own day form. */
function dayOf(localDate: LocalDate, locale: Locale): string {
  let format = dayFormats.get(locale);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    dayFormats.set(locale, format);
  }
  return format.format(LocalDate.toEpochDay(localDate) * MS_PER_DAY);
}

/** «14:00» — the shop's wall clock, 24-hour in both languages. */
function timeOf(minute: MinuteOfDay): string {
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** «вт, 17 декември · 14:00». */
function whenOf(
  localDate: LocalDate,
  startMinutes: MinuteOfDay,
  locale: Locale,
): string {
  return `${dayOf(localDate, locale)} · ${timeOf(startMinutes)}`;
}

/** A word in the reader's language. */
type Words = { readonly bg: string; readonly en: string };

const TITLES: Readonly<
  Record<Exclude<NotificationTopic, 'ANNOUNCEMENT'>, Words>
> = {
  [NotificationTopic.AppointmentReminder]: {
    bg: 'Напомняне за часа ти',
    en: 'Reminder: your visit',
  },
  [NotificationTopic.AppointmentBooked]: {
    bg: 'Записахме ти час',
    en: "You're booked in",
  },
  [NotificationTopic.AppointmentChanged]: {
    bg: 'Часът ти е променен',
    en: 'Your visit has changed',
  },
  [NotificationTopic.AppointmentCancelled]: {
    bg: 'Часът ти е отменен',
    en: 'Your visit was cancelled',
  },
  [NotificationTopic.ChairBooked]: { bg: 'Нов час', en: 'New booking' },
  [NotificationTopic.ChairMoved]: {
    bg: 'Преместен час',
    en: 'A visit was moved',
  },
  [NotificationTopic.ChairCancelled]: {
    bg: 'Отменен час',
    en: 'A visit was cancelled',
  },
  [NotificationTopic.ChairReleased]: {
    bg: 'Час мина при друг бръснар',
    en: 'A visit went to another barber',
  },
  [NotificationTopic.WaitlistJoined]: {
    en: 'New waitlist request',
    bg: 'Нова заявка за изчакване',
  },
  [NotificationTopic.WaitlistMatch]: {
    bg: 'Освободи се час',
    en: 'A time opened up',
  },
  [NotificationTopic.RewardGranted]: {
    bg: 'Имаш нова награда',
    en: "You've got a new reward",
  },
};

const BOOKED_ONLINE: Words = { bg: 'записан онлайн', en: 'booked online' };
const BOOKED_BY_TEAM: Words = {
  bg: 'записан от екипа',
  en: 'added by the team',
};
const TIME_FREE: Words = { bg: 'часът е свободен', en: 'the time is free' };
const SEE_REWARD: Words = {
  bg: 'Виж я в профила си',
  en: 'See it in your account',
};

/** The body of a notice — its visit's day and time, and what is particular to it. */
function bodyOf(notification: InboxNotification, locale: Locale): string {
  switch (notification.notificationTopic) {
    case NotificationTopic.AppointmentReminder:
    case NotificationTopic.AppointmentBooked:
    case NotificationTopic.AppointmentChanged:
    case NotificationTopic.AppointmentCancelled:
    case NotificationTopic.ChairReleased:
    case NotificationTopic.WaitlistMatch:
      return whenOf(notification.localDate, notification.startMinutes, locale);
    case NotificationTopic.WaitlistJoined:
      return dayOf(notification.localDate, locale);
    case NotificationTopic.ChairBooked: {
      const when = whenOf(
        notification.localDate,
        notification.startMinutes,
        locale,
      );
      if (notification.placement === null) return when;
      const how = Placement.isSelf(notification.placement)
        ? BOOKED_ONLINE
        : BOOKED_BY_TEAM;
      return `${when} · ${how[locale]}`;
    }
    case NotificationTopic.ChairMoved: {
      // One day: «вт, 17 декември · 14:00 → 16:00»; two: both whole.
      if (notification.movedFromLocalDate === notification.localDate) {
        return `${dayOf(notification.localDate, locale)} · ${timeOf(
          notification.movedFromStartMinutes,
        )} → ${timeOf(notification.startMinutes)}`;
      }
      return `${whenOf(
        notification.movedFromLocalDate,
        notification.movedFromStartMinutes,
        locale,
      )} → ${whenOf(notification.localDate, notification.startMinutes, locale)}`;
    }
    case NotificationTopic.ChairCancelled:
      return `${whenOf(
        notification.localDate,
        notification.startMinutes,
        locale,
      )} — ${TIME_FREE[locale]}`;
    case NotificationTopic.RewardGranted:
      return SEE_REWARD[locale];
    case NotificationTopic.Announcement:
      return notification.announcementBody?.[locale] ?? '';
  }
}

/** A push notification's words in the device's language, and its tap's link. */
export function noticeMessageOf(
  notification: InboxNotification,
  locale: Locale,
): NoticeMessage {
  const link = NoticeLink.of(notification);
  return {
    title:
      notification.notificationTopic === NotificationTopic.Announcement
        ? notification.announcementTitle[locale]
        : TITLES[notification.notificationTopic][locale],
    body: bodyOf(notification, locale),
    href: link === null ? null : NoticeLink.href(link),
  };
}

const HTML_ESCAPES: ReadonlyMap<string, string> = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES.get(char) ?? char);
}

/**
 * A client's notice by e-mail — Bulgarian, the deployment's language (an
 * account stores none yet), with one link into the app at `appOrigin`
 * (`https://…`, no trailing slash). The subject carries the news and the
 * visit, so a phone's mail preview says it whole.
 */
export function noticeEmailOf(
  notification: InboxNotification,
  appOrigin: string,
): NoticeEmail {
  const message = noticeMessageOf(notification, Locale.Bg);
  const url = message.href === null ? appOrigin : `${appOrigin}${message.href}`;
  const open = `Отвори в ${BRAND}`;
  const why = `Получаваш това писмо, защото имаш час в ${BRAND}.`;
  const subject = `${message.title} · ${message.body}`;
  const textBody = [
    message.title,
    message.body,
    '',
    `${open}: ${url}`,
    '',
    '—',
    why,
  ].join('\n');
  const htmlBody = [
    '<!doctype html>',
    '<html lang="bg"><body style="margin:0;padding:24px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;color:#1d1d1f;background:#ffffff">',
    `<p style="margin:0 0 4px;font-size:20px;font-weight:600">${escapeHtml(message.title)}</p>`,
    `<p style="margin:0 0 24px;font-size:16px;color:#3c3c43">${escapeHtml(message.body)}</p>`,
    `<p style="margin:0 0 32px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#1d1d1f;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(open)}</a></p>`,
    `<p style="margin:0;font-size:13px;color:#8a8a8e">${escapeHtml(why)}</p>`,
    '</body></html>',
  ].join('');
  return { subject, textBody, htmlBody };
}
