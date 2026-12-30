import { describe, expect, it } from 'vitest';
import {
  RebookAction,
  RebookTrial,
} from '@creativo/domains/analytics/components';
import { SeatOutcome } from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  CustomerId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  blockedUserFixture,
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { RebookTrialSystem as S } from './rebook-trial.system';

const relative = (days: number) => UtcEpochMs.plusDays(now, days);
const worked = (stamp: UtcEpochMs) =>
  appointmentFixture({
    seats: [seatFixture({ outcome: SeatOutcome.worked(stamp) })],
    utcEpochMs: stamp,
  });
const trial = {
  id: ids.customer,
  reminderEnabled: true,
  revision: 1,
  delayed: false,
  optedInAtUtcMs: now,
  withdrawnAtUtcMs: null,
  enrolledAtUtcMs: null,
  sourceAppointmentId: null,
  offeredAtUtcMs: null,
};
const input = {
  callerUserId: ids.client,
  customerId: ids.customer,
  delayed: false,
  now,
  trial,
  visits: [worked(relative(-42))],
  account: registeredUserFixture({ id: ids.client }),
  customer: customerFixture({ id: ids.customer, userId: ids.client }),
  rebookAction: RebookAction.Check,
  revision: 0,
};
const enrolled = {
  ...trial,
  enrolledAtUtcMs: now,
  sourceAppointmentId: ids.appointment,
  offeredAtUtcMs: now,
};
const follow = {
  ...worked(relative(10)),
  id: AppointmentId.of('return-visit'),
  bookedAtUtcMs: relative(2),
};

describe('rebooking trial', () => {
  it('decides without changing any input, at the exact six-week boundary', () => {
    const before = structuredClone(input);
    const plan = unwrapOk(S.decide(input));
    expect(unwrapOk(S.decide(input))).toEqual(plan);
    expect(input).toEqual(before);
    expect(plan.offer).toBe(true);
    expect(plan.writes).toHaveLength(1);
    expect(
      unwrapOk(S.decide({ ...input, now: UtcEpochMs.plusMs(now, -1) })).offer,
    ).toBe(false);
    expect(
      unwrapOk(S.decide({ ...input, trial: enrolled })).writes,
    ).toHaveLength(0);
  });
  it('suppresses upcoming bookings, incomplete histories, withdrawals and recent service', () => {
    for (const visits of [
      [],
      [...input.visits, appointmentFixture({ utcEpochMs: relative(3) })],
      [...input.visits, worked(relative(-5))],
      [...input.visits, appointmentFixture({ utcEpochMs: relative(-1) })],
    ]) {
      expect(unwrapOk(S.decide({ ...input, visits })).offer).toBe(false);
    }
    expect(
      unwrapOk(
        S.decide({ ...input, trial: { ...trial, reminderEnabled: false } }),
      ).writes,
    ).toEqual([]);
  });
  it('admits a long-time regular but refuses someone else’s record or consent', () => {
    const visits = Array.from({ length: 50 }, (_, i) =>
      worked(relative(-45 - i)),
    );
    expect(unwrapOk(S.decide({ ...input, visits })).offer).toBe(true);
    const id = CustomerId.of('another-customer');
    expect(S.decide({ ...input, trial: { ...trial, id } }).ok).toBe(false);
    expect(S.decide({ ...input, customer: { ...input.customer, id } }).ok).toBe(
      false,
    );
  });
  it('rejects a blocked or missing account and refuses stale consent changes', () => {
    const blocked = blockedUserFixture({
      id: ids.client,
      blockedUntilUtcMs: relative(1),
    });
    expect(S.decide({ ...input, account: blocked }).ok).toBe(false);
    expect(S.decide({ ...input, account: null }).ok).toBe(false);
    expect(
      S.decide({ ...input, rebookAction: RebookAction.Disable, revision: 0 })
        .ok,
    ).toBe(false);
  });
  it('delays the control and checks eligibility again when the observation window closes', () => {
    const control = { ...trial, delayed: true };
    expect(unwrapOk(S.decide({ ...input, trial: control }))).toMatchObject({
      offer: false,
      finished: false,
    });
    const waiting = {
      ...control,
      enrolledAtUtcMs: now,
      sourceAppointmentId: ids.appointment,
    };
    expect(
      unwrapOk(S.decide({ ...input, trial: waiting, now: relative(41) }))
        .writes,
    ).toEqual([]);
    expect(
      unwrapOk(S.decide({ ...input, trial: waiting, now: relative(42) })).offer,
    ).toBe(true);
    expect(
      unwrapOk(
        S.decide({
          ...input,
          trial: waiting,
          now: relative(42),
          visits: [follow],
        }),
      ).offer,
    ).toBe(false);
  });
  it('counts completed new returns once after observation, excluding withdrawals, prebookings and reversals', () => {
    const early = { trial: enrolled, visits: [follow, follow] };
    const delayed = {
      trial: { ...enrolled, delayed: true, offeredAtUtcMs: null },
      visits: [{ ...follow, bookedAtUtcMs: relative(-1) }],
    };
    const out = {
      trial: { ...enrolled, reminderEnabled: false },
      visits: [follow],
    };
    const samples = [early, delayed, out];
    const before = structuredClone(samples);
    expect(S.report(samples, relative(41), false)).toMatchObject({
      pending: 2,
      excluded: 1,
    });
    const summary = S.report(samples, relative(42), true);
    expect(S.report(samples, relative(42), true)).toEqual(summary);
    expect(samples).toEqual(before);
    expect(summary).toEqual({
      immediate: 1,
      immediateWorked: 1,
      delayed: 1,
      delayedWorked: 0,
      excluded: 1,
      pending: 0,
      limited: true,
    });
    expect(RebookTrial.difference(summary)).toBe(1);
    expect(
      S.report(
        [{ trial: enrolled, visits: [{ ...follow, seats: [seatFixture()] }] }],
        relative(43),
        false,
      ).immediateWorked,
    ).toBe(0);
  });
  it('keeps incomplete samples and late returns out of the comparison', () => {
    const visits = Array.from({ length: 51 }, () => follow);
    const late = {
      ...follow,
      seats: [seatFixture({ outcome: SeatOutcome.worked(relative(42)) })],
    };
    const summary = S.report(
      [
        { trial: enrolled, visits },
        { trial: enrolled, visits: [late] },
        {
          trial: { ...enrolled, optedInAtUtcMs: relative(1) },
          visits: [follow],
        },
      ],
      relative(44),
      false,
    );
    expect(summary).toMatchObject({
      immediate: 1,
      immediateWorked: 0,
      excluded: 2,
    });
    expect(RebookTrial.difference(summary)).toBeNull();
  });
  it('rejects invalid answers, unbounded samples and malformed consent documents', () => {
    expect(RebookTrial.isTrial(trial)).toBe(true);
    expect(
      RebookTrial.isTrial({ ...enrolled, sourceAppointmentId: null }),
    ).toBe(false);
    expect(RebookTrial.isTrial({ ...trial, reminderEnabled: false })).toBe(
      false,
    );
    expect(
      RebookTrial.decode({
        reminderEnabled: false,
        offer: true,
        revision: 0,
        finished: false,
      }).ok,
    ).toBe(false);
    const report = S.report([], now, false);
    expect(RebookTrial.decodeReport(report).ok).toBe(true);
    expect(RebookTrial.decodeReport({ ...report, immediateWorked: 1 }).ok).toBe(
      false,
    );
    expect(RebookTrial.decodeReport({ ...report, pending: 101 }).ok).toBe(
      false,
    );
  });
});
