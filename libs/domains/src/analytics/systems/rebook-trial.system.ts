import {
  RebookAction,
  RebookTrial,
} from '@creativo/domains/analytics/components';
import type { RebookTrialRecord } from '@creativo/domains/analytics/entities';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import { SeatSubject } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  type CustomerId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AccountLifecycle,
  RegistrationState,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';

type Plan = RebookTrial.State & { readonly writes: readonly WriteOp[] };
type Input = RebookTrial.Request & {
  readonly callerUserId: UserId;
  readonly customerId: CustomerId;
  readonly delayed: boolean;
  readonly customer: Customer | null;
  readonly account: User | null;
  readonly trial: RebookTrialRecord | null;
  readonly visits: readonly Appointment[];
  readonly now: UtcEpochMs;
};

function answer(
  trial: RebookTrial | null,
  offer = false,
  writes: readonly WriteOp[] = [],
): Plan {
  return {
    reminderEnabled: trial?.reminderEnabled ?? false,
    revision: trial?.revision ?? 0,
    offer,
    finished: trial?.offeredAtUtcMs != null,
    writes,
  };
}

function save(id: CustomerId, trial: RebookTrial, offer = false): Plan {
  return answer(trial, offer, [
    WriteOp.set([Collections.RebookTrials, id], trial),
  ]);
}

function eligible(input: Input) {
  // The range is newest first. Finding a worked seat in it means all
  // subsequent bookings are also in view, even for long-time regulars.
  let latest = null;
  let unsettled: UtcEpochMs | null = null;
  for (const visit of input.visits) {
    for (const seat of visit.seats) {
      if (
        seat.seatSubject !== SeatSubject.Account ||
        seat.subjectCustomerId !== input.customerId ||
        seat.subjectUserId !== input.callerUserId
      )
        continue;
      if (
        seat.attendanceState === AttendanceState.Scheduled &&
        (unsettled === null ||
          UtcEpochMs.compare(visit.utcEpochMs, unsettled) > 0)
      ) {
        unsettled = visit.utcEpochMs;
      }
      if (
        seat.attendanceState === AttendanceState.Worked &&
        (!latest || UtcEpochMs.compare(seat.workedAtUtcMs, latest.stamp) > 0)
      ) {
        latest = { id: visit.id, stamp: seat.workedAtUtcMs };
      }
    }
  }
  return latest &&
    (unsettled === null || UtcEpochMs.compare(unsettled, latest.stamp) < 0) &&
    UtcEpochMs.compare(
      input.now,
      UtcEpochMs.plusDays(latest.stamp, RebookTrial.DAYS),
    ) >= 0
    ? latest.id
    : null;
}

function decide(input: Input): Result<Plan, AnalyticsError> {
  const { account, customer, trial, customerId, now, rebookAction } = input;
  if (
    !account ||
    account.id !== input.callerUserId ||
    AccountLifecycle.isBlockedAt(account, now) ||
    account.registrationState !== RegistrationState.Registered ||
    !customer ||
    customer.id !== customerId ||
    (trial !== null && trial.id !== customerId) ||
    customer.userId !== input.callerUserId ||
    customer.erasureStatus !== ErasureStatus.None
  ) {
    return Result.err(AnalyticsError.unauthenticated());
  }
  if (rebookAction === RebookAction.Read) return Result.ok(answer(trial));
  if (rebookAction !== RebookAction.Check) {
    const reminderEnabled = rebookAction === RebookAction.Enable;
    if (reminderEnabled === (trial?.reminderEnabled ?? false))
      return Result.ok(answer(trial));
    if (
      (trial?.revision ?? 0) !== input.revision ||
      (reminderEnabled && trial?.offeredAtUtcMs != null)
    )
      return Result.err(AnalyticsError.invalidInput('revision'));
    return Result.ok(
      save(customerId, {
        reminderEnabled,
        revision: input.revision + 1,
        optedInAtUtcMs: reminderEnabled ? now : (trial?.optedInAtUtcMs ?? now),
        withdrawnAtUtcMs: reminderEnabled ? null : now,
        enrolledAtUtcMs: trial?.enrolledAtUtcMs ?? null,
        sourceAppointmentId: trial?.sourceAppointmentId ?? null,
        delayed: trial?.delayed ?? input.delayed,
        offeredAtUtcMs: trial?.offeredAtUtcMs ?? null,
      }),
    );
  }
  if (!trial?.reminderEnabled || trial.offeredAtUtcMs !== null)
    return Result.ok(answer(trial));
  const source = eligible(input);
  if (
    !source ||
    (trial.enrolledAtUtcMs !== null &&
      (trial.sourceAppointmentId !== source ||
        UtcEpochMs.compare(
          now,
          UtcEpochMs.plusDays(trial.enrolledAtUtcMs, RebookTrial.DAYS),
        ) < 0))
  )
    return Result.ok(answer(trial));
  const offer = !trial.delayed || trial.enrolledAtUtcMs !== null;
  return Result.ok(
    save(
      customerId,
      {
        reminderEnabled: true,
        revision: trial.revision,
        optedInAtUtcMs: trial.optedInAtUtcMs,
        withdrawnAtUtcMs: null,
        enrolledAtUtcMs: trial.enrolledAtUtcMs ?? now,
        sourceAppointmentId: source,
        delayed: trial.delayed,
        offeredAtUtcMs: offer ? now : null,
      },
      offer,
    ),
  );
}

type Sample = {
  readonly trial: RebookTrialRecord;
  readonly visits: readonly Appointment[];
};

/** Re-read actual attendance so no-shows, party companions and corrected
 * outcomes never count. Count each account once, only after the full window. */
function returned(
  { trial, visits }: Sample,
  start: UtcEpochMs,
  end: UtcEpochMs,
) {
  for (const visit of visits) {
    if (
      visit.bookedAtUtcMs === null ||
      visit.id === trial.sourceAppointmentId ||
      UtcEpochMs.compare(visit.bookedAtUtcMs, start) < 0 ||
      UtcEpochMs.compare(visit.bookedAtUtcMs, end) >= 0
    )
      continue;
    for (const seat of visit.seats) {
      if (
        seat.seatSubject === SeatSubject.Account &&
        seat.subjectCustomerId === trial.id &&
        seat.attendanceState === AttendanceState.Worked &&
        UtcEpochMs.compare(seat.workedAtUtcMs, visit.bookedAtUtcMs) >= 0 &&
        UtcEpochMs.compare(seat.workedAtUtcMs, end) < 0
      )
        return true;
    }
  }
  return false;
}

function report(
  samples: readonly Sample[],
  now: UtcEpochMs,
  limited: boolean,
): RebookTrial.Report {
  let immediate = 0,
    immediateWorked = 0,
    delayed = 0,
    delayedWorked = 0,
    pending = 0,
    excluded = 0;
  for (const sample of samples) {
    const { trial, visits } = sample;
    const start = trial.enrolledAtUtcMs;
    if (
      !trial.reminderEnabled ||
      !start ||
      UtcEpochMs.compare(trial.optedInAtUtcMs, start) > 0 ||
      visits.length > RebookTrial.HISTORY
    ) {
      excluded++;
      continue;
    }
    const end = UtcEpochMs.plusDays(start, RebookTrial.DAYS);
    if (UtcEpochMs.compare(now, end) < 0) {
      pending++;
      continue;
    }
    const worked = returned(sample, start, end);
    if (trial.delayed) {
      delayed++;
      if (worked) delayedWorked++;
    } else {
      immediate++;
      if (worked) immediateWorked++;
    }
  }
  return {
    immediate,
    immediateWorked,
    delayed,
    delayedWorked,
    pending,
    excluded,
    limited,
  };
}

export const RebookTrialSystem = {
  decide,
  report,
  delayed(digest: string): boolean {
    return Number.parseInt(digest.slice(0, 8), 16) % 5 === 0;
  },
  needsHistory(trial: RebookTrialRecord | null, action: RebookAction): boolean {
    return (
      action === RebookAction.Check &&
      trial?.reminderEnabled === true &&
      trial.offeredAtUtcMs === null
    );
  },
} as const;
