import { NotificationPayload } from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import {
  AppointmentId,
  BarberId,
  Locale,
  NotificationId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_NOW_UTC_MS,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import { noticeEmailOf, noticeMessageOf } from './notice-message.words';

/*
 * The words a notice says outside the app — the push and the e-mail — in
 * both languages, from fixed inputs: Thursday 17 December 2026, 14:00.
 */

const VISIT = AppointmentId.of('appt-1');
const IVAN = BarberId.of('b-ivan');
const DAY = localDate('2026-12-17');
const TWO_PM = minute(840);

const notice = (payload: NotificationPayload): InboxNotification => ({
  id: NotificationId.of('n-1'),
  sentAtUtcMs: FIXTURE_NOW_UTC_MS,
  readAtUtcMs: null,
  ...payload,
});

const both = (payload: NotificationPayload) => ({
  bg: noticeMessageOf(notice(payload), Locale.Bg),
  en: noticeMessageOf(notice(payload), Locale.En),
});

describe('noticeMessageOf', () => {
  it('reminds a client of their visit and opens its sheet', () => {
    expect(
      both(NotificationPayload.appointmentReminder(VISIT, DAY, TWO_PM)),
    ).toEqual({
      bg: {
        title: 'Напомняне за часа ти',
        body: 'чт, 17 декември · 14:00',
        href: '/account/appointments?visit=appt-1',
      },
      en: {
        title: 'Reminder: your visit',
        body: 'Thu 17 December · 14:00',
        href: '/account/appointments?visit=appt-1',
      },
    });
  });

  it('tells a barber of a booking, how it came, and spotlights it on the schedule', () => {
    const online = both(
      NotificationPayload.chairBooked(VISIT, IVAN, DAY, TWO_PM, Placement.Self),
    );
    expect(online.bg).toEqual({
      title: 'Нов час',
      body: 'чт, 17 декември · 14:00 · записан онлайн',
      href: '/staff/schedule?day=2026-12-17&barber=b-ivan&visit=appt-1',
    });
    expect(online.en.body).toBe('Thu 17 December · 14:00 · booked online');
    const desk = both(
      NotificationPayload.chairBooked(
        VISIT,
        IVAN,
        DAY,
        TWO_PM,
        Placement.Staff,
      ),
    );
    expect(desk.bg.body).toBe('чт, 17 декември · 14:00 · записан от екипа');
    expect(desk.en.body).toBe('Thu 17 December · 14:00 · added by the team');
  });

  it('says where a moved visit went — the time alone on one day, both days across two', () => {
    const sameDay = both(
      NotificationPayload.chairMoved(
        VISIT,
        IVAN,
        DAY,
        TWO_PM,
        DAY,
        minute(600),
      ),
    );
    expect(sameDay.bg).toEqual({
      title: 'Преместен час',
      body: 'чт, 17 декември · 10:00 → 14:00',
      href: '/staff/schedule?day=2026-12-17&barber=b-ivan&visit=appt-1',
    });
    const nextDay = both(
      NotificationPayload.chairMoved(
        VISIT,
        IVAN,
        localDate('2026-12-18'),
        TWO_PM,
        DAY,
        minute(600),
      ),
    );
    expect(nextDay.en.body).toBe(
      'Thu 17 December · 10:00 → Fri 18 December · 14:00',
    );
  });

  it('says a cancelled chair is free, and a released one went elsewhere', () => {
    expect(
      both(NotificationPayload.chairCancelled(VISIT, IVAN, DAY, TWO_PM)).en,
    ).toEqual({
      title: 'A visit was cancelled',
      body: 'Thu 17 December · 14:00 — the time is free',
      href: '/staff/schedule?day=2026-12-17&barber=b-ivan&visit=appt-1',
    });
    expect(
      both(NotificationPayload.chairReleased(VISIT, IVAN, DAY, TWO_PM)).bg
        .title,
    ).toBe('Час мина при друг бръснар');
  });

  it('words a waitlist offer and an announcement in the reader’s language', () => {
    expect(
      both(
        NotificationPayload.waitlistMatch(
          WaitlistRequestId.of('wl-1'),
          DAY,
          TWO_PM,
        ),
      ).bg,
    ).toEqual({
      title: 'Освободи се час',
      body: 'чт, 17 декември · 14:00',
      href: '/book?waitlist=wl-1&day=2026-12-17',
    });
    const news = both(
      NotificationPayload.announcement(
        { bg: 'Коледа', en: 'Christmas' },
        { bg: 'Затворено на 25-и', en: 'Closed on the 25th' },
      ),
    );
    expect(news.en).toEqual({
      title: 'Christmas',
      body: 'Closed on the 25th',
      href: null,
    });
  });
});

describe('noticeEmailOf', () => {
  it('puts the news and the visit in the subject, one link into the app, the text escaped', () => {
    const email = noticeEmailOf(
      notice(NotificationPayload.appointmentCancelled(VISIT, DAY, TWO_PM)),
      'https://creativo.example',
    );
    expect(email.subject).toBe('Часът ти е отменен · чт, 17 декември · 14:00');
    expect(email.textBody).toContain(
      'Отвори в Creativo: https://creativo.example/account/appointments?visit=appt-1',
    );
    expect(email.htmlBody).toContain(
      'href="https://creativo.example/account/appointments?visit=appt-1"',
    );
    expect(email.htmlBody).toContain('<html lang="bg">');
  });
});
