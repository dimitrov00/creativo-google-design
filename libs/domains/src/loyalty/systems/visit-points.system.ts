import { SeatSubject } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  AchievementRuleId,
  type AppointmentId,
  CorrelationId,
  CustomerId,
  JournalEntryId,
  JournalEventId,
  LocalDate,
  Result,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import { Actor, SystemSource } from '@creativo/domains/identity/components';
import {
  JournalEffect,
  JournalEffectRecord,
  JournalSource,
  JournalSourceRecord,
  JournalVisibility,
  LabelCode,
  Points,
  PublicLabel,
} from '@creativo/domains/loyalty/components';
import type {
  JournalEntry,
  LoyaltyAccount,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import { type AwardMoment, PointsAwardSystem } from './points-award.system';

/** Injected by the caller. There is deliberately no default earn rate. */
export type VisitPointsPolicy = {
  readonly effectiveFrom: LocalDate;
  readonly points: Points;
  readonly version: number;
};

/** One change per person. A negative change always names the original credit. */
export type VisitPointsChange = {
  readonly version: number;
  readonly points: Points;
  readonly appointmentId: AppointmentId;
  readonly customerId: CustomerId;
  readonly previousSeq: number;
  readonly reverses: JournalEntryId | null;
};

type Credit = JournalEntry &
  JournalSourceRecord.Rule &
  JournalEffectRecord.Points;
const RULE = AchievementRuleId.of('worked-visit');
const HISTORY_LIMIT = 200;

function invalid(reason: string): Result<never, RepositoryError> {
  return Result.err(
    RepositoryError.malformed(Collections.ClientJournal, reason),
  );
}

function validAmount(amount: number): boolean {
  return Number.isSafeInteger(amount) && amount > 0;
}

function validPolicy(policy: VisitPointsPolicy): boolean {
  return (
    LocalDate.is(policy.effectiveFrom) &&
    validAmount(policy.points) &&
    validAmount(policy.version)
  );
}

function inForce(policy: VisitPointsPolicy, day: LocalDate): boolean {
  return LocalDate.compare(day, policy.effectiveFrom) >= 0;
}

/** Compensate with an adjustment. A spent award can leave a signed debt.
 * The original credit, lifetime spend and every other projection stay intact.
 */
function reverse(
  change: VisitPointsChange,
  account: LoyaltyAccount,
  moment: AwardMoment,
  awardKey: string,
  correlationId: CorrelationId,
  eventId: JournalEventId,
): readonly WriteOp[] {
  const { customerId, points, appointmentId, reverses, version } = change;
  const balance = account.balance - points;
  const seq = account.seq + 1;
  const entry: JournalEntry = {
    id: JournalEntryId.forEntry(customerId, seq),
    customerId,
    seq,
    utcEpochMs: moment.nowUtcMs,
    localDate: moment.localDate,
    reverses,
    correlationId,
    idempotencyKey: awardKey,
    journalVisibility: JournalVisibility.Client,
    labelCode: LabelCode.PointsReversed,
    labelParams: [{ name: 'points', value: points }],
    balanceAfter: balance,
    appointmentId,
    ...Actor.system(SystemSource.LoyaltyEngine),
    ...JournalSourceRecord.rule({ ruleId: RULE, version }, awardKey, eventId),
    ...JournalEffectRecord.points(-points),
  };
  const { id, ...body } = entry;
  return [
    WriteOp.create([Collections.ClientJournal, id], body),
    WriteOp.update([Collections.LoyaltyAccounts, customerId], {
      balance,
      lifetimeAdjusted: account.lifetimeAdjusted - points,
      seq,
      version: account.version + 1,
      updatedAtUtcMs: moment.nowUtcMs,
    }),
  ];
}

/** The latest stored appointment and its append-only history are authoritative.
 * Replaying an older event cannot undo the outcome that is stored now.
 */
export const VisitPointsSystem = {
  HISTORY_LIMIT,

  /** Expose only today's verified rate, never a future policy or an assumed default. */
  rateOn(
    policy: VisitPointsPolicy | null,
    day: LocalDate | null,
  ): Points | null {
    return policy && day && validPolicy(policy) && inForce(policy, day)
      ? policy.points
      : null;
  },

  changes(
    appointmentId: AppointmentId,
    appointment: Appointment | null,
    history: readonly JournalEntry[],
    policy: VisitPointsPolicy,
  ): Result<readonly VisitPointsChange[], RepositoryError> {
    if (!validPolicy(policy)) {
      return invalid('visitPointsPolicy');
    }
    if (appointment && appointment.id !== appointmentId)
      return invalid('appointmentId');
    // A truncated history cannot prove eligibility. Never award from one.
    if (history.length > HISTORY_LIMIT)
      return invalid('visitPointsHistoryLimit');

    const worked = new Set<CustomerId>();
    if (appointment?.bookingStatus === BookingStatus.Completed) {
      for (const seat of appointment.seats) {
        if (
          seat.attendanceState === AttendanceState.Worked &&
          seat.seatSubject !== SeatSubject.Anonymous
        )
          worked.add(seat.subjectCustomerId);
      }
    }

    // Validate the alternating grant / compensation chain in each account's
    // own sequence, independent of delivery order and other rules' rows.
    const last = new Map<CustomerId, Credit>();
    for (const entry of [...history].sort((a, b) => a.seq - b.seq)) {
      if (
        entry.appointmentId !== appointmentId ||
        entry.journalEffect !== JournalEffect.Points
      )
        continue;
      if (
        entry.journalSource !== JournalSource.Rule ||
        entry.sourceRuleId !== RULE
      ) {
        // The development seed can contain per-service visit earnings.
        // A second earning model must never silently pay the same visit.
        // A points payment for an achievement level belongs to that level.
        if (
          entry.labelCode === LabelCode.PointsRule &&
          (!Array.isArray(entry.labelParams) ||
            !entry.labelParams.some(
              (param) =>
                param?.name === 'seriesId' &&
                typeof param.value === 'string' &&
                param.value.length > 0,
            ))
        )
          return invalid('visitPointsOtherRule');
        continue;
      }
      const previous = last.get(entry.customerId);
      if (
        !CustomerId.is(entry.customerId) ||
        !validAmount(entry.seq) ||
        entry.id !== JournalEntryId.forEntry(entry.customerId, entry.seq) ||
        !validAmount(entry.sourceRuleVersion) ||
        !Number.isSafeInteger(entry.pointsDelta) ||
        entry.pointsDelta === 0 ||
        (previous && entry.seq <= previous.seq)
      )
        return invalid('visitPointsEntry');
      if (previous && previous.reverses === null) {
        if (
          entry.reverses !== previous.id ||
          entry.pointsDelta !== -previous.pointsDelta ||
          entry.sourceRuleVersion !== previous.sourceRuleVersion
        ) {
          return invalid('visitPointsCompensation');
        }
      } else if (
        entry.reverses !== null ||
        entry.pointsDelta <= 0 ||
        (previous &&
          (entry.pointsDelta !== -previous.pointsDelta ||
            entry.sourceRuleVersion !== previous.sourceRuleVersion))
      ) {
        return invalid('visitPointsCredit');
      }
      last.set(entry.customerId, entry);
    }

    const changes: VisitPointsChange[] = [];
    for (const [customerId, prior] of last) {
      const completed = worked.delete(customerId);
      const paid = prior.reverses === null;
      if (completed === paid) continue;
      // Re-completion restores the original terms, never today's rate.
      changes.push({
        appointmentId,
        customerId,
        previousSeq: prior.seq,
        reverses: paid ? prior.id : null,
        version: prior.sourceRuleVersion,
        points: Points.of(Math.abs(prior.pointsDelta)),
      });
    }
    // The local service day, never a delayed trigger's wall clock, determines
    // eligibility. Existing credits still unwind or restore on their own terms.
    if (!appointment || !inForce(policy, appointment.localDate))
      return Result.ok(changes);
    for (const customerId of worked) {
      changes.push({
        appointmentId,
        customerId,
        previousSeq: 0,
        reverses: null,
        points: policy.points,
        version: policy.version,
      });
    }
    return Result.ok(changes);
  },

  writes(
    change: VisitPointsChange,
    customer: Customer | null,
    stored: LoyaltyAccount | null,
    tiers: readonly TierDefinition[],
    moment: AwardMoment,
  ): Result<readonly WriteOp[], RepositoryError> {
    if (customer === null || customer.erasureStatus !== ErasureStatus.None) {
      return Result.ok([]);
    }
    const {
      appointmentId,
      customerId,
      points,
      version,
      previousSeq,
      reverses,
    } = change;
    const account =
      stored ?? PointsAwardSystem.open(customerId, tiers, moment.nowUtcMs);
    if (
      customer.id !== customerId ||
      account.id !== customerId ||
      account.customerId !== customerId ||
      account.seq < previousSeq ||
      !Number.isSafeInteger(account.balance) ||
      !Number.isSafeInteger(account.lifetimeEarned) ||
      !Number.isSafeInteger(account.lifetimeSpent) ||
      !Number.isSafeInteger(account.lifetimeAdjusted) ||
      account.lifetimeEarned < 0 ||
      account.lifetimeSpent < 0 ||
      account.balance !==
        account.lifetimeEarned +
          account.lifetimeAdjusted -
          account.lifetimeSpent ||
      !validAmount(account.seq + 1) ||
      !validAmount(account.version + 1) ||
      !Number.isSafeInteger(account.balance + (reverses ? -points : points)) ||
      !Number.isSafeInteger(
        reverses
          ? account.lifetimeAdjusted - points
          : account.lifetimeEarned + points,
      )
    )
      return invalid('visitPointsAccount');

    const correlationId = CorrelationId.of(`appt:${appointmentId}`);
    const awardKey = JSON.stringify([
      RULE,
      appointmentId,
      customerId,
      previousSeq,
    ]);
    const eventId = JournalEventId.of(awardKey);
    if (reverses !== null) {
      return Result.ok(
        reverse(change, account, moment, awardKey, correlationId, eventId),
      );
    }
    const paid = PointsAwardSystem.award(
      account,
      {
        points,
        rule: { ruleId: RULE, version },
        awardKey,
        eventId,
        correlationId,
        label: PublicLabel.of(LabelCode.PointsRule, [
          { name: 'rule', value: RULE },
          { name: 'points', value: points },
        ]),
      },
      moment,
    );
    return Result.ok(
      PointsAwardSystem.writesOf(
        {
          account: paid.account,
          entry: { ...paid.entry, appointmentId },
        },
        stored === null,
      ),
    );
  },
} as const;
