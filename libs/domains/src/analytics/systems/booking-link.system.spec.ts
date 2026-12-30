import { describe, expect, it } from 'vitest';
import {
  BookingLinkCall,
  BookingLinkChannel,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import type { BookingLinkDay } from '@creativo/domains/analytics/entities';
import {
  barberFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  BookingLinkDayId,
  ClientOperationId,
  LocalDate,
  LocationId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingLinkSystem as S } from './booking-link.system';

const pair: BookingLinkCall = {
  event: BookingLinkEvent.Open,
  attemptId: unwrapOk(ClientOperationId.parse('open-attempt-0001')),
  serviceId: FIXTURE_IDS.service,
  barberId: FIXTURE_IDS.barber,
  appointmentId: null,
};
const day = FIXTURE_TODAY;
const yesterday = LocalDate.addDays(day, -1);

describe('BookingLinkSystem', () => {
  it('requires a public, shop-compatible offer and excludes add-ons and an absent performer', () => {
    const shops = [locationFixture()];
    const team = [barberFixture()];
    const services = [serviceFixture()];
    const saved = JSON.stringify({ shops, team, services, pair });
    deepFreeze({ shops, team, services, pair });
    expect(S.listed(pair, services, team, shops)).toBe(true);
    expect(S.listed(pair, services, [], shops)).toBe(false);
    expect(
      S.listed(pair, [serviceFixture({ upsellOnly: true })], team, shops),
    ).toBe(false);
    expect(
      S.listed(
        pair,
        [serviceFixture({ locationIds: [LocationId.of('elsewhere')] })],
        team,
        shops,
      ),
    ).toBe(false);
    expect(
      S.listed(pair, [serviceFixture({ offerings: [] })], team, shops),
    ).toBe(false);
    expect(S.listed(pair, services, team, shops)).toBe(true);
    expect(JSON.stringify({ shops, team, services, pair })).toBe(saved);
  });

  it('intersects the UI period and rejects incomplete or reversed server ranges', () => {
    const first = LocalDate.addDays(day, -30);
    const startDate = LocalDate.addDays(first, -1);
    const endDate = LocalDate.addDays(day, 1);
    expect(BookingLinkCall.period({ startDate, endDate }, day)).toEqual({
      startDate: first,
      endDate: day,
    });
    expect(S.reportPaths({ startDate, endDate: day }, day)).toBeNull();
    expect(S.reportPaths({ startDate: first, endDate }, day)).toBeNull();
    expect(
      S.reportPaths({ startDate: day, endDate: yesterday }, day),
    ).toBeNull();
    expect(S.reportPaths({ startDate: first, endDate: day }, day)).toHaveLength(
      93,
    );
    expect(S.reportPaths({ startDate: day, endDate: day }, day)).toHaveLength(
      3,
    );
  });

  it('sums only counts and distinguishes no observations from a genuine zero rate', () => {
    const days: BookingLinkDay[] = [
      {
        id: BookingLinkDayId.of('a'),
        localDate: yesterday,
        channel: BookingLinkChannel.Service,
        opens: 3,
        stale: 1,
        confirmed: 2,
      },
      {
        id: BookingLinkDayId.of('b'),
        localDate: day,
        channel: BookingLinkChannel.Service,
        opens: 1,
        stale: 0,
        confirmed: 0,
      },
      {
        id: BookingLinkDayId.of('c'),
        localDate: day,
        channel: BookingLinkChannel.Both,
        opens: 2,
        stale: 3,
        confirmed: 0,
      },
    ];
    deepFreeze(days);
    const result = S.report(days);
    expect(S.report([...days, null])).toEqual(result);
    expect(result.channels).toEqual([
      { channel: BookingLinkChannel.Service, opens: 4, stale: 1, confirmed: 2 },
      { channel: BookingLinkChannel.Barber, opens: 0, stale: 0, confirmed: 0 },
      { channel: BookingLinkChannel.Both, opens: 2, stale: 3, confirmed: 0 },
    ]);
    expect(result.channels.map(BookingLinkCall.rate)).toEqual([0.5, null, 0]);
    expect(BookingLinkCall.empty(result)).toBe(false);
    expect(BookingLinkCall.empty(S.report([]))).toBe(true);
  });

  it('accepts a 24 hour window including the start and excluding the deadline', () => {
    const now = FIXTURE_NOW_UTC_MS;
    const end = UtcEpochMs.plusHours(now, 24);
    expect(BookingLinkCall.confirmable(now, UtcEpochMs.plusMs(now, -1))).toBe(
      false,
    );
    expect(BookingLinkCall.confirmable(now, now)).toBe(true);
    expect(BookingLinkCall.confirmable(now, UtcEpochMs.plusMs(end, -1))).toBe(
      true,
    );
    expect(BookingLinkCall.confirmable(now, end)).toBe(false);
  });
});
