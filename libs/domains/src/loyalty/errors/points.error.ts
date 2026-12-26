/**
 * What an amount of reward points refuses — the engagement context's two
 * smallest errors, in a dictionary of their own because `Points` rides
 * wherever a figure of points does, the wire's answers included: from
 * {@link EngagementError} it would carry the coupons', the vouchers' and the
 * programs' factories into the code every page loads. The codes keep the
 * `ENGAGEMENT_` prefix (flatten-spec §4.2).
 */
export const PointsErrorCode = {
  /** Not a non-negative whole number. */
  Invalid: 'ENGAGEMENT_POINTS_INVALID',
  /** A deduction larger than the balance — refused, never clamped. */
  Insufficient: 'ENGAGEMENT_POINTS_INSUFFICIENT',
} as const;
export type PointsErrorCode =
  (typeof PointsErrorCode)[keyof typeof PointsErrorCode];

export type PointsError = PointsError.Invalid | PointsError.Insufficient;

export const PointsError = {
  invalid(attempted: number): PointsError.Invalid {
    return { errorCode: PointsErrorCode.Invalid, attempted };
  },
  insufficient(requested: number, balance: number): PointsError.Insufficient {
    return { errorCode: PointsErrorCode.Insufficient, requested, balance };
  },
} as const;

export namespace PointsError {
  export type Invalid = {
    readonly errorCode: typeof PointsErrorCode.Invalid;
    readonly attempted: number;
  };
  export type Insufficient = {
    readonly errorCode: typeof PointsErrorCode.Insufficient;
    readonly requested: number;
    /** The most that may be taken («може да се отнемат до 280 т.»). */
    readonly balance: number;
  };
}
