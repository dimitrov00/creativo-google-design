import {
  ReferralReward,
  ReferralRewardOutcome,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import { ReferralSystem } from '@creativo/domains/loyalty/systems';
import {
  type InvitationCardVm,
  type InvitedFriendRowVm,
  ReferralAct,
  type ReferralSheetVm,
  type ReferralStepVm,
} from './client-referral.vm';
import type { ReferralWords } from './client-referral.words';

/** The way there, in the order a friend walks it. */
const STEPS = [
  ReferralStep.Joined,
  ReferralStep.Booked,
  ReferralStep.Completed,
] as const;

const progressOf = (friend: InvitedFriend): number =>
  ReferralSystem.stepsDone(friend.referralStep) / ReferralSystem.STEP_COUNT;

/** The friend has come, and the inviter has their points. */
const cameAndPaid = (friend: InvitedFriend): boolean =>
  friend.referralStep === ReferralStep.Completed &&
  friend.referralRewardOutcome === ReferralRewardOutcome.Paid;

/** The friend has come, and no points followed: the inviter was over the limit. */
const cameUnpaid = (friend: InvitedFriend): boolean =>
  friend.referralStep === ReferralStep.Completed &&
  friend.referralRewardOutcome !== ReferralRewardOutcome.Paid;

/** «30 точки за теб и 20 за приятеля ти, щом дойде за първи път.» */
export function invitationCardVm(
  reward: ReferralReward,
  words: ReferralWords,
): InvitationCardVm {
  return {
    title: words.title,
    pitch: words.pitch(reward.inviterRewardPoints, reward.friendRewardPoints),
  };
}

/** A friend's row: who they are, what is still ahead, and what came of it. */
export function invitedFriendRowVm(
  friend: InvitedFriend,
  words: ReferralWords,
): InvitedFriendRowVm {
  return {
    id: friend.id,
    name: friend.friendFirstName ?? words.unnamed,
    progress: progressOf(friend),
    line: cameUnpaid(friend)
      ? words.unpaidLine
      : words.line[friend.referralStep],
    reward: cameAndPaid(friend)
      ? `+${words.points(friend.inviterRewardPoints)}`
      : null,
  };
}

/** «Как става»: the three steps numbered, and what they bring. */
export function howItWorksVm(
  reward: ReferralReward,
  words: ReferralWords,
): ReferralSheetVm {
  return {
    friend: null,
    title: words.how,
    lede: words.howLede,
    steps: STEPS.map((id, index) => ({
      id,
      label: words.step[id],
      ordinal: `${index + 1}`,
      done: false,
      doneWord: null,
      nextWord: null,
    })),
    mine: words.points(reward.inviterRewardPoints),
    theirsLabel: words.theirs,
    theirs: words.points(reward.friendRewardPoints),
    limit: words.limit(ReferralReward.LIMIT_FRIENDS, ReferralReward.LIMIT_DAYS),
    action: { referralAct: ReferralAct.Share, label: words.share },
  };
}

function friendStepVm(
  id: ReferralStep,
  index: number,
  stepsDone: number,
  words: ReferralWords,
): ReferralStepVm {
  const done = index < stepsDone;
  return {
    id,
    label: words.step[id],
    ordinal: null,
    done,
    doneWord: done ? words.done : null,
    nextWord: index === stepsDone ? words.next : null,
  };
}

/** One friend: which steps are behind them, which is next, and the reward. */
export function invitedFriendSheetVm(
  friend: InvitedFriend,
  words: ReferralWords,
): ReferralSheetVm {
  const row = invitedFriendRowVm(friend, words);
  const stepsDone = ReferralSystem.stepsDone(friend.referralStep);
  const unpaid = cameUnpaid(friend);
  return {
    friend: { name: row.name, progress: row.progress },
    title: row.name,
    lede: unpaid
      ? words.unpaidLede(
          ReferralReward.LIMIT_FRIENDS,
          ReferralReward.LIMIT_DAYS,
        )
      : words.lede[friend.referralStep],
    steps: STEPS.map((id, index) => friendStepVm(id, index, stepsDone, words)),
    mine: unpaid ? words.noPoints : words.points(friend.inviterRewardPoints),
    theirsLabel:
      friend.friendFirstName === null
        ? words.theirs
        : words.theirsNamed(friend.friendFirstName),
    theirs: words.points(friend.friendRewardPoints),
    limit:
      friend.referralStep === ReferralStep.Completed
        ? null
        : words.limit(ReferralReward.LIMIT_FRIENDS, ReferralReward.LIMIT_DAYS),
    // A booked friend has nothing left but to come: nothing to remind them of.
    action:
      friend.referralStep === ReferralStep.Joined
        ? { referralAct: ReferralAct.Remind, label: words.remind }
        : null,
  };
}
