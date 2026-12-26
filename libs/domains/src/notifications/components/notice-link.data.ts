import type {
  AppointmentId,
  BarberId,
  LocalDate,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import {
  NotificationTopic,
  type NotificationPayload,
} from './notification-payload.data';

/**
 * The app pages a notice may open — the ONLY source of these strings on
 * both sides of the wire: the inbox row's `routerLink` (web) and the push
 * notification's tap (`onActionClick`, server). Values are the web's own
 * route paths (external contract: `app.routes.ts`).
 */
export const NoticePath = {
  /** A client's visits; `?visit=` opens one visit's sheet. */
  Appointments: '/account/appointments',
  /** The staff schedule; `?day=&barber=&visit=` spotlights one visit. */
  Schedule: '/staff/schedule',
  /** The booking flow; `?waitlist=&day=` lands on a freed slot. */
  Book: '/book',
  /** The client's account (rewards). */
  Account: '/account',
} as const;
export type NoticePath = (typeof NoticePath)[keyof typeof NoticePath];

/**
 * The query keys a notice link may carry — the ONLY source of these strings
 * (the pages' own query inputs: `staff-dashboard.ts`, `client-appointments.ts`,
 * `client-booking.ts`).
 */
export const NoticeQueryKey = {
  Day: 'day',
  Barber: 'barber',
  Visit: 'visit',
  Waitlist: 'waitlist',
} as const;
export type NoticeQueryKey =
  (typeof NoticeQueryKey)[keyof typeof NoticeQueryKey];

/**
 * Where a tap on a notice leads (`docs/designs/notifications.md` §6): a page
 * and the few facts its query names — a flat struct with one nullable field
 * per key, so every link shares one shape. `null` fields are left out of
 * the query.
 */
export type NoticeLink = {
  readonly noticePath: NoticePath;
  readonly linkDay: LocalDate | null;
  readonly linkBarberId: BarberId | null;
  readonly linkVisitId: AppointmentId | null;
  readonly linkWaitlistRequestId: WaitlistRequestId | null;
};

/** A link to `noticePath` with no query. */
function plainLink(noticePath: NoticePath): NoticeLink {
  return {
    noticePath,
    linkDay: null,
    linkBarberId: null,
    linkVisitId: null,
    linkWaitlistRequestId: null,
  };
}

export const NoticeLink = {
  /**
   * The one table of where each topic leads — exhaustive: a new topic is a
   * compile error here until it is given a place. A client's visit opens its
   * sheet; a chair notice opens that chair's day with the visit spotlit; a
   * waitlist offer opens the booking flow on the freed day; a reward opens
   * the account; an announcement leads nowhere (`null`).
   */
  of(payload: NotificationPayload): NoticeLink | null {
    switch (payload.notificationTopic) {
      case NotificationTopic.AppointmentReminder:
      case NotificationTopic.AppointmentBooked:
      case NotificationTopic.AppointmentChanged:
      case NotificationTopic.AppointmentCancelled:
        return {
          ...plainLink(NoticePath.Appointments),
          linkVisitId: payload.appointmentId,
        };
      case NotificationTopic.ChairBooked:
      case NotificationTopic.ChairMoved:
      case NotificationTopic.ChairCancelled:
      case NotificationTopic.ChairReleased:
        return {
          ...plainLink(NoticePath.Schedule),
          linkDay: payload.localDate,
          linkBarberId: payload.barberId,
          linkVisitId: payload.appointmentId,
        };
      case NotificationTopic.WaitlistJoined:
        return {
          ...plainLink(NoticePath.Schedule),
          linkDay: payload.localDate,
          linkBarberId: payload.barberId,
        };
      case NotificationTopic.WaitlistMatch:
        return {
          ...plainLink(NoticePath.Book),
          linkWaitlistRequestId: payload.waitlistRequestId,
          linkDay: payload.localDate,
        };
      case NotificationTopic.RewardGranted:
        return plainLink(NoticePath.Account);
      case NotificationTopic.Announcement:
        return null;
    }
  },

  /**
   * The link's query as ordered pairs — `waitlist` first (the booking
   * flow's own order), then `day`, `barber`, `visit`; absent facts left
   * out. Both sides spell their URL from it: the router's `queryParams`
   * and the push tap's `href`.
   */
  queryPairs(link: NoticeLink): readonly (readonly [NoticeQueryKey, string])[] {
    const pairs: (readonly [NoticeQueryKey, string])[] = [];
    if (link.linkWaitlistRequestId !== null) {
      pairs.push([NoticeQueryKey.Waitlist, link.linkWaitlistRequestId]);
    }
    if (link.linkDay !== null) pairs.push([NoticeQueryKey.Day, link.linkDay]);
    if (link.linkBarberId !== null) {
      pairs.push([NoticeQueryKey.Barber, link.linkBarberId]);
    }
    if (link.linkVisitId !== null) {
      pairs.push([NoticeQueryKey.Visit, link.linkVisitId]);
    }
    return pairs;
  },

  /** The app-relative URL — the path and its encoded query (`/staff/schedule?day=…`). */
  href(link: NoticeLink): string {
    const pairs = NoticeLink.queryPairs(link);
    if (pairs.length === 0) return link.noticePath;
    let query = '';
    for (let i = 0; i < pairs.length; i++) {
      const [key, value] = pairs[i] as readonly [NoticeQueryKey, string];
      query += `${i === 0 ? '?' : '&'}${key}=${encodeURIComponent(value)}`;
    }
    return `${link.noticePath}${query}`;
  },
} as const;
