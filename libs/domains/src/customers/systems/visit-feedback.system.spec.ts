import { describe, it, expect } from 'vitest';
import {
  BookingLifecycle,
  SeatOutcome,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  customerOf,
} from '@creativo/domains/contracts/testing';
import {
  FeedbackAction,
  FeedbackCall,
  FeedbackStatus,
} from '@creativo/domains/customers/components';
import {
  BarberId,
  FeedbackId,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  registeredUserFixture,
  customerFixture,
} from '@creativo/domains/identity/testing';
import { VisitFeedbackSystem as F } from './visit-feedback.system';

const friend = UserId.of('friend');
const theirs = seatFixture({
  seatId: SeatId.of('companion'),
  occupant: SeatOccupant.account(
    friend,
    customerOf(friend),
    SubjectRelationship.Companion,
  ),
  outcome: SeatOutcome.worked(now),
});
const mine = seatFixture({ outcome: SeatOutcome.worked(now) });
const second = seatFixture({
  seatId: SeatId.of('second'),
  barberId: BarberId.of('second-barber'),
  outcome: SeatOutcome.worked(now),
});
const visit = appointmentFixture({
  seats: [mine, theirs, second],
  lifecycle: BookingLifecycle.complete(now),
});
const recipient = FeedbackId.of('address');

describe('verified feedback rules', () => {
  it('invites only the served account on each completed seat, independently of who booked', () => {
    expect(F.choices(visit, ids.client)).toEqual([mine, second]);
    expect(F.choices(visit, friend)).toEqual([theirs]);
    expect(F.choices(visit, null)).toEqual([]);
    expect(
      F.choices(
        {
          ...visit,
          seats: [seatFixture({ outcome: SeatOutcome.noShow(now) }), theirs],
        },
        ids.client,
      ),
    ).toEqual([]);
    for (const lifecycle of [
      BookingLifecycle.confirm(now),
      BookingLifecycle.noShow(now),
    ]) {
      expect(
        F.choices(appointmentFixture({ seats: [mine], lifecycle }), ids.client),
      ).toEqual([]);
    }
  });
  it('plans one private record for a chosen chair deterministically without mutating inputs', () => {
    const state = {
      caller: registeredUserFixture({ id: ids.client }),
      callerRoles: [Role.Client],
      lead: registeredUserFixture({
        id: UserId.of('admin'),
        roles: [Role.Admin],
      }),
      recipient,
      now,
      id: FeedbackId.of('thread'),
      customerId: ids.customer,
      record: customerFixture({ id: ids.customer, userId: ids.client }),
      visit,
      previous: null,
    };
    const draft = {
      feedbackAction: FeedbackAction.Save,
      appointmentId: visit.id,
      seatId: second.seatId,
      recipient,
      message: null,
      rating: 1,
      visitRevision: visit.revision,
      expected: null,
    } as const;
    const before = JSON.stringify({ state, draft });
    const result = F.client(draft, state);
    expect(result).toEqual(F.client(draft, state));
    expect(result).toMatchObject({
      ok: true,
      value: {
        panel: {
          rows: [
            {
              feedbackStatus: FeedbackStatus.Private,
              barberId: second.barberId,
              rating: 1,
            },
          ],
        },
      },
    });
    expect(F.client({ ...draft, seatId: theirs.seatId }, state).ok).toBe(false);
    expect(JSON.stringify({ state, draft })).toBe(before);
  });
  it('decodes only bounded score distributions with matching recency and no malformed rows', () => {
    for (const buckets of [
      [-1, 0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1.2, 0, 0, 1],
      [0, 0, 0, 0, 31],
    ]) {
      expect(
        FeedbackCall.decodeRatings({ buckets, latest: '2026-10' }).ok,
      ).toBe(false);
    }
    expect(
      FeedbackCall.decodeRatings({ buckets: [1, 0, 0, 0, 0], latest: null }).ok,
    ).toBe(false);
    expect(
      FeedbackCall.decodeRatings({ buckets: [0, 0, 0, 0, 0], latest: null }).ok,
    ).toBe(true);
    expect(
      FeedbackCall.decode({
        leadName: null,
        recipient: null,
        assigned: false,
        more: false,
        rows: [{}],
      }).ok,
    ).toBe(false);
    expect(
      FeedbackCall.summary({ buckets: [0, 0, 0, 0, 0], latest: null }),
    ).toEqual({ count: 0, average: null });
  });
});
