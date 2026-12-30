import { describe, expect, it } from 'vitest';
import { BookingCall, Placement } from '@creativo/domains/booking/components';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
  minute,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  BarberId,
  CartLineId,
  ClientOperationId,
  LocationId,
  ServiceId,
  ServiceVariantId,
  UserId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  RepeatState,
  type RepeatVisit,
  RepeatVisitSystem,
} from './repeat-visit.system';
import type { StaffBookingRequest } from './staff-edit-plan.system';

const start = localDate('2027-03-24');
const request: StaffBookingRequest = deepFreeze({
  locationId: LocationId.of('center'),
  localDate: start,
  placement: Placement.Staff,
  onBehalfOfUserId: UserId.of('booking-client'),
  waitlistRequestId: null,
  offerExpiresAtUtcMs: null,
  ...BookingCall.single,
  bookedFromAppointmentId: AppointmentId.of('previous-visit'),
  contact: { name: 'Iva', phone: '+359881234567', email: null, note: null },
  seats: [
    BookingCall.seat(
      CartLineId.of('hair'),
      ServiceId.of('cut'),
      ServiceVariantId.of('short'),
      BarberId.of('ivan'),
      null,
      minute(600),
      BookingCall.selfSubject(),
    ),
    BookingCall.seat(
      CartLineId.of('guest'),
      ServiceId.of('trim'),
      null,
      BarberId.of('niko'),
      null,
      minute(635),
      BookingCall.staffGuestSubject('Guest', null),
    ),
  ],
});

function ids(count: number): readonly ClientOperationId[] {
  return deepFreeze(
    Array.from({ length: count }, (_, index) =>
      unwrapOk(ClientOperationId.parse('repeat-visit-attempt-' + index)),
    ),
  );
}

function checking(index = 0): RepeatVisit {
  const row = RepeatVisitSystem.plan(request, 1, ids(6), start)[index];
  if (!row) throw new Error('Missing fixture date');
  return deepFreeze(row);
}

function saving(row: RepeatVisit): RepeatVisit {
  expect(RepeatVisitSystem.canSubmit(row)).toBe(true);
  return deepFreeze({ ...row, repeatState: RepeatState.Saving });
}

describe('RepeatVisitSystem.plan', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const attempts = ids(4);
    const once = deepFreeze(
      RepeatVisitSystem.plan(request, 1, attempts, start),
    );
    expect(RepeatVisitSystem.plan(request, 1, attempts, start)).toEqual(once);
    const row = checking();
    const ready = deepFreeze(RepeatVisitSystem.checked(row, true, null));
    expect(RepeatVisitSystem.checked(row, true, null)).toEqual(ready);
    const skipped = RepeatVisitSystem.selected(ready, false);
    expect(RepeatVisitSystem.selected(ready, false)).toEqual(skipped);
    const pending = saving(ready);
    const saved = RepeatVisitSystem.settled(pending, null);
    expect(RepeatVisitSystem.settled(pending, null)).toEqual(saved);
    expect(RepeatVisitSystem.request(pending)).toEqual(
      RepeatVisitSystem.request(row),
    );
    expect(RepeatVisitSystem.summary(once)).toEqual(
      RepeatVisitSystem.summary(once),
    );
  });

  it('requires 2–12 distinct attempts and a supported weekly interval', () => {
    for (const count of [0, 1, 13]) {
      expect(RepeatVisitSystem.plan(request, 1, ids(count), start)).toEqual([]);
    }
    for (const count of [-1, 1.5, 2.5, 12.1, NaN, Infinity]) {
      expect(RepeatVisitSystem.validCount(count)).toBe(false);
    }
    const pair = ids(2);
    expect(
      RepeatVisitSystem.plan(request, 1, [...pair, ...pair], start),
    ).toEqual([]);
    for (const interval of [-1, 0, 1.5, 3, 5, NaN]) {
      expect(RepeatVisitSystem.plan(request, interval, pair, start)).toEqual(
        [],
      );
    }
    expect(RepeatVisitSystem.plan(request, 4, ids(12), start)).toHaveLength(12);
  });

  it('refuses self-service, waitlist claims, empty visits, past dates and calendar overflow', () => {
    const invalid: Partial<StaffBookingRequest>[] = [
      { placement: Placement.Self },
      { waitlistRequestId: WaitlistRequestId.of('claim') },
      { offerExpiresAtUtcMs: FIXTURE_NOW_UTC_MS },
      { seats: [] },
      { localDate: localDate('2027-03-23') },
      { localDate: localDate('9999-12-24') },
    ];
    for (const change of invalid) {
      expect(
        RepeatVisitSystem.plan({ ...request, ...change }, 1, ids(3), start),
      ).toEqual([]);
    }
  });

  it('includes the starting day, spaces future dates by weeks and attributes the source only once', () => {
    const attempts = ids(3);
    const rows = RepeatVisitSystem.plan(
      request,
      2,
      attempts,
      localDate('2027-01-01'),
    );
    expect(rows.map((row) => row.localDate)).toEqual([
      '2027-03-24',
      '2027-04-07',
      '2027-04-21',
    ]);
    expect(rows.map((row) => row.attemptId)).toEqual(attempts);
    expect(rows.map((row) => row.bookedFromAppointmentId)).toEqual([
      request.bookedFromAppointmentId,
      null,
      null,
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({
        repeatState: RepeatState.Checking,
        included: false,
      });
      expect(RepeatVisitSystem.canSubmit(row)).toBe(false);
    }
    const monthly = RepeatVisitSystem.plan(request, 4, ids(2), start);
    expect(monthly.map((row) => row.localDate)).toEqual([
      '2027-03-24',
      '2027-04-21',
    ]);
  });

  it.each([
    ['2027-03-24', '2027-03-24T08:00:00Z', '2027-03-31T07:00:00Z'],
    ['2027-10-27', '2027-10-27T07:00:00Z', '2027-11-03T08:00:00Z'],
  ] as const)(
    'keeps both seats on the Sofia wall clock across the change after %s',
    (date, first, second) => {
      const rows = RepeatVisitSystem.plan(
        { ...request, localDate: localDate(date) },
        1,
        ids(2),
        start,
      );
      const instants = rows.map((row) => {
        expect(row.seats.map((seat) => seat.startMinutes)).toEqual([600, 635]);
        const seat = row.seats[0];
        if (!seat) throw new Error('Missing first seat');
        return unwrapOk(
          ZonedTimeSystem.toUtc(
            row.localDate,
            seat.startMinutes,
            FIXTURE_TIME_ZONE,
          ),
        );
      });
      expect(instants).toEqual([utcMs(first), utcMs(second)]);
    },
  );
});

describe('RepeatVisitSystem preview and commit', () => {
  it('only selects positive checks and ignores out-of-order results and toggles', () => {
    const pending = checking();
    const ready = RepeatVisitSystem.checked(pending, true, null);
    const skipped = RepeatVisitSystem.selected(ready, false);
    expect(ready).toMatchObject({
      repeatState: RepeatState.Available,
      included: true,
    });
    expect(RepeatVisitSystem.canSubmit(skipped)).toBe(false);
    expect(RepeatVisitSystem.selected(skipped, true)).toEqual(ready);
    const taken = RepeatVisitSystem.checked(pending, false, null);
    expect(taken).toMatchObject({
      repeatState: RepeatState.Unavailable,
      included: false,
    });
    expect(RepeatVisitSystem.checked(ready, false, null)).toBe(ready);
    expect(RepeatVisitSystem.checked(taken, true, null)).toBe(taken);
    expect(RepeatVisitSystem.settled(ready, null)).toBe(ready);
    for (const row of [pending, taken, saving(ready)]) {
      expect(RepeatVisitSystem.selected(row, true)).toBe(row);
      expect(RepeatVisitSystem.canSubmit(row)).toBe(false);
    }
  });

  it.each([
    PipelineErrorCode.Unauthenticated,
    PipelineErrorCode.InvalidRequest,
    PipelineErrorCode.CatalogChanged,
    PipelineErrorCode.SlotUnavailable,
  ])('treats a definitive %s refusal as final at either stage', (code) => {
    const row = checking();
    const ready = RepeatVisitSystem.checked(row, true, null);
    for (const refused of [
      RepeatVisitSystem.checked(row, true, code),
      RepeatVisitSystem.settled(saving(ready), code),
    ]) {
      expect(refused).toMatchObject({
        repeatState: RepeatState.Unavailable,
        included: false,
      });
      expect(RepeatVisitSystem.canSubmit(refused)).toBe(false);
      expect(RepeatVisitSystem.selected(refused, true)).toBe(refused);
    }
  });

  it.each([PipelineErrorCode.Unavailable, PipelineErrorCode.Unknown])(
    'distinguishes an unchecked preview from a lost save reply for %s',
    (code) => {
      const row = checking();
      const unchecked = RepeatVisitSystem.checked(row, true, code);
      expect(unchecked).toMatchObject({
        repeatState: RepeatState.Unchecked,
        included: false,
      });
      expect(RepeatVisitSystem.canSubmit(unchecked)).toBe(false);
      const pending = saving(RepeatVisitSystem.checked(row, true, null));
      const retry = RepeatVisitSystem.settled(pending, code);
      expect(retry).toMatchObject({
        repeatState: RepeatState.Retry,
        included: true,
      });
      expect(RepeatVisitSystem.selected(retry, false)).toBe(retry);
      const refused = RepeatVisitSystem.settled(
        saving(retry),
        PipelineErrorCode.Unauthenticated,
      );
      expect(refused.repeatState).toBe(RepeatState.Retry);
      expect(RepeatVisitSystem.canSubmit(refused)).toBe(true);
      expect(RepeatVisitSystem.request(refused)).toEqual(
        RepeatVisitSystem.request(retry),
      );
      const wire = { ...request, attemptId: row.attemptId };
      for (const state of [row, pending, retry, saving(retry)]) {
        expect(RepeatVisitSystem.request(state)).toStrictEqual(wire);
        expect(RepeatVisitSystem.request(state)).not.toHaveProperty(
          'repeatState',
        );
        expect(RepeatVisitSystem.request(state)).not.toHaveProperty('included');
      }
    },
  );

  it('credits the first selected visit when the first day is skipped, only once', () => {
    const skipped = RepeatVisitSystem.selected(
      RepeatVisitSystem.checked(checking(0), true, null),
      false,
    );
    const later = RepeatVisitSystem.checked(checking(1), true, null);
    expect(skipped.bookedFromAppointmentId).not.toBeNull();
    const next = RepeatVisitSystem.forSubmission(deepFreeze([skipped, later]));
    expect(next[0]?.bookedFromAppointmentId).toBeNull();
    expect(next[1]?.bookedFromAppointmentId).toBe(
      skipped.bookedFromAppointmentId,
    );
    expect(RepeatVisitSystem.forSubmission(next)).toEqual(next);
  });

  it('resubmits only the unresolved date after a partial save, never skips, conflicts or successes', () => {
    const ready = (index: number) =>
      RepeatVisitSystem.checked(checking(index), true, null);
    const saved = RepeatVisitSystem.settled(saving(ready(0)), null);
    const retry = RepeatVisitSystem.settled(
      saving(ready(1)),
      PipelineErrorCode.Unknown,
    );
    const skipped = RepeatVisitSystem.selected(ready(2), false);
    const taken = RepeatVisitSystem.checked(checking(3), false, null);
    const unchecked = RepeatVisitSystem.checked(
      checking(4),
      false,
      PipelineErrorCode.Unavailable,
    );
    const lost = RepeatVisitSystem.settled(
      saving(ready(5)),
      PipelineErrorCode.SlotUnavailable,
    );
    const rows = deepFreeze([saved, retry, skipped, taken, unchecked, lost]);
    expect(RepeatVisitSystem.summary(rows)).toEqual({
      selected: 1,
      saved: 1,
      retry: 1,
      unavailable: 3,
      skipped: 1,
    });
    const next = rows
      .filter(RepeatVisitSystem.canSubmit)
      .map(RepeatVisitSystem.request);
    expect(next).toEqual([RepeatVisitSystem.request(checking(1))]);
    expect(next[0]?.bookedFromAppointmentId).toBeNull();
    const resolved = RepeatVisitSystem.settled(saving(retry), null);
    expect(RepeatVisitSystem.settled(resolved, PipelineErrorCode.Unknown)).toBe(
      resolved,
    );
    expect(
      RepeatVisitSystem.summary([
        saved,
        resolved,
        skipped,
        taken,
        unchecked,
        lost,
      ]),
    ).toEqual({
      selected: 0,
      saved: 2,
      retry: 0,
      unavailable: 3,
      skipped: 1,
    });
  });
});
