import type { InvitationCall } from '@creativo/domains/team/components';
import { ReferralStep } from '@creativo/domains/loyalty/components';
import { ReferralSystem } from '@creativo/domains/loyalty/systems';
import type { InviteVm } from './client-invite.vm';
import type { InviteWords } from './client-invite.words';

/** The way there, in the order a friend walks it. */
const STEPS = [
  ReferralStep.Joined,
  ReferralStep.Booked,
  ReferralStep.Completed,
] as const;

/**
 * The offer, before anybody has said yes. It names neither the inviter nor
 * the figure: the page knows only the code in its address until the server
 * has a signed-in person to answer.
 */
export function inviteOfferVm(words: InviteWords): InviteVm {
  return {
    title: words.offerTitle,
    from: null,
    lede: words.offerLede,
    progress: 0,
    steps: STEPS.map((id, index) => ({
      id,
      label: words.step[id],
      ordinal: `${index + 1}`,
      done: false,
      doneWord: null,
      nextWord: null,
    })),
  };
}

/** The invitation accepted: who sent it, what it brings, and where the friend stands. */
export function acceptedInviteVm(
  accepted: InvitationCall.Redeemed,
  words: InviteWords,
): InviteVm {
  const stepsDone = ReferralSystem.stepsDone(accepted.referralStep);
  return {
    title: words.acceptedTitle,
    from:
      accepted.inviterName === null ? null : words.from(accepted.inviterName),
    lede: words.acceptedLede(accepted.friendRewardPoints),
    progress: stepsDone / ReferralSystem.STEP_COUNT,
    steps: STEPS.map((id, index) => {
      const done = index < stepsDone;
      return {
        id,
        label: words.step[id],
        ordinal: null,
        done,
        doneWord: done ? words.done : null,
        nextWord: index === stepsDone ? words.next : null,
      };
    }),
  };
}
