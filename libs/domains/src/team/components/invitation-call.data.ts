import { InvitationId, Result } from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import { CallAnswer } from '@creativo/domains/contracts/components';
import {
  Points,
  type ReferralProgress,
  ReferralStep,
  type ReferralReward,
} from '@creativo/domains/loyalty/components';

/** THE INVITATION WIRE — `redeemInvitation`: which invitation the caller accepts. `createInvitation` asks for nothing: the caller is the inviter. */
export type InvitationCall = {
  readonly invitationId: InvitationId;
};

/** Reads one figure of the promise; `null` when it is no whole number of points. */
function pointsOf(
  answer: CallAnswer,
  key: keyof ReferralReward,
): Points | null {
  const whole = CallAnswer.whole(answer, key, 0);
  return whole === null ? null : Points.of(whole);
}

export const InvitationCall = {
  decodeCreated(raw: unknown): Result<InvitationCall.Created, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const invitationId = CallAnswer.parsed(
      answer,
      'invitationId',
      InvitationId.parse,
    );
    const inviterRewardPoints = pointsOf(answer, 'inviterRewardPoints');
    const friendRewardPoints = pointsOf(answer, 'friendRewardPoints');
    return invitationId === null ||
      inviterRewardPoints === null ||
      friendRewardPoints === null
      ? CallAnswer.unusable()
      : Result.ok({ invitationId, inviterRewardPoints, friendRewardPoints });
  },

  decodeRedeemed(raw: unknown): Result<InvitationCall.Redeemed, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const invitationId = CallAnswer.parsed(
      answer,
      'invitationId',
      InvitationId.parse,
    );
    const friendRewardPoints = pointsOf(answer, 'friendRewardPoints');
    const referralStep = CallAnswer.tag(answer, 'referralStep', ReferralStep);
    if (
      invitationId === null ||
      friendRewardPoints === null ||
      referralStep === null ||
      referralStep === ReferralStep.Completed
    ) {
      return CallAnswer.unusable();
    }
    return Result.ok({
      invitationId,
      inviterName: CallAnswer.text(answer, 'inviterName'),
      friendRewardPoints,
      referralStep,
    });
  },
} as const;

export namespace InvitationCall {
  /** The caller's invitation: the code to share and what it promises. */
  export type Created = InvitationCall & ReferralReward;
  /** What the friend has just accepted. */
  export type Redeemed = InvitationCall &
    ReferralProgress.Open & {
      /** The inviter's first name; `null` when their profile holds none. */
      readonly inviterName: string | null;
      readonly friendRewardPoints: Points;
    };
}
