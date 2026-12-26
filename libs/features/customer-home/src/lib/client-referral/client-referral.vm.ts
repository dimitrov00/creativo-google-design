import type { ReferralStep } from '@creativo/domains/loyalty/components';
import type { InvitedFriendId } from '@creativo/domains/foundation/primitives';

/** One of the three steps, as the sheet draws it. */
export type ReferralStepVm = {
  readonly id: ReferralStep;
  readonly label: string;
  /** «1»: its number, before anyone is on the way; `null` on a friend's own steps. */
  readonly ordinal: string | null;
  /** A friend's step that is behind them. */
  readonly done: boolean;
  /** «Готово», for a reader who does not see the mark; `null` while it is ahead. */
  readonly doneWord: string | null;
  /** «Следва», on the one step a friend is at; `null` on the rest. */
  readonly nextWord: string | null;
};

/** A friend on the way: one row under the invitation. */
export type InvitedFriendRowVm = {
  readonly id: InvitedFriendId;
  readonly name: string;
  /** How much of the ring is drawn, 0 to 1. */
  readonly progress: number;
  /** «Остава да запази час». */
  readonly line: string;
  /** «+30 точки», once they are paid. */
  readonly reward: string | null;
};

/** The invitation's own words. */
export type InvitationCardVm = {
  readonly title: string;
  readonly pitch: string;
};

/** What the sheet's one button does. */
export const ReferralAct = {
  /** Sends the invitation. */
  Share: 'SHARE',
  /** Sends a friend the way to a booking. */
  Remind: 'REMIND',
} as const;
export type ReferralAct = (typeof ReferralAct)[keyof typeof ReferralAct];

/** The one sheet, whichever way it was opened: how it works, or one friend. */
export type ReferralSheetVm = {
  /** The friend's face in their ring; `null` on «Как става». */
  readonly friend: {
    readonly name: string;
    readonly progress: number;
  } | null;
  readonly title: string;
  readonly lede: string;
  readonly steps: readonly ReferralStepVm[];
  /** «30 точки», or «Без точки» once the limit has left this one unpaid. */
  readonly mine: string;
  readonly theirsLabel: string;
  readonly theirs: string;
  /** «До 5 награди на 30 дни.»; `null` once this friend's reward is settled. */
  readonly limit: string | null;
  readonly action: {
    readonly referralAct: ReferralAct;
    readonly label: string;
  } | null;
};
