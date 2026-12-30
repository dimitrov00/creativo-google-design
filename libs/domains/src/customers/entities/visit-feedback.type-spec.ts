import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  FeedbackId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { FeedbackLead, VisitFeedback } from './visit-feedback.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const feedbackExists: IsNever<VisitFeedback> = false;
export const feedbackFlat: AllTrue<NoNested<VisitFeedback>> = true;
export const leadExists: IsNever<FeedbackLead> = false;
export const leadFlat: AllTrue<NoNested<FeedbackLead>> = true;
declare const feedback: VisitFeedback;
export const thread: FeedbackId = feedback.id;
// @ts-expect-error A thread token is not the recipient's account.
export const mistakenIdentity: UserId = feedback.id;
