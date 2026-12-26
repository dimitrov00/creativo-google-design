import {
  InvitationId,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import { EngagementError } from '@creativo/domains/loyalty/errors';
import type {
  CreateInvitationCommand,
  RedeemInvitationCommand,
} from '@creativo/domains/team/pipelines';
import type { EdgeError } from '../edge';
import { callerUserId } from '../lib/booking/caller-roles';
import { payloadOf, type WireRequest } from './wire-read';

/**
 * THE TWO INVITATION CALLABLES' WIRE — `createInvitation` and
 * `redeemInvitation` (flip-3 plan F3-2, Phase 4a 4A-3 (5);
 * `docs/design-research/referral-rewards-design.md`). Making one asks for
 * nothing: the inviter is the VERIFIED caller, and whatever a payload says
 * is not read. Accepting one is the call component `InvitationCall`
 * (`{ invitationId }`), its referee the VERIFIED caller too, read FIRST (no
 * session → `ENGAGEMENT_INVITATION_UNAUTHENTICATED`). The answers are
 * `InvitationCall.Created` and `.Redeemed`, the pipelines' own, wired as
 * they are; a refusal is its domains struct (`refusalOf`).
 */

export function decodeCreateInvitation(
  request: WireRequest,
): Result<CreateInvitationCommand, EdgeError> {
  const inviter = callerUserId(request);
  return inviter === null
    ? Result.err(EngagementError.invitationUnauthenticated())
    : Result.ok({ callerUserId: inviter });
}

export function decodeRedeemInvitation(
  request: WireRequest,
): Result<RedeemInvitationCommand, EdgeError> {
  const referee = callerUserId(request);
  if (referee === null) {
    return Result.err(EngagementError.invitationUnauthenticated());
  }
  // Anything that is no string reads as none — never `String`-coerced into an id.
  const raw = StoredFields.field(payloadOf(request), 'invitationId');
  const invitationId = InvitationId.parse(typeof raw === 'string' ? raw : '');
  if (!invitationId.ok) return Result.err(invitationId.error);
  return Result.ok({
    invitationId: invitationId.value,
    refereeUserId: referee,
  });
}
