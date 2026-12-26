import type { ReferralStep } from '@creativo/domains/loyalty/components';

/** One of the friend's three steps. */
export type InviteStepVm = {
  readonly id: ReferralStep;
  readonly label: string;
  /** «1»: its number, before the invitation is accepted; `null` after. */
  readonly ordinal: string | null;
  readonly done: boolean;
  /** «Готово», for a reader who does not see the mark; `null` while it is ahead. */
  readonly doneWord: string | null;
  /** «Следва», on the one step they are at; `null` on the rest. */
  readonly nextWord: string | null;
};

/** The offer, and what it became once accepted. */
export type InviteVm = {
  readonly title: string;
  /** «Поканата е от Иван.»; `null` before it is accepted, or when their profile holds no name. */
  readonly from: string | null;
  readonly lede: string;
  /** How much of the ring is drawn, 0 to 1. */
  readonly progress: number;
  readonly steps: readonly InviteStepVm[];
};
