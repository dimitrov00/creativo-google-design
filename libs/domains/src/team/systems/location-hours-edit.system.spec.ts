import { describe, expect, it } from 'vitest';
import {
  appointmentFixture,
  at,
  locationFixture,
  until,
} from '@creativo/domains/booking/testing';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { LocationId, UserId } from '@creativo/domains/foundation/primitives';
import { DayHours } from '@creativo/domains/scheduling/components';
import { LocationHoursCall } from '@creativo/domains/team/components';
import { LocationHoursEditSystem as hours } from './location-hours-edit.system';

const shop = deepFreeze(locationFixture());
const owner = UserId.of('owner');
const current = deepFreeze(hours.current(shop, FIXTURE_NOW_UTC_MS));
const visit = deepFreeze(appointmentFixture());

describe('LocationHoursEditSystem', () => {
  it('reviews only changed, still-live placements in this shop, allowing an exact end boundary', () => {
    const visits = deepFreeze([
      visit,
      { ...visit, bookingStatus: BookingStatus.Completed },
      { ...visit, locationId: LocationId.of('other') },
      { ...visit, startMinutes: at(9), endMinutes: until(9, 30) },
    ]);
    const input = deepFreeze({
      ...current,
      openingHours: [
        DayHours.open(at(9), until(9, 30)),
        ...shop.openingHours.slice(1),
      ],
    });
    const plan = () =>
      unwrapOk(hours.plan(owner, shop, [], visits, input, FIXTURE_NOW_UTC_MS));
    expect(plan()).toEqual(plan());
    expect(plan().affected).toHaveLength(1);
    expect(
      hours.plan(
        owner,
        shop,
        [],
        Array(hours.MAX_VISITS + 1).fill(visit),
        input,
        FIXTURE_NOW_UTC_MS,
      ).ok,
    ).toBe(false);
  });

  it('accepts 24:00 only as a close and validates every open row and date', () => {
    const row = { open: true, from: '09:00', until: '24:00' };
    const draft = (first = row) =>
      hours.draft(current, [first, ...Array(6).fill(row)], []);
    expect(draft()?.openingHours[0]).toEqual(DayHours.open(at(9), until(24)));
    expect(draft({ ...row, from: '24:00' })).toBeNull();
    expect(draft({ ...row, until: '09:00' })).toBeNull();
    expect(draft({ ...row, until: '11:90' })).toBeNull();
    expect(
      LocationHoursCall.read({
        ...current,
        closedDates: [FIXTURE_TODAY, FIXTURE_TODAY],
      }),
    ).toBeNull();
    expect(
      LocationHoursCall.read({ ...current, closedDates: ['2027-02-29'] }),
    ).toBeNull();
    expect(
      LocationHoursCall.read({
        ...current,
        openingHours: [...shop.openingHours.slice(0, 6), {}],
      }),
    ).toBeNull();
    expect(LocationHoursCall.read({ ...current, reviewDigest: '' })).toBeNull();
  });

  it('rejects malformed impact rows and strips unrelated client data from a decoded answer', () => {
    const answer = { stale: false, reviewDigest: 'review', affected: [visit] };
    const { id, localDate, startMinutes, endMinutes } = visit;
    expect(unwrapOk(LocationHoursCall.decode(answer)).affected).toEqual([
      { id, localDate, startMinutes, endMinutes },
    ]);
    expect(
      LocationHoursCall.decode({
        ...answer,
        affected: [{ ...visit, endMinutes: 0 }],
      }).ok,
    ).toBe(false);
  });
});
