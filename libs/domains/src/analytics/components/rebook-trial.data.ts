import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  Result,
  StoredFields,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const RebookAction = {
  Read: 'READ',
  Enable: 'ENABLE',
  Disable: 'DISABLE',
  Check: 'CHECK',
} as const;
export type RebookAction = (typeof RebookAction)[keyof typeof RebookAction];

/** One in-app trial. The first qualifying lapse starts a 42-day observation
 * window. A fifth of participants get the same offer after that window. */
export type RebookTrial = {
  readonly reminderEnabled: boolean;
  readonly revision: number;
  readonly optedInAtUtcMs: UtcEpochMs;
  readonly withdrawnAtUtcMs: UtcEpochMs | null;
  readonly enrolledAtUtcMs: UtcEpochMs | null;
  readonly sourceAppointmentId: AppointmentId | null;
  readonly delayed: boolean;
  readonly offeredAtUtcMs: UtcEpochMs | null;
};

export const RebookTrial = {
  DAYS: 42,
  SAMPLE: 100,
  HISTORY: 50,
  isTrial(raw: unknown): raw is RebookTrial {
    const field = (name: string) => StoredFields.field(raw, name);
    const start = field('enrolledAtUtcMs');
    const offer = field('offeredAtUtcMs');
    const source = field('sourceAppointmentId');
    const revision = field('revision');
    const withdrawn = field('withdrawnAtUtcMs');
    return (
      typeof field('reminderEnabled') === 'boolean' &&
      typeof field('delayed') === 'boolean' &&
      StoredFields.isCount(revision) &&
      revision > 0 &&
      UtcEpochMs.is(field('optedInAtUtcMs')) &&
      (field('reminderEnabled')
        ? withdrawn === null
        : UtcEpochMs.is(withdrawn)) &&
      (start === null
        ? source === null && offer === null
        : UtcEpochMs.is(start) &&
          AppointmentId.is(source) &&
          (offer === null
            ? field('delayed') === true
            : UtcEpochMs.is(offer) && UtcEpochMs.compare(offer, start) >= 0))
    );
  },
  decode(raw: unknown): Result<RebookTrial.State, PipelineError> {
    const answer = CallAnswer.read(raw);
    const reminderEnabled = StoredFields.field(answer, 'reminderEnabled');
    const revision = StoredFields.field(answer, 'revision');
    const offer = StoredFields.field(answer, 'offer');
    const finished = StoredFields.field(answer, 'finished');
    return typeof reminderEnabled === 'boolean' &&
      typeof offer === 'boolean' &&
      typeof finished === 'boolean' &&
      StoredFields.isCount(revision) &&
      (!offer || reminderEnabled)
      ? Result.ok({ reminderEnabled, revision, offer, finished })
      : CallAnswer.unusable();
  },
  decodeReport(raw: unknown): Result<RebookTrial.Report, PipelineError> {
    const answer = CallAnswer.read(raw);
    const immediate = StoredFields.field(answer, 'immediate');
    const immediateWorked = StoredFields.field(answer, 'immediateWorked');
    const delayed = StoredFields.field(answer, 'delayed');
    const delayedWorked = StoredFields.field(answer, 'delayedWorked');
    const pending = StoredFields.field(answer, 'pending');
    const excluded = StoredFields.field(answer, 'excluded');
    const limited = StoredFields.field(answer, 'limited');
    return StoredFields.isCount(immediate) &&
      StoredFields.isCount(immediateWorked) &&
      immediateWorked <= immediate &&
      StoredFields.isCount(delayed) &&
      StoredFields.isCount(delayedWorked) &&
      delayedWorked <= delayed &&
      StoredFields.isCount(pending) &&
      StoredFields.isCount(excluded) &&
      typeof limited === 'boolean' &&
      immediate + delayed + pending + excluded <= RebookTrial.SAMPLE
      ? Result.ok({
          immediate,
          immediateWorked,
          delayed,
          delayedWorked,
          pending,
          excluded,
          limited,
        })
      : CallAnswer.unusable();
  },
  difference(report: RebookTrial.Report): number | null {
    return report.immediate && report.delayed
      ? report.immediateWorked / report.immediate -
          report.delayedWorked / report.delayed
      : null;
  },
} as const;

export namespace RebookTrial {
  export type Request = {
    readonly rebookAction: RebookAction;
    readonly revision: number;
  };
  export type State = {
    readonly reminderEnabled: boolean;
    readonly revision: number;
    readonly offer: boolean;
    readonly finished: boolean;
  };
  export type Report = {
    readonly immediate: number;
    readonly immediateWorked: number;
    readonly delayed: number;
    readonly delayedWorked: number;
    readonly pending: number;
    readonly excluded: number;
    readonly limited: boolean;
  };
}
