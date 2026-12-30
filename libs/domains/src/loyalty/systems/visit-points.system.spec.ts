import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  CancelledBy,
  SeatLabel,
  SeatOccupant,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  CustomerId,
  LocalDate,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { customerFixture } from '@creativo/domains/identity/testing';
import { Points } from '@creativo/domains/loyalty/components';
import { VisitPointsSystem } from './visit-points.system';

const now = FIXTURE_NOW_UTC_MS;
const policy = deepFreeze({
  points: Points.of(11),
  version: 3,
  effectiveFrom: FIXTURE_TODAY,
});
const self = FIXTURE_IDS.customer;
const guest = CustomerId.of('walk-in');
const worked = SeatOutcome.worked(now);
const chair = seatFixture({ outcome: worked });
const duplicate = seatFixture({ seatId: SeatId.of('b'), outcome: worked });
const other = seatFixture({
  seatId: SeatId.of('c'),
  occupant: SeatOccupant.walkIn(guest, SeatLabel.of('Other')),
  outcome: worked,
});
const unnamed = seatFixture({
  seatId: SeatId.of('d'),
  occupant: SeatOccupant.anonymous(SeatLabel.of('Anonymous')),
  outcome: worked,
});
const complete = BookingLifecycle.complete(now);
const party = deepFreeze(
  appointmentFixture({
    lifecycle: complete,
    subjectCustomerIds: [self, guest],
    seats: [chair, duplicate, other, unnamed],
  }),
);

describe('VisitPointsSystem', () => {
  it('only publishes a valid rate from the effective shop day, without changing its terms', () => {
    const show = () => VisitPointsSystem.rateOn(policy, FIXTURE_TODAY);
    expect(show()).toBe(11);
    expect(show()).toBe(show());
    expect(
      VisitPointsSystem.rateOn(policy, LocalDate.addDays(FIXTURE_TODAY, -1)),
    ).toBeNull();
    expect(
      VisitPointsSystem.rateOn(policy, LocalDate.addDays(FIXTURE_TODAY, 1)),
    ).toBe(11);
    expect(VisitPointsSystem.rateOn(null, FIXTURE_TODAY)).toBeNull();
    expect(VisitPointsSystem.rateOn(policy, null)).toBeNull();
    expect(
      VisitPointsSystem.rateOn({ ...policy, version: 0 }, FIXTURE_TODAY),
    ).toBeNull();
    expect(
      VisitPointsSystem.rateOn(
        { ...policy, points: Points.zero() },
        FIXTURE_TODAY,
      ),
    ).toBeNull();
  });

  it('counts clients once per visit, including known walk-ins, never a booker on behalf of an anonymous seat', () => {
    const visit = () => VisitPointsSystem.changes(party.id, party, [], policy);
    expect(visit()).toEqual(visit());
    expect(unwrapOk(visit()).map((change) => change.customerId)).toEqual([
      self,
      guest,
    ]);
    const otherOnly = appointmentFixture({
      lifecycle: complete,
      seats: [other, unnamed],
    });
    expect(
      unwrapOk(VisitPointsSystem.changes(party.id, otherOnly, [], policy)),
    ).toEqual([expect.objectContaining({ customerId: guest, points: 11 })]);
  });

  it('waits for completion and only pays the worked people in a mixed party', () => {
    for (const lifecycle of [
      BookingLifecycle.pending(now),
      BookingLifecycle.confirm(now),
      BookingLifecycle.noShow(now),
      BookingLifecycle.cancel(
        now,
        CancellationReasonSet.of([CancellationReason.StaffShopClosure]),
      ),
    ]) {
      const open = appointmentFixture({ lifecycle, seats: [chair] });
      expect(
        unwrapOk(VisitPointsSystem.changes(open.id, open, [], policy)),
      ).toEqual([]);
    }
    const cancelled = SeatOutcome.cancelled(
      now,
      CancelledBy.Staff,
      CancellationReason.StaffShopClosure,
      null,
    );
    for (const outcome of [
      SeatOutcome.noShow(now),
      cancelled,
      SeatOutcome.scheduled(),
    ]) {
      const mixed = appointmentFixture({
        lifecycle: complete,
        seats: [seatFixture({ outcome }), other],
      });
      const changes = unwrapOk(
        VisitPointsSystem.changes(mixed.id, mixed, [], policy),
      );
      expect(changes).toEqual([expect.objectContaining({ customerId: guest })]);
    }
  });

  it('refuses invalid policy and mismatched input rather than guessing', () => {
    for (const test of [
      { ...policy, points: Points.zero() },
      { ...policy, version: 0 },
    ]) {
      expect(VisitPointsSystem.changes(party.id, party, [], test).ok).toBe(
        false,
      );
    }
    expect(
      VisitPointsSystem.changes(AppointmentId.of('other'), party, [], policy)
        .ok,
    ).toBe(false);
    expect(VisitPointsSystem.changes(party.id, null, [], policy).ok).toBe(true);
  });

  it('builds deterministic account and journal writes without mutating a client or the request', () => {
    const [change] = unwrapOk(
      VisitPointsSystem.changes(party.id, party, [], policy),
    );
    if (!change) throw new Error('missing credit');
    const customer = deepFreeze(customerFixture({ id: self }));
    const moment = deepFreeze({ nowUtcMs: now, localDate: FIXTURE_TODAY });
    const run = () =>
      unwrapOk(
        VisitPointsSystem.writes(
          deepFreeze(change),
          customer,
          null,
          [],
          moment,
        ),
      );
    expect(run()).toEqual(run());
    expect(run()).toMatchObject([
      {
        body: {
          appointmentId: party.id,
          customerId: self,
          pointsDelta: 11,
          seq: 1,
        },
      },
      { body: { balance: 11, lifetimeEarned: 11, seq: 1 } },
    ]);
  });
});
