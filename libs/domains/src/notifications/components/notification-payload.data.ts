import type {
  AppointmentId,
  BarberId,
  WaitlistRequestId,
  LocalDate,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import type { RewardRefFields } from '@creativo/domains/loyalty/components';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import type { Placement } from '@creativo/domains/booking/components';

/**
 * What a notification is ABOUT — the discriminator `notificationTopic` —
 * drives its glyph and its copy (and, later, whether a channel may
 * suppress it). A closed set: the UI renders every case, so a new topic
 * breaks the build until someone gives it an icon and words. (Until the
 * notifications flip the stored bytes were the lowercase `kind`, which the
 * legacy shims mapped.)
 */
export const NotificationTopic = {
  /** The day-before reminder of a client's visit (`ReminderSystem`). */
  AppointmentReminder: 'APPOINTMENT_REMINDER',
  /** The shop booked a visit for the client (a call, the desk) — the client did not. */
  AppointmentBooked: 'APPOINTMENT_BOOKED',
  /** The shop moved the client's visit, or gave it to another barber. */
  AppointmentChanged: 'APPOINTMENT_CHANGED',
  /** The shop cancelled the client's visit. */
  AppointmentCancelled: 'APPOINTMENT_CANCELLED',
  /**
   * Somebody else put a visit on the barber's chair — a client online, the
   * desk, another barber (`AppointmentNoticeSystem`, never the barber's own
   * booking).
   */
  ChairBooked: 'CHAIR_BOOKED',
  /** Somebody else moved a visit on the barber's chair to another day or start. */
  ChairMoved: 'CHAIR_MOVED',
  /** Somebody else cancelled a visit on the barber's chair — the time is free again. */
  ChairCancelled: 'CHAIR_CANCELLED',
  /** Somebody else gave a visit on the barber's chair to another barber. */
  ChairReleased: 'CHAIR_RELEASED',
  WaitlistJoined: 'WAITLIST_JOINED',
  /** The named time is reserved for a short, exclusive round. */
  WaitlistMatch: 'WAITLIST_MATCH',
  RewardGranted: 'REWARD_GRANTED',
  Announcement: 'ANNOUNCEMENT',
} as const;
export type NotificationTopic =
  (typeof NotificationTopic)[keyof typeof NotificationTopic];

/**
 * The FACTS a notification is made of (§9 D20) — never formatted words. The
 * inbox words each topic from i18n in the reader's locale and builds its
 * link from the ids. A union of FLAT variant slices at the notification's
 * root, discriminated by `notificationTopic`. A visit's time is the SHOP's
 * wall clock — `localDate` + `startMinutes` — with no zone: the zone is the
 * location's (Law 7.2).
 *
 * Writers: the waitlist matcher (`WAITLIST_MATCH`), the reminder sweep
 * (`APPOINTMENT_REMINDER`) and the appointment-write notices (the other
 * `APPOINTMENT_*` and every `CHAIR_*` topic, `docs/designs/notifications.md`).
 * A notice carries FACTS ONLY — never a person's name: its words reach a
 * phone's lock screen and a counter tablet's shade (§4 of the design), and a
 * client's erasure must leave nothing of them in a barber's inbox. A
 * `CHAIR_*` notice names the chair it is about (`barberId`), so its link
 * opens that chair's day.
 */
export type NotificationPayload =
  | NotificationPayload.AppointmentReminder
  | NotificationPayload.AppointmentBooked
  | NotificationPayload.AppointmentChanged
  | NotificationPayload.AppointmentCancelled
  | NotificationPayload.ChairBooked
  | NotificationPayload.ChairMoved
  | NotificationPayload.ChairCancelled
  | NotificationPayload.ChairReleased
  | NotificationPayload.WaitlistJoined
  | NotificationPayload.WaitlistMatch
  | NotificationPayload.RewardGranted
  | NotificationPayload.Announcement;

export const NotificationPayload = {
  appointmentReminder(
    appointmentId: AppointmentId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.AppointmentReminder {
    return {
      notificationTopic: NotificationTopic.AppointmentReminder,
      appointmentId,
      localDate,
      startMinutes,
    };
  },

  appointmentBooked(
    appointmentId: AppointmentId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.AppointmentBooked {
    return {
      notificationTopic: NotificationTopic.AppointmentBooked,
      appointmentId,
      localDate,
      startMinutes,
    };
  },

  /** Where the visit stands NOW — its new day and start after the move. */
  appointmentChanged(
    appointmentId: AppointmentId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.AppointmentChanged {
    return {
      notificationTopic: NotificationTopic.AppointmentChanged,
      appointmentId,
      localDate,
      startMinutes,
    };
  },

  /** Where the cancelled visit stood. */
  appointmentCancelled(
    appointmentId: AppointmentId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.AppointmentCancelled {
    return {
      notificationTopic: NotificationTopic.AppointmentCancelled,
      appointmentId,
      localDate,
      startMinutes,
    };
  },

  /**
   * A visit on `barberId`'s chair, and how it was placed — `SELF` (the
   * client, online) or `STAFF` (the desk); `null` on a row older than the
   * stamp.
   */
  chairBooked(
    appointmentId: AppointmentId,
    barberId: BarberId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
    placement: Placement | null,
  ): NotificationPayload.ChairBooked {
    return {
      notificationTopic: NotificationTopic.ChairBooked,
      appointmentId,
      barberId,
      localDate,
      startMinutes,
      placement,
    };
  },

  /** Where the visit stands now, and where it stood (`movedFrom*`). */
  chairMoved(
    appointmentId: AppointmentId,
    barberId: BarberId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
    movedFromLocalDate: LocalDate,
    movedFromStartMinutes: MinuteOfDay,
  ): NotificationPayload.ChairMoved {
    return {
      notificationTopic: NotificationTopic.ChairMoved,
      appointmentId,
      barberId,
      localDate,
      startMinutes,
      movedFromLocalDate,
      movedFromStartMinutes,
    };
  },

  /** Where the cancelled visit stood on `barberId`'s chair. */
  chairCancelled(
    appointmentId: AppointmentId,
    barberId: BarberId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.ChairCancelled {
    return {
      notificationTopic: NotificationTopic.ChairCancelled,
      appointmentId,
      barberId,
      localDate,
      startMinutes,
    };
  },

  /** Where the visit stood on `barberId`'s chair before it went to another barber. */
  chairReleased(
    appointmentId: AppointmentId,
    barberId: BarberId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.ChairReleased {
    return {
      notificationTopic: NotificationTopic.ChairReleased,
      appointmentId,
      barberId,
      localDate,
      startMinutes,
    };
  },

  /** The freed slot a waitlist request matched: when it starts, on the shop's clock. */
  waitlistJoined(
    barberId: BarberId,
    localDate: LocalDate,
  ): NotificationPayload.WaitlistJoined {
    return {
      notificationTopic: NotificationTopic.WaitlistJoined,
      barberId,
      localDate,
    };
  },

  waitlistMatch(
    waitlistRequestId: WaitlistRequestId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
  ): NotificationPayload.WaitlistMatch {
    return {
      notificationTopic: NotificationTopic.WaitlistMatch,
      waitlistRequestId,
      localDate,
      startMinutes,
    };
  },

  rewardGranted(reward: RewardRefFields): NotificationPayload.RewardGranted {
    return { notificationTopic: NotificationTopic.RewardGranted, ...reward };
  },

  announcement(
    announcementTitle: LocalizedText,
    announcementBody: LocalizedText | null,
  ): NotificationPayload.Announcement {
    return {
      notificationTopic: NotificationTopic.Announcement,
      announcementTitle,
      announcementBody,
    };
  },
} as const;

export namespace NotificationPayload {
  export type AppointmentReminder = {
    readonly notificationTopic: typeof NotificationTopic.AppointmentReminder;
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type AppointmentBooked = {
    readonly notificationTopic: typeof NotificationTopic.AppointmentBooked;
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type AppointmentChanged = {
    readonly notificationTopic: typeof NotificationTopic.AppointmentChanged;
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type AppointmentCancelled = {
    readonly notificationTopic: typeof NotificationTopic.AppointmentCancelled;
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type ChairBooked = {
    readonly notificationTopic: typeof NotificationTopic.ChairBooked;
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
    readonly placement: Placement | null;
  };
  export type ChairMoved = {
    readonly notificationTopic: typeof NotificationTopic.ChairMoved;
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
    readonly movedFromLocalDate: LocalDate;
    readonly movedFromStartMinutes: MinuteOfDay;
  };
  export type ChairCancelled = {
    readonly notificationTopic: typeof NotificationTopic.ChairCancelled;
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type ChairReleased = {
    readonly notificationTopic: typeof NotificationTopic.ChairReleased;
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type WaitlistJoined = {
    readonly notificationTopic: typeof NotificationTopic.WaitlistJoined;
    readonly barberId: BarberId;
    readonly localDate: LocalDate;
  };
  export type WaitlistMatch = {
    readonly notificationTopic: typeof NotificationTopic.WaitlistMatch;
    readonly waitlistRequestId: WaitlistRequestId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
  };
  export type RewardGranted = {
    readonly notificationTopic: typeof NotificationTopic.RewardGranted;
  } & RewardRefFields;
  export type Announcement = {
    readonly notificationTopic: typeof NotificationTopic.Announcement;
    readonly announcementTitle: LocalizedText;
    readonly announcementBody: LocalizedText | null;
  };
}
