import { LocalizedText } from '@creativo/domains/catalog/components';
import {
  NoticeLink,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import type {
  LocalDate,
  MinuteOfDay,
  NotificationId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  intlLocaleOf,
  localeFor,
  relativeTime,
} from '@creativo/infrastructure/i18n';
import { formatWallClock } from '@creativo/ui/foundations/formatting';
import {
  type InboxRouteVm,
  type InboxRowVm,
  notificationGlyphs,
} from './inbox.vm';

/*
 * THE INBOX'S WORDS (OR-19, Law 10) — one notification in, the row it
 * prints out. It decides nothing: which notifications exist is the read's
 * (the newest 50, newest first), which ones are unread is
 * `NotificationSystem.unreadIds`' (snapshotted by the page on entry, handed
 * in as `unread`). It words each topic — an exhaustive switch over
 * `notificationTopic`, so a new topic breaks the build until it has words —
 * and prints each row's link as `NoticeLink` builds it from the payload's
 * ids: the one link a push and an e-mail of the same notice open too.
 *
 * A visit's time is the SHOP's wall clock, printed as stored
 * (`formatWallClock`, no zone: Law 7.2); the row's age is real elapsed time
 * since the message was sent (`relativeTime`, T2), against the `now` the
 * page read once.
 */

/** The day a visit falls on — «пт, 2 октомври» / «Fri 2 October». */
const DAY_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
};

/** The minute it starts at — «10:00». */
const TIME_FORMAT: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
};

/**
 * How the host's catalogue answers — Transloco's `translate` in the active
 * language, or anything shaped like it (a spec's own map).
 */
export type InboxTranslate = (
  key: string,
  params?: Readonly<Record<string, string | number>>,
) => string;

/** What the inbox's rows are worded from. */
export type InboxInput = {
  /** The inbox as read — the newest first. */
  readonly notifications: readonly InboxNotification[];
  /** The ids drawn as unread: the page's entry snapshot (`NotificationSystem.unreadIds`). */
  readonly unread: ReadonlySet<NotificationId>;
  /** The instant the page read once — what each row's age is measured to. */
  readonly nowUtcMs: UtcEpochMs;
  /** The active UI language (`bg` | `en`; anything else reads as `bg`). */
  readonly lang: string;
  readonly translate: InboxTranslate;
};

/** Every notification's row, in the read's order. */
export function inboxRowsOf(input: InboxInput): readonly InboxRowVm[] {
  const rows: InboxRowVm[] = [];
  for (const notification of input.notifications) {
    rows.push(inboxRowOf(notification, input));
  }
  return rows;
}

/** One notification's row: its topic's glyph and words, its age, its dot, its link. */
export function inboxRowOf(
  notification: InboxNotification,
  input: InboxInput,
): InboxRowVm {
  const locale = intlLocaleOf(input.lang);
  const age = relativeTime(
    notification.sentAtUtcMs,
    input.nowUtcMs,
    locale,
    'short',
  );
  const unread = input.unread.has(notification.id);
  return {
    id: notification.id,
    topic: notification.notificationTopic,
    glyph: notificationGlyphs[notification.notificationTopic],
    ...topicWordsOf(notification, input),
    route: routeOf(notification),
    age,
    // The dot is a shape a screen reader never sees: its word, then the age.
    meta: unread ? `${input.translate('notifications.unread')}, ${age}` : age,
    unread,
  };
}

/** A row's words — what its topic says. */
type TopicWords = {
  readonly title: string;
  readonly detail: string | null;
  readonly label: string;
};

/**
 * Where a row leads — `NoticeLink`'s path and query, as the template binds
 * them; `null` for a notice that only says something.
 */
function routeOf(notification: InboxNotification): InboxRouteVm | null {
  const link = NoticeLink.of(notification);
  if (link === null) return null;
  const pairs = NoticeLink.queryPairs(link);
  return {
    path: link.noticePath,
    query: pairs.length === 0 ? null : Object.fromEntries(pairs),
  };
}

/**
 * The topic's words (`notifications.topic.<TOPIC>.*`, bg + en). Exhaustive:
 * every `NotificationTopic` member returns here.
 */
function topicWordsOf(
  notification: InboxNotification,
  input: InboxInput,
): TopicWords {
  const t = input.translate;
  const key = `notifications.topic.${notification.notificationTopic}`;
  switch (notification.notificationTopic) {
    case NotificationTopic.AppointmentReminder:
    case NotificationTopic.AppointmentBooked:
    case NotificationTopic.AppointmentChanged:
    case NotificationTopic.AppointmentCancelled:
    case NotificationTopic.ChairReleased:
    case NotificationTopic.ChairCancelled:
    case NotificationTopic.WaitlistMatch: {
      const when = whenOf(
        notification.localDate,
        notification.startMinutes,
        input,
      );
      return {
        title: t(`${key}.title`),
        detail: t(`${key}.detail`, when),
        label: t(`${key}.label`, when),
      };
    }
    case NotificationTopic.WaitlistJoined: {
      const when = {
        day: formatWallClock(
          notification.localDate,
          null,
          intlLocaleOf(input.lang),
          DAY_FORMAT,
        ),
      };
      return {
        title: t(`${key}.title`),
        detail: t(`${key}.detail`, when),
        label: t(`${key}.label`, when),
      };
    }
    case NotificationTopic.ChairBooked: {
      const when = whenOf(
        notification.localDate,
        notification.startMinutes,
        input,
      );
      // How it came — online by the client, or put in by the team; an
      // older notice that names neither says only when.
      const detail =
        notification.placement === null
          ? 'detail'
          : Placement.isSelf(notification.placement)
            ? 'detailOnline'
            : 'detailTeam';
      return {
        title: t(`${key}.title`),
        detail: t(`${key}.${detail}`, when),
        label: t(`${key}.label`, when),
      };
    }
    case NotificationTopic.ChairMoved: {
      const to = whenOf(
        notification.localDate,
        notification.startMinutes,
        input,
      );
      const from = whenOf(
        notification.movedFromLocalDate,
        notification.movedFromStartMinutes,
        input,
      );
      const words = {
        day: to.day,
        time: to.time,
        fromDay: from.day,
        fromTime: from.time,
      };
      // One day: only the times; across days: both whole.
      const sameDay =
        notification.movedFromLocalDate === notification.localDate;
      return {
        title: t(`${key}.title`),
        detail: t(`${key}.${sameDay ? 'detailSameDay' : 'detail'}`, words),
        label: t(`${key}.label`, words),
      };
    }
    case NotificationTopic.RewardGranted:
      return {
        title: t(`${key}.title`),
        detail: t(`${key}.detail`),
        label: t(`${key}.label`),
      };
    case NotificationTopic.Announcement: {
      // Authored content in both shop languages (`LocalizedText`, like a
      // catalogue name) — the catalogue only frames it.
      const locale = localeFor(input.lang);
      const title = LocalizedText.pick(notification.announcementTitle, locale);
      const body = notification.announcementBody;
      return {
        title: t(`${key}.title`, { title }),
        detail:
          body === null
            ? null
            : t(`${key}.detail`, { body: LocalizedText.pick(body, locale) }),
        label: t(`${key}.label`, { title }),
      };
    }
  }
}

/** A visit's day and time on the shop's wall clock — the `{{day}}` / `{{time}}` the topics print. */
function whenOf(
  localDate: LocalDate,
  startMinutes: MinuteOfDay,
  input: InboxInput,
): { readonly day: string; readonly time: string } {
  const locale = intlLocaleOf(input.lang);
  return {
    day: formatWallClock(localDate, null, locale, DAY_FORMAT),
    time: formatWallClock(localDate, startMinutes, locale, TIME_FORMAT),
  };
}
