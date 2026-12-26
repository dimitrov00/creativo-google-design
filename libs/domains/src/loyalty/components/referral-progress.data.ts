/** How far an invited friend has come — the discriminator `referralStep`. */
export const ReferralStep = {
  /** They accepted the invitation and have a profile. */
  Joined: 'JOINED',
  /** A visit of theirs is booked. */
  Booked: 'BOOKED',
  /** Their first visit is done. Terminal. */
  Completed: 'COMPLETED',
} as const;
export type ReferralStep = (typeof ReferralStep)[keyof typeof ReferralStep];

/** What the inviter got once the friend had come — the field `referralRewardOutcome`. */
export const ReferralRewardOutcome = {
  /** The promised points are in the inviter's ledger. */
  Paid: 'PAID',
  /** The inviter was over the limit (`ReferralReward.LIMIT_FRIENDS`). */
  OverLimit: 'OVER_LIMIT',
  /** The inviter's record was erased: there is nobody to pay. */
  InviterGone: 'INVITER_GONE',
} as const;
export type ReferralRewardOutcome =
  (typeof ReferralRewardOutcome)[keyof typeof ReferralRewardOutcome];

/**
 * How far an invited friend has come — a union of flat slices, at the root
 * of the referral and of the inviter's own copy of it. `JOINED` and `BOOKED`
 * follow the friend's appointments both ways (a cancelled visit takes them
 * back); `COMPLETED` never moves again, so a visit reopened later neither
 * takes the points back nor pays them twice.
 */
export type ReferralProgress =
  ReferralProgress.Open | ReferralProgress.Completed;

export const ReferralProgress = {
  open(referralStep: ReferralProgress.OpenStep): ReferralProgress.Open {
    return { referralStep };
  },
  completed(
    referralRewardOutcome: ReferralRewardOutcome,
  ): ReferralProgress.Completed {
    return { referralStep: ReferralStep.Completed, referralRewardOutcome };
  },
  isCompleted<P extends ReferralProgress>(
    progress: P,
  ): progress is P & ReferralProgress.Completed {
    return progress.referralStep === ReferralStep.Completed;
  },
} as const;

export namespace ReferralProgress {
  export type OpenStep =
    typeof ReferralStep.Joined | typeof ReferralStep.Booked;
  export type Open = { readonly referralStep: OpenStep };
  export type Completed = {
    readonly referralStep: typeof ReferralStep.Completed;
    readonly referralRewardOutcome: ReferralRewardOutcome;
  };
}
