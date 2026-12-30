import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackDecision,
} from '@creativo/domains/customers/components';
import type { VisitFeedbackCommand } from '@creativo/domains/customers/pipelines';
import {
  AppointmentId,
  BarberId,
  FeedbackId,
  Result,
  SeatId,
  ServiceId,
  StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Role, Roles } from '@creativo/domains/identity/components';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { payloadOf, type WireRequest } from './wire-read';

const invalid = () => Result.err(PrivacyError.invalidInput('feedback'));

export function decodeReadServiceRatings(
  request: WireRequest,
): Result<FeedbackCall.Scope, EdgeError> {
  const data = payloadOf(request);
  const serviceId = data['serviceId'],
    barberId = data['barberId'];
  if (
    Object.keys(data).some(
      (key) => !['serviceId', 'barberId', 'operationId'].includes(key),
    ) ||
    !ServiceId.is(serviceId) ||
    (barberId !== null && !BarberId.is(barberId))
  )
    return invalid();
  return Result.ok({ serviceId, barberId });
}

export function decodeVisitFeedback(
  request: WireRequest,
): Result<VisitFeedbackCommand, EdgeError> {
  const uid = callerUserId(request);
  if (!uid) return Result.err(PrivacyError.unauthenticated());
  const data = payloadOf(request);
  const callerRoles = callerKnownRoles(request);
  const actor = { callerUserId: uid, callerRoles };
  const feedbackAction = data['feedbackAction'];
  const appointmentId = data['appointmentId'];
  const expected = data['expected'];
  const only = (...keys: string[]) =>
    Object.keys(data).every(
      (key) =>
        key === 'feedbackAction' || key === 'operationId' || keys.includes(key),
    );
  if (!Tag.has(A, feedbackAction)) return invalid();
  if (
    feedbackAction === A.View &&
    AppointmentId.is(appointmentId) &&
    only('appointmentId')
  )
    return Result.ok({ ...actor, feedbackAction, appointmentId });
  if (feedbackAction === A.Save) {
    const rating = data['rating'],
      seatId = data['seatId'],
      message = data['message'];
    const recipient = data['recipient'],
      visitRevision = data['visitRevision'];
    if (
      !only(
        'appointmentId',
        'recipient',
        'seatId',
        'rating',
        'message',
        'expected',
        'visitRevision',
      ) ||
      !AppointmentId.is(appointmentId) ||
      !FeedbackId.is(recipient) ||
      !SeatId.is(seatId) ||
      !StoredFields.isCount(visitRevision) ||
      !FeedbackCall.rating(rating) ||
      !FeedbackCall.note(message) ||
      (expected !== null && !UtcEpochMs.is(expected))
    )
      return invalid();
    return Result.ok({
      ...actor,
      feedbackAction,
      appointmentId,
      recipient,
      seatId,
      rating,
      message,
      expected,
      visitRevision,
    });
  }
  if (
    feedbackAction === A.Hide ||
    feedbackAction === A.Request ||
    feedbackAction === A.Delete
  ) {
    if (
      !only('appointmentId', 'expected') ||
      !AppointmentId.is(appointmentId) ||
      !UtcEpochMs.is(expected)
    )
      return invalid();
    return Result.ok({ ...actor, feedbackAction, appointmentId, expected });
  }
  if (!callerRoles.includes(Role.Admin) || !Roles.readsClientWords(callerRoles))
    return Result.err(PrivacyError.forbidden());
  if ((feedbackAction === A.Claim || feedbackAction === A.Release) && only())
    return Result.ok({ ...actor, feedbackAction });
  if (feedbackAction === A.Inbox && only('afterId', 'afterStamp')) {
    const afterId = data['afterId'],
      afterStamp = data['afterStamp'];
    if (afterId === null && afterStamp === null)
      return Result.ok({ ...actor, feedbackAction, afterId, afterStamp });
    if (FeedbackId.is(afterId) && UtcEpochMs.is(afterStamp))
      return Result.ok({ ...actor, feedbackAction, afterId, afterStamp });
  }
  if (
    feedbackAction === A.Review &&
    only('id', 'expected', 'decision', 'text')
  ) {
    const id = data['id'],
      decision = data['decision'],
      text = data['text'];
    if (
      FeedbackId.is(id) &&
      Tag.has(FeedbackDecision, decision) &&
      FeedbackCall.note(text) &&
      UtcEpochMs.is(expected)
    )
      return Result.ok({
        ...actor,
        feedbackAction,
        id,
        decision,
        text,
        expected,
      });
  }
  return invalid();
}
