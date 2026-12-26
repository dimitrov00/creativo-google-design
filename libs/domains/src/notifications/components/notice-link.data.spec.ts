import { describe, expect, it } from 'vitest';
import {
  AppointmentId,
  BarberId,
  LocalDate,
  MinuteOfDay,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { NoticeLink, NoticePath } from './notice-link.data';
import { NotificationPayload } from './notification-payload.data';
import { Placement } from '@creativo/domains/booking/components';

const ok = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('a broken fixture');
  return r.value;
};
const DAY = ok(LocalDate.parse('2026-12-17'));
const START = ok(MinuteOfDay.of(840));
const VISIT = AppointmentId.of('appt-1');
const IVAN = BarberId.of('b-ivan');

describe('NoticeLink', () => {
  it("opens a client's visit sheet", () => {
    const link = NoticeLink.of(
      NotificationPayload.appointmentReminder(VISIT, DAY, START),
    );
    expect(link?.noticePath).toBe(NoticePath.Appointments);
    expect(link && NoticeLink.href(link)).toBe(
      '/account/appointments?visit=appt-1',
    );
  });

  it("opens a chair's day with the visit spotlit", () => {
    const link = NoticeLink.of(
      NotificationPayload.chairBooked(VISIT, IVAN, DAY, START, Placement.Self),
    );
    expect(link && NoticeLink.queryPairs(link)).toEqual([
      ['day', '2026-12-17'],
      ['barber', 'b-ivan'],
      ['visit', 'appt-1'],
    ]);
    expect(link && NoticeLink.href(link)).toBe(
      '/staff/schedule?day=2026-12-17&barber=b-ivan&visit=appt-1',
    );
  });

  it('keeps the waitlist offer on the booking flow, the request first', () => {
    const link = NoticeLink.of(
      NotificationPayload.waitlistMatch(
        WaitlistRequestId.of('wl 1'),
        DAY,
        START,
      ),
    );
    expect(link && NoticeLink.href(link)).toBe(
      '/book?waitlist=wl%201&day=2026-12-17',
    );
  });

  it('leads an announcement nowhere', () => {
    expect(
      NoticeLink.of(
        NotificationPayload.announcement({ bg: 'а', en: 'a' }, null),
      ),
    ).toBeNull();
  });
});
