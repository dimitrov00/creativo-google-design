import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  BarberId,
  CustomerId,
  FeedbackId,
  MonthKey,
  Result,
  SeatId,
  ServiceId,
  StoredFields,
  Tag,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const FeedbackAction = {
  View: 'VIEW',
  Save: 'SAVE',
  Request: 'REQUEST',
  Hide: 'HIDE',
  Delete: 'DELETE',
  Inbox: 'INBOX',
  Claim: 'CLAIM',
  Release: 'RELEASE',
  Review: 'REVIEW',
} as const;
export type FeedbackAction =
  (typeof FeedbackAction)[keyof typeof FeedbackAction];

export const FeedbackDecision = {
  Approve: 'APPROVE',
  Reject: 'REJECT',
  Remove: 'REMOVE',
  Reply: 'REPLY',
} as const;
export type FeedbackDecision =
  (typeof FeedbackDecision)[keyof typeof FeedbackDecision];

export const FeedbackStatus = {
  Private: 'PRIVATE',
  Pending: 'PENDING',
  Published: 'PUBLISHED',
  Declined: 'DECLINED',
} as const;
export type FeedbackStatus =
  (typeof FeedbackStatus)[keyof typeof FeedbackStatus];

/** Publication is deliberately absent from the draft. Only a separate
 * request for the exact saved revision can enter moderation. */
export type FeedbackCall = FeedbackCall.Client | FeedbackCall.Lead;

const field = StoredFields.field;
function rating(value: unknown): value is FeedbackCall.Score {
  return (
    value === 1 || value === 2 || value === 3 || value === 4 || value === 5
  );
}
function note(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.length <= 500 &&
      value.trim().length > 0)
  );
}
function row(raw: unknown): raw is FeedbackCall.Row {
  return (
    FeedbackId.is(field(raw, 'id')) &&
    ServiceId.is(field(raw, 'serviceId')) &&
    BarberId.is(field(raw, 'barberId')) &&
    SeatId.is(field(raw, 'seatId')) &&
    rating(field(raw, 'rating')) &&
    note(field(raw, 'message')) &&
    note(field(raw, 'reply')) &&
    note(field(raw, 'reason')) &&
    Tag.has(FeedbackStatus, field(raw, 'feedbackStatus')) &&
    UtcEpochMs.is(field(raw, 'updatedAtUtcMs')) &&
    typeof field(raw, 'current') === 'boolean' &&
    typeof field(raw, 'recipientName') === 'string'
  );
}
export const FeedbackCall = {
  PAGE: 20,
  WINDOW: 30,
  SCORES: [1, 2, 3, 4, 5],
  rating,
  note,
  validStored(raw: unknown): boolean {
    const data = CallAnswer.read(raw);
    return (
      !!data &&
      row({ ...data, current: true }) &&
      AppointmentId.is(field(raw, 'appointmentId')) &&
      UtcEpochMs.is(field(raw, 'workedAtUtcMs')) &&
      CustomerId.is(field(raw, 'subjectCustomerId')) &&
      UserId.is(field(raw, 'subjectUserId')) &&
      UserId.is(field(raw, 'leadUserId')) &&
      StoredFields.isCount(field(raw, 'visitRevision'))
    );
  },
  decode(raw: unknown): Result<FeedbackCall.Panel, PipelineError> {
    const leadName = field(raw, 'leadName');
    const recipient = field(raw, 'recipient');
    const assigned = field(raw, 'assigned');
    const more = field(raw, 'more');
    const rows = field(raw, 'rows');
    return (leadName === null || typeof leadName === 'string') &&
      (recipient === null || FeedbackId.is(recipient)) &&
      typeof assigned === 'boolean' &&
      typeof more === 'boolean' &&
      StoredFields.isArrayOf(rows, row) &&
      rows.length <= FeedbackCall.PAGE
      ? Result.ok({ leadName, recipient, assigned, more, rows })
      : CallAnswer.unusable();
  },
  decodeRatings(raw: unknown): Result<FeedbackCall.Ratings, PipelineError> {
    const buckets = field(raw, 'buckets');
    const latest = field(raw, 'latest');
    if (latest !== null && !MonthKey.is(latest)) return CallAnswer.unusable();
    return StoredFields.isArrayOf(buckets, StoredFields.isCount) &&
      buckets.length === 5 &&
      buckets.reduce((total, n) => total + n, 0) <= FeedbackCall.WINDOW &&
      (latest === null
        ? buckets.every((n) => n === 0)
        : buckets.some((n) => n > 0))
      ? Result.ok({ buckets, latest })
      : CallAnswer.unusable();
  },
  summary({ buckets }: FeedbackCall.Ratings) {
    const count = buckets.reduce((total, n) => total + n, 0);
    const total = buckets.reduce((sum, n, index) => sum + n * (index + 1), 0);
    return { count, average: count === 0 ? null : total / count };
  },
} as const;

export namespace FeedbackCall {
  export type Score = 1 | 2 | 3 | 4 | 5;
  export type Draft = {
    readonly seatId: SeatId;
    readonly rating: Score;
    readonly message: string | null;
  };
  export type Client = { readonly appointmentId: AppointmentId } & (
    | { readonly feedbackAction: typeof FeedbackAction.View }
    | (Draft & {
        readonly feedbackAction: typeof FeedbackAction.Save;
        readonly recipient: FeedbackId;
        readonly visitRevision: number;
        readonly expected: UtcEpochMs | null;
      })
    | {
        readonly feedbackAction:
          | typeof FeedbackAction.Request
          | typeof FeedbackAction.Hide
          | typeof FeedbackAction.Delete;
        readonly expected: UtcEpochMs;
      }
  );
  export type Lead =
    | {
        readonly feedbackAction: typeof FeedbackAction.Inbox;
        readonly afterId: FeedbackId | null;
        readonly afterStamp: UtcEpochMs | null;
      }
    | { readonly feedbackAction: typeof FeedbackAction.Claim }
    | { readonly feedbackAction: typeof FeedbackAction.Release }
    | {
        readonly feedbackAction: typeof FeedbackAction.Review;
        readonly id: FeedbackId;
        readonly expected: UtcEpochMs;
        readonly decision: FeedbackDecision;
        readonly text: string | null;
      };
  /** A lead never receives a customer id, account id, name, or appointment reference. */
  export type Entry = Draft & {
    readonly id: FeedbackId;
    readonly serviceId: ServiceId;
    readonly barberId: BarberId;
    readonly reply: string | null;
    readonly reason: string | null;
    readonly recipientName: string;
    readonly feedbackStatus: FeedbackStatus;
    readonly updatedAtUtcMs: UtcEpochMs;
  };
  export type Row = Entry & { readonly current: boolean };
  export type Panel = {
    readonly leadName: string | null;
    readonly recipient: FeedbackId | null;
    readonly assigned: boolean;
    readonly rows: readonly Row[];
    readonly more: boolean;
  };
  export type Scope = {
    readonly serviceId: ServiceId;
    readonly barberId: BarberId | null;
  };
  export type Ratings = {
    readonly buckets: readonly number[];
    readonly latest: MonthKey | null;
  };
}
