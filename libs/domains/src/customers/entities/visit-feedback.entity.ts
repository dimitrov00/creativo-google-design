import type { FeedbackCall } from '@creativo/domains/customers/components';
import type {
  AppointmentId,
  CustomerId,
  FeedbackId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** One private thread. Only the anonymous score can be counted in the catalogue. */
export type VisitFeedback = FeedbackCall.Entry & {
  readonly appointmentId: AppointmentId;
  readonly subjectUserId: UserId;
  readonly subjectCustomerId: CustomerId;
  readonly leadUserId: UserId;
  readonly workedAtUtcMs: UtcEpochMs;
  readonly visitRevision: number;
};

export type FeedbackLead = {
  readonly id: FeedbackId;
  readonly leadUserId: UserId;
};
