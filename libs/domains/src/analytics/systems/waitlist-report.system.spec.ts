import { describe, expect, it } from 'vitest';
import { WaitlistFigures } from '@creativo/domains/analytics/components';
import { Seat, SeatOutcome } from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY as today,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  LocalDate,
  LocationId,
  UserId,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import type { WaitlistOutcome } from '@creativo/domains/waitlist/entities';
import { WaitlistReportSystem as report } from './waitlist-report.system';

const ownerUserId = FIXTURE_IDS.client;
const slot = { localDate: today, locationId: FIXTURE_IDS.location };
const seat = seatFixture({ outcome: SeatOutcome.worked(now) });
const visit = deepFreeze(
  appointmentFixture({ ...slot, ownerUserId, seats: [seat] }),
);
const ago = (ms: number) => UtcEpochMs.plusMs(now, -ms);
const chair = {
  barberId: seat.barberId,
  startMinutes: seat.startMinutes,
  endMinutes: Seat.endMinutes(seat),
};
const round = {
  ...slot,
  chairs: [chair],
  offeredAtUtcMs: ago(400_000),
  expiresAtUtcMs: ago(100_000),
  closedAtUtcMs: ago(370_000),
  appointmentId: visit.id,
  pushAccepted: true,
};
const history: WaitlistOutcome = deepFreeze({
  id: WaitlistRequestId.of('claim'),
  ownerUserId,
  localDates: [today],
  eligibleDays: [slot],
  rounds: [round],
});

describe('admin waitlist figures', () => {
  it('only considers fully retained chair dates, an admin and the whole team', () => {
    const period = {
      fromLocalDate: LocalDate.addDays(today, -30),
      toLocalDate: LocalDate.addDays(today, 7),
    };
    expect(report.days([Role.Admin], [], period, today, now)).toEqual(
      LocalDate.range(LocalDate.addDays(today, -6), today),
    );
    for (const role of [
      Role.Receptionist,
      Role.Sysadmin,
      Role.Barber,
      Role.Client,
    ])
      expect(report.days([role], [], period, today, now)).toEqual([]);
    expect(
      report.days([Role.Admin], [seat.barberId], period, today, now),
    ).toEqual([]);
    expect(
      report.days(
        [Role.Admin],
        [],
        { ...period, toLocalDate: LocalDate.addDays(today, -7) },
        today,
        now,
      ),
    ).toEqual([]);
    expect(report.figures([history], [], [], [visit], now)).toEqual(
      WaitlistFigures.EMPTY,
    );
  });

  it('drops the oldest shop date exactly at its UTC purge boundary', () => {
    const first = LocalDate.addDays(today, -6);
    const period = { fromLocalDate: first, toLocalDate: today };
    const expires = UtcEpochMs.plusDays(
      UtcEpochMs.EPOCH,
      LocalDate.toEpochDay(first) + 7,
    );
    expect(
      report.days(
        [Role.Admin],
        [],
        period,
        today,
        UtcEpochMs.plusMs(expires, -1),
      ),
    ).toEqual(LocalDate.range(first, today));
    expect(report.days([Role.Admin], [], period, today, expires)).toEqual(
      LocalDate.range(LocalDate.addDays(first, 1), today),
    );
  });

  it('counts a handed-off chair once, every distinct offer and each eligible request once, even on replay', () => {
    const expired = {
      ...round,
      appointmentId: null,
      closedAtUtcMs: null,
      pushAccepted: false,
      offeredAtUtcMs: ago(300_000),
      expiresAtUtcMs: now,
    };
    const other = {
      ...history,
      id: WaitlistRequestId.of('other'),
      rounds: [
        expired,
        {
          ...expired,
          closedAtUtcMs: ago(440_000),
          offeredAtUtcMs: ago(700_000),
          expiresAtUtcMs: ago(400_000),
        },
        {
          ...expired,
          pushAccepted: null,
          offeredAtUtcMs: now,
          expiresAtUtcMs: ago(-300_000),
        },
      ],
    };
    const waiting = {
      ...other,
      id: WaitlistRequestId.of('waiting'),
      rounds: [],
    };
    const rows = deepFreeze([history, other, waiting, history]);
    const expected = {
      reportWaitlistFromLocalDate: today,
      reportWaitlistToLocalDate: today,
      reportWaitlistEligible: 3,
      reportWaitlistOpenings: 1,
      reportWaitlistOffers: 4,
      reportWaitlistClaims: 1,
      reportWaitlistWorked: 1,
      reportWaitlistClaimSeconds: 30,
      reportWaitlistPending: 1,
      reportWaitlistExpired: 1,
      reportWaitlistWithdrawn: 1,
      reportWaitlistPushFailed: 2,
      reportWaitlistPushUnknown: 1,
    };
    expect(report.figures(rows, [today], [], [visit], now)).toEqual(expected);
    expect(
      report.figures(rows, [today], [slot.locationId], [visit], now),
    ).toEqual(expected);
    expect(
      report.figures(rows, [today], [LocationId.of('elsewhere')], [visit], now),
    ).toEqual({
      ...WaitlistFigures.EMPTY,
      reportWaitlistFromLocalDate: today,
      reportWaitlistToLocalDate: today,
    });
    expect(report.missing(rows, [today], [], [])).toEqual([visit.id]);
    expect(report.missing(rows, [today], [], [visit])).toEqual([]);
  });

  it('never counts another chair, account, date or corrected absence as worked', () => {
    for (const change of [
      { ownerUserId: UserId.of('another') },
      { localDate: LocalDate.addDays(today, 1) },
      { seats: [{ ...seat, startMinutes: minute(17) }] },
      { seats: [seatFixture({ outcome: SeatOutcome.noShow(now) })] },
    ]) {
      expect(
        report.figures([history], [today], [], [{ ...visit, ...change }], now),
      ).toMatchObject({ reportWaitlistClaims: 1, reportWaitlistWorked: 0 });
    }
  });
});
