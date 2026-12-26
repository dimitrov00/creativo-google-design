import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NotificationPayload,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import { RewardRefFields } from '@creativo/domains/loyalty/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import {
  AppointmentId,
  BarberId,
  CouponGrantId,
  NotificationId,
  type UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  localDate,
  minute,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  type InboxInput,
  type InboxTranslate,
  inboxRowOf,
  inboxRowsOf,
} from './inbox.presenter';
import { notificationGlyphs } from './inbox.vm';

/*
 * THE INBOX'S WORDS (OR-19) — every topic worded in Bulgarian and in
 * English from the real catalogues (a key the presenter names and a
 * catalogue lacks fails here, not on a screen), each row's link the one
 * `NoticeLink` builds from the payload's ids (a push of the same notice
 * opens it too), its age measured to the page's one "now".
 */

type Catalogue = Record<string, unknown>;

function catalogue(lang: 'bg' | 'en'): Catalogue {
  return JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        '../../../../infrastructure/i18n/src/assets/i18n',
        `${lang}.json`,
      ),
      'utf8',
    ),
  ) as Catalogue;
}

/** Transloco's reading, in miniature: a dotted key, `{{param}}` filled in. */
function translator(tree: Catalogue): InboxTranslate {
  return (key, params = {}) => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (node, part) =>
          node !== null && typeof node === 'object'
            ? new Map(Object.entries(node)).get(part)
            : undefined,
        tree,
      );
    if (typeof value !== 'string') throw new Error(`missing word ${key}`);
    const filled = new Map(Object.entries(params));
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
      String(filled.get(name) ?? ''),
    );
  };
}

const WORDS = {
  bg: translator(catalogue('bg')),
  en: translator(catalogue('en')),
};

/** Monday 28 September 2026, noon in Sofia — the instant the page read. */
const NOW = utcMs('2026-09-28T12:00:00+03:00');

function note(
  id: string,
  sentAt: string,
  payload: NotificationPayload,
  readAtUtcMs: UtcEpochMs | null = null,
): InboxNotification {
  return {
    id: NotificationId.of(id),
    sentAtUtcMs: utcMs(sentAt),
    readAtUtcMs,
    ...payload,
  };
}

/** A freed slot on Friday 2 October at 10:00, matched two hours ago. */
const MATCH = note(
  'n-match',
  '2026-09-28T10:00:00+03:00',
  NotificationPayload.waitlistMatch(
    WaitlistRequestId.of('wl-1'),
    localDate('2026-10-02'),
    minute(600),
  ),
);

/** Friday's 14:30 visit, reminded yesterday. */
const REMINDER = note(
  'n-reminder',
  '2026-09-27T12:00:00+03:00',
  NotificationPayload.appointmentReminder(
    AppointmentId.of('appt-1'),
    localDate('2026-10-02'),
    minute(870),
  ),
);

/** A visit moved to Monday 5 October at 09:00, three days ago. */
const CHANGED = note(
  'n-changed',
  '2026-09-25T12:00:00+03:00',
  NotificationPayload.appointmentChanged(
    AppointmentId.of('appt-2'),
    localDate('2026-10-05'),
    minute(540),
  ),
);

/** A visit booked for the client on Friday 9 October at 11:00, an hour ago. */
const BOOKED = note(
  'n-booked',
  '2026-09-28T11:00:00+03:00',
  NotificationPayload.appointmentBooked(
    AppointmentId.of('appt-3'),
    localDate('2026-10-09'),
    minute(660),
  ),
);

/** The client's Thursday 1 October 16:00 visit, cancelled this morning. */
const CANCELLED = note(
  'n-cancelled',
  '2026-09-28T09:00:00+03:00',
  NotificationPayload.appointmentCancelled(
    AppointmentId.of('appt-4'),
    localDate('2026-10-01'),
    minute(960),
  ),
);

const IVAN = BarberId.of('b-ivan');

/** A client booked Ivan's chair online for Tuesday 29 September at 10:00. */
const CHAIR_BOOKED = note(
  'n-chair-booked',
  '2026-09-28T11:50:00+03:00',
  NotificationPayload.chairBooked(
    AppointmentId.of('appt-5'),
    IVAN,
    localDate('2026-09-29'),
    minute(600),
    Placement.Self,
  ),
);

/** Ivan's 10:00 moved to 14:00 the same Tuesday. */
const CHAIR_MOVED = note(
  'n-chair-moved',
  '2026-09-28T11:40:00+03:00',
  NotificationPayload.chairMoved(
    AppointmentId.of('appt-5'),
    IVAN,
    localDate('2026-09-29'),
    minute(840),
    localDate('2026-09-29'),
    minute(600),
  ),
);

/** Ivan's Wednesday 30 September 09:30, cancelled. */
const CHAIR_CANCELLED = note(
  'n-chair-cancelled',
  '2026-09-28T11:30:00+03:00',
  NotificationPayload.chairCancelled(
    AppointmentId.of('appt-6'),
    IVAN,
    localDate('2026-09-30'),
    minute(570),
  ),
);

/** Ivan's Thursday 1 October 12:00, given to another barber. */
const CHAIR_RELEASED = note(
  'n-chair-released',
  '2026-09-28T11:20:00+03:00',
  NotificationPayload.chairReleased(
    AppointmentId.of('appt-7'),
    IVAN,
    localDate('2026-10-01'),
    minute(720),
  ),
);

/** A coupon granted 25 minutes ago. */
const REWARD = note(
  'n-reward',
  '2026-09-28T11:35:00+03:00',
  NotificationPayload.rewardGranted(
    RewardRefFields.couponGrant(CouponGrantId.of('grant-1')),
  ),
);

/** The shop's own news, four weeks old. */
const NEWS = note(
  'n-news',
  '2026-08-31T12:00:00+03:00',
  NotificationPayload.announcement(
    { bg: 'Нов салон в Лозенец', en: 'A new shop in Lozenets' },
    { bg: 'Отваряме на 1 октомври.', en: 'We open on 1 October.' },
  ),
);

function inputOf(
  lang: 'bg' | 'en',
  overrides: Partial<InboxInput> = {},
): InboxInput {
  return {
    notifications: [
      MATCH,
      note(
        'n-join',
        '2026-09-28T11:00:00+03:00',
        NotificationPayload.waitlistJoined(IVAN, localDate('2026-10-02')),
      ),
      REMINDER,
      BOOKED,
      CHANGED,
      CANCELLED,
      CHAIR_BOOKED,
      CHAIR_MOVED,
      CHAIR_CANCELLED,
      CHAIR_RELEASED,
      REWARD,
      NEWS,
    ],
    unread: new Set(),
    nowUtcMs: NOW,
    lang,
    translate: lang === 'en' ? WORDS.en : WORDS.bg,
    ...overrides,
  };
}

const row = (
  notification: InboxNotification,
  lang: 'bg' | 'en',
  overrides: Partial<InboxInput> = {},
) => inboxRowOf(notification, inputOf(lang, overrides));

describe('inboxRowOf — WAITLIST_MATCH', () => {
  it('words a freed time in Bulgarian and deep-links to /book on its day', () => {
    expect(row(MATCH, 'bg')).toEqual({
      id: 'n-match',
      topic: NotificationTopic.WaitlistMatch,
      glyph: 'calendar.watching',
      title: 'Освободи се час',
      detail: 'пт, 2 октомври · 10:00',
      label: 'Освободи се час: пт, 2 октомври, 10:00. Запиши се',
      age: 'преди 2 ч',
      meta: 'преди 2 ч',
      unread: false,
      route: { path: '/book', query: { waitlist: 'wl-1', day: '2026-10-02' } },
    });
  });

  it('words it in English', () => {
    expect(row(MATCH, 'en')).toMatchObject({
      title: 'A time opened up',
      detail: 'Fri 2 October · 10:00',
      label: 'A time opened up: Fri 2 October, 10:00. Book it',
      age: '2 hr ago',
      route: { path: '/book', query: { waitlist: 'wl-1', day: '2026-10-02' } },
    });
  });
});

describe('inboxRowOf — a client’s visit', () => {
  it('words a reminder in both languages and opens that visit’s sheet', () => {
    expect(row(REMINDER, 'bg')).toEqual({
      id: 'n-reminder',
      topic: NotificationTopic.AppointmentReminder,
      glyph: 'visit.calendar',
      title: 'Напомняне за часа ти',
      detail: 'пт, 2 октомври · 14:30',
      label: 'Напомняне за часа ти: пт, 2 октомври, 14:30. Виж часа',
      age: 'вчера',
      meta: 'вчера',
      unread: false,
      route: { path: '/account/appointments', query: { visit: 'appt-1' } },
    });
    expect(row(REMINDER, 'en')).toMatchObject({
      title: 'Reminder: your visit',
      detail: 'Fri 2 October · 14:30',
      label: 'Reminder: your visit — Fri 2 October, 14:30. See the visit',
      age: 'yesterday',
      route: { path: '/account/appointments', query: { visit: 'appt-1' } },
    });
  });

  it('words a visit the team booked for the client', () => {
    expect(row(BOOKED, 'bg')).toEqual({
      id: 'n-booked',
      topic: NotificationTopic.AppointmentBooked,
      glyph: 'appointment.book',
      title: 'Записахме ти час',
      detail: 'пт, 9 октомври · 11:00',
      label: 'Записахме ти час: пт, 9 октомври, 11:00. Виж часа',
      age: 'преди 1 ч',
      meta: 'преди 1 ч',
      unread: false,
      route: { path: '/account/appointments', query: { visit: 'appt-3' } },
    });
    expect(row(BOOKED, 'en')).toMatchObject({
      title: "You're booked in",
      detail: 'Fri 9 October · 11:00',
      label: "You're booked in: Fri 9 October, 11:00. See the visit",
    });
  });

  it('words a changed visit in both languages', () => {
    expect(row(CHANGED, 'bg')).toEqual({
      id: 'n-changed',
      topic: NotificationTopic.AppointmentChanged,
      glyph: 'visit.reschedule',
      title: 'Часът ти е променен',
      detail: 'пн, 5 октомври · 09:00',
      label: 'Часът ти е променен: пн, 5 октомври, 09:00. Виж часа',
      age: 'преди 3 дни',
      meta: 'преди 3 дни',
      unread: false,
      route: { path: '/account/appointments', query: { visit: 'appt-2' } },
    });
    expect(row(CHANGED, 'en')).toMatchObject({
      title: 'Your visit has changed',
      detail: 'Mon 5 October · 09:00',
      label: 'Your visit has changed: Mon 5 October, 09:00. See the visit',
      age: '3 days ago',
    });
  });

  it('words a visit the shop cancelled', () => {
    expect(row(CANCELLED, 'bg')).toMatchObject({
      glyph: 'visit.cancelled',
      title: 'Часът ти е отменен',
      detail: 'чт, 1 октомври · 16:00',
      label: 'Часът ти е отменен: чт, 1 октомври, 16:00. Виж часовете си',
      route: { path: '/account/appointments', query: { visit: 'appt-4' } },
    });
    expect(row(CANCELLED, 'en')).toMatchObject({
      title: 'Your visit was cancelled',
      detail: 'Thu 1 October · 16:00',
    });
  });
});

describe('inboxRowOf — a barber’s chair', () => {
  /** Every chair notice opens that chair's day with the visit spotlit. */
  const schedule = (visit: string, day: string) => ({
    path: '/staff/schedule',
    query: { day, barber: 'b-ivan', visit },
  });

  it('words a new booking and says how it came — online, or by the team', () => {
    expect(row(CHAIR_BOOKED, 'bg')).toEqual({
      id: 'n-chair-booked',
      topic: NotificationTopic.ChairBooked,
      glyph: 'appointment.book',
      title: 'Нов час',
      detail: 'вт, 29 септември · 10:00 · записан онлайн',
      label: 'Нов час: вт, 29 септември, 10:00. Покажи го в графика',
      age: 'преди 10 мин',
      meta: 'преди 10 мин',
      unread: false,
      route: schedule('appt-5', '2026-09-29'),
    });
    expect(row(CHAIR_BOOKED, 'en')).toMatchObject({
      title: 'New booking',
      detail: 'Tue 29 September · 10:00 · booked online',
    });
    const byTeam = note(
      'n-desk',
      '2026-09-28T11:50:00+03:00',
      NotificationPayload.chairBooked(
        AppointmentId.of('appt-5'),
        IVAN,
        localDate('2026-09-29'),
        minute(600),
        Placement.Staff,
      ),
    );
    expect(row(byTeam, 'bg').detail).toBe(
      'вт, 29 септември · 10:00 · записан от екипа',
    );
    expect(row(byTeam, 'en').detail).toBe(
      'Tue 29 September · 10:00 · added by the team',
    );
    const unstamped = note(
      'n-old',
      '2026-09-28T11:50:00+03:00',
      NotificationPayload.chairBooked(
        AppointmentId.of('appt-5'),
        IVAN,
        localDate('2026-09-29'),
        minute(600),
        null,
      ),
    );
    expect(row(unstamped, 'bg').detail).toBe('вт, 29 септември · 10:00');
  });

  it('words a move — only the times on one day, both days whole across days', () => {
    expect(row(CHAIR_MOVED, 'bg')).toMatchObject({
      glyph: 'visit.reschedule',
      title: 'Преместен час',
      detail: 'вт, 29 септември · 10:00 → 14:00',
      label:
        'Преместен час от вт, 29 септември, 10:00 на вт, 29 септември, 14:00. Покажи го в графика',
      route: schedule('appt-5', '2026-09-29'),
    });
    const acrossDays = note(
      'n-moved-far',
      '2026-09-28T11:40:00+03:00',
      NotificationPayload.chairMoved(
        AppointmentId.of('appt-5'),
        IVAN,
        localDate('2026-10-02'),
        minute(840),
        localDate('2026-09-29'),
        minute(600),
      ),
    );
    expect(row(acrossDays, 'en')).toMatchObject({
      title: 'A visit was moved',
      detail: 'Tue 29 September · 10:00 → Fri 2 October · 14:00',
      route: schedule('appt-5', '2026-10-02'),
    });
  });

  it('words a cancellation as a freed time, and a visit given to another barber', () => {
    expect(row(CHAIR_CANCELLED, 'bg')).toMatchObject({
      glyph: 'visit.cancelled',
      title: 'Отменен час',
      detail: 'ср, 30 септември · 09:30 — часът е свободен',
      route: schedule('appt-6', '2026-09-30'),
    });
    expect(row(CHAIR_CANCELLED, 'en').detail).toBe(
      'Wed 30 September · 09:30 — the time is free',
    );
    expect(row(CHAIR_RELEASED, 'bg')).toMatchObject({
      glyph: 'visit.released',
      title: 'Час мина при друг бръснар',
      detail: 'чт, 1 октомври · 12:00',
      route: schedule('appt-7', '2026-10-01'),
    });
    expect(row(CHAIR_RELEASED, 'en').title).toBe(
      'A visit went to another barber',
    );
  });
});

describe('inboxRowOf — REWARD_GRANTED', () => {
  it('words a new reward in both languages and leads to the account that holds it', () => {
    expect(row(REWARD, 'bg')).toEqual({
      id: 'n-reward',
      topic: NotificationTopic.RewardGranted,
      glyph: 'loyalty.reward',
      title: 'Имаш нова награда',
      detail: 'Виж я в профила си',
      label: 'Имаш нова награда. Виж я в профила си',
      age: 'преди 25 мин',
      meta: 'преди 25 мин',
      unread: false,
      route: { path: '/account', query: null },
    });
    expect(row(REWARD, 'en')).toMatchObject({
      title: "You've got a new reward",
      detail: 'See it in your account',
      label: "You've got a new reward. See it in your account",
      age: '25 min ago',
    });
  });
});

describe('inboxRowOf — ANNOUNCEMENT', () => {
  it('prints the shop’s own text in the active language, and leads nowhere', () => {
    expect(row(NEWS, 'bg')).toEqual({
      id: 'n-news',
      topic: NotificationTopic.Announcement,
      glyph: 'account.notifications',
      title: 'Нов салон в Лозенец',
      detail: 'Отваряме на 1 октомври.',
      label: 'Съобщение от салона: Нов салон в Лозенец',
      age: 'преди 4 седм.',
      meta: 'преди 4 седм.',
      unread: false,
      route: null,
    });
    expect(row(NEWS, 'en')).toMatchObject({
      title: 'A new shop in Lozenets',
      detail: 'We open on 1 October.',
      label: 'From the shop: A new shop in Lozenets',
      age: '4 wk ago',
      route: null,
    });
  });

  it('has no second line when the announcement has no body', () => {
    const headline = note(
      'n-headline',
      '2026-09-28T11:00:00+03:00',
      NotificationPayload.announcement(
        { bg: 'Затворено на 3 март', en: 'Closed on 3 March' },
        null,
      ),
    );
    expect(row(headline, 'bg')).toMatchObject({
      title: 'Затворено на 3 март',
      detail: null,
    });
  });

  it('reads an unknown language as the shop’s own, Bulgarian', () => {
    expect(row(NEWS, 'de' as 'bg', { translate: WORDS.bg })).toMatchObject({
      title: 'Нов салон в Лозенец',
      age: 'преди 4 седм.',
    });
  });
});

describe('inboxRowsOf', () => {
  it('words every topic of the dictionary, in the read’s order', () => {
    const rows = inboxRowsOf(inputOf('bg'));
    expect(rows.map((each) => each.id)).toEqual([
      'n-match',
      'n-join',
      'n-reminder',
      'n-booked',
      'n-changed',
      'n-cancelled',
      'n-chair-booked',
      'n-chair-moved',
      'n-chair-cancelled',
      'n-chair-released',
      'n-reward',
      'n-news',
    ]);
    expect(new Set(rows.map((each) => each.topic))).toEqual(
      new Set(Object.values(NotificationTopic)),
    );
    // One glyph per topic — the table is total over the dictionary.
    expect(Object.keys(notificationGlyphs).sort()).toEqual(
      Object.values(NotificationTopic).sort(),
    );
  });

  it('words an unread row’s description — the unread word, then the age — since the dot says nothing to a reader', () => {
    expect(row(MATCH, 'bg', { unread: new Set([MATCH.id]) })).toMatchObject({
      unread: true,
      meta: 'Ново, преди 2 ч',
    });
    expect(row(MATCH, 'en', { unread: new Set([MATCH.id]) })).toMatchObject({
      unread: true,
      meta: 'New, 2 hr ago',
    });
    // A read row's description is its age alone.
    expect(row(MATCH, 'en')).toMatchObject({
      unread: false,
      meta: '2 hr ago',
    });
  });

  it('draws the dot from the snapshot it is handed, never from the stamp', () => {
    // REMINDER is unread in its stamp but not in the snapshot; REWARD was
    // read (the receipt landed) but was unread on entry: the snapshot
    // decides, the presenter only draws it.
    const stampedReward = { ...REWARD, readAtUtcMs: NOW };
    const rows = inboxRowsOf(
      inputOf('bg', {
        notifications: [REMINDER, stampedReward],
        unread: new Set([REWARD.id]),
      }),
    );
    expect(rows.map((each) => [each.id, each.unread])).toEqual([
      ['n-reminder', false],
      ['n-reward', true],
    ]);
  });

  it('is empty for an empty inbox', () => {
    expect(inboxRowsOf(inputOf('en', { notifications: [] }))).toEqual([]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const input = deepFreeze(inputOf('bg', { unread: new Set([MATCH.id]) }));
    const once = inboxRowsOf(input);
    const twice = inboxRowsOf(input);
    expect(twice).toEqual(once);
    expect(input.notifications[0]).toEqual(MATCH);
  });
});
