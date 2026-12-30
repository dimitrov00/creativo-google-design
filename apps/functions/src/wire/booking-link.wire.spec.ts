import { describe, expect, it } from 'vitest';
import { BookingLinkEvent } from '@creativo/domains/analytics/components';
import { Role } from '@creativo/domains/identity/components';
import {
  decodeReadBookingLinkReport,
  decodeTrackBookingLink,
} from './booking-link.wire';

const open = {
  event: BookingLinkEvent.Open,
  attemptId: 'attempt-1234567890',
  serviceId: 'cut',
  barberId: 'ivan',
  appointmentId: null,
};
const auth = { uid: 'verified', token: { roles: [Role.Admin] } };

describe('booking link wire', () => {
  it('accepts anonymous opens and stale recovery, requiring verified identity for a conversion', () => {
    for (const event of [BookingLinkEvent.Open, BookingLinkEvent.Stale]) {
      const data = { ...open, event };
      expect(decodeTrackBookingLink({ data })).toEqual({
        ok: true,
        value: { ...data, callerUserId: null },
      });
      expect(decodeTrackBookingLink({ data, auth })).toEqual(
        decodeTrackBookingLink({ data }),
      );
    }
    const data = {
      ...open,
      event: BookingLinkEvent.Confirmed,
      appointmentId: 'visit',
    };
    expect(decodeTrackBookingLink({ data }).ok).toBe(false);
    expect(decodeTrackBookingLink({ data, auth })).toEqual({
      ok: true,
      value: { ...data, callerUserId: auth.uid },
    });
  });

  it('refuses contacts, referrers, caller overrides, paths and mismatched shapes', () => {
    for (const patch of [
      { serviceId: null, barberId: null },
      { barberId: 'bad/path' },
      { attemptId: 'short' },
      { appointmentId: 'already' },
      { event: BookingLinkEvent.Confirmed },
      { serviceId: 'x'.repeat(129) },
      { callerUserId: 'victim' },
      { url: '/book?email=private' },
      { contact: 'never' },
      { serviceId: ['a', 'b'] },
    ])
      expect(
        decodeTrackBookingLink({ auth, data: { ...open, ...patch } }).ok,
      ).toBe(false);
  });

  it('admits only an admin token and a whole-shop date range', () => {
    const data = { startDate: '2026-09-01', endDate: '2026-09-25' };
    expect(decodeReadBookingLinkReport({ data }).ok).toBe(false);
    for (const role of [
      Role.Client,
      Role.Receptionist,
      Role.Barber,
      Role.Sysadmin,
    ]) {
      expect(
        decodeReadBookingLinkReport({
          data,
          auth: { uid: auth.uid, token: { roles: [role] } },
        }).ok,
      ).toBe(false);
    }
    expect(decodeReadBookingLinkReport({ data, auth })).toEqual({
      ok: true,
      value: { ...data, callerUserId: auth.uid },
    });
    expect(
      decodeReadBookingLinkReport({
        data: { ...data, locationId: 'shop' },
        auth,
      }).ok,
    ).toBe(false);
    expect(
      decodeReadBookingLinkReport({
        data: { ...data, endDate: 'not a day' },
        auth,
      }).ok,
    ).toBe(false);
  });
});
