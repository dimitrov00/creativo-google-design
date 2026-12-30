import type { LocalDate } from '@creativo/domains/foundation/primitives';

/** Aggregates only. Null dates withhold the section, including from the device cache. */
export type WaitlistFigures = {
  readonly reportWaitlistFromLocalDate: LocalDate | null;
  readonly reportWaitlistToLocalDate: LocalDate | null;
  readonly reportWaitlistOpenings: number;
  readonly reportWaitlistEligible: number;
  readonly reportWaitlistOffers: number;
  readonly reportWaitlistClaims: number;
  readonly reportWaitlistWorked: number;
  readonly reportWaitlistExpired: number;
  readonly reportWaitlistWithdrawn: number;
  readonly reportWaitlistPending: number;
  readonly reportWaitlistPushFailed: number;
  readonly reportWaitlistPushUnknown: number;
  readonly reportWaitlistClaimSeconds: number | null;
};

export const WaitlistFigures = {
  EMPTY: {
    reportWaitlistFromLocalDate: null,
    reportWaitlistToLocalDate: null,
    reportWaitlistOpenings: 0,
    reportWaitlistEligible: 0,
    reportWaitlistOffers: 0,
    reportWaitlistClaims: 0,
    reportWaitlistWorked: 0,
    reportWaitlistExpired: 0,
    reportWaitlistWithdrawn: 0,
    reportWaitlistPending: 0,
    reportWaitlistPushFailed: 0,
    reportWaitlistPushUnknown: 0,
    reportWaitlistClaimSeconds: null,
  } satisfies WaitlistFigures,
} as const;
