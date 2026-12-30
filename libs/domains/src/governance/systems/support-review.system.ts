import { DurationMinutes, Tag } from '@creativo/domains/foundation/primitives';
import { Roles, type Role } from '@creativo/domains/identity/components';
import { ImpersonationSystem } from './impersonation.system';

/** Planning vocabulary only. These tags are neither role claims nor commands. */
export const SupportProposal = {
  ClientHelp: 'CLIENT_HELP',
} as const;
export type SupportProposal = Tag<typeof SupportProposal>;

export const SupportFinding = {
  Rehearsal: 'REHEARSAL',
  Covered: 'COVERED',
  Unresolved: 'UNRESOLVED',
} as const;

export type SupportEvidence = {
  readonly supportProposal: SupportProposal;
  readonly incidents: string;
  readonly recovered: string;
  readonly minutes: string;
  readonly observed: boolean;
};

export type SupportReview = {
  readonly supportProposal: SupportProposal;
  readonly supportFinding: Tag<typeof SupportFinding>;
  readonly incidents: number;
  readonly recovered: number;
  readonly outstanding: number;
  readonly windowMinutes: DurationMinutes;
};

function whole(raw: string): number | null {
  return /^(0|[1-9][0-9]{0,3})$/.test(raw) ? Number(raw) : null;
}

export const SupportReviewSystem = {
  // For this rehearsal stay within the existing read-only ceiling.
  maxMinutes: ImpersonationSystem.MAX_WINDOW_MINUTES,

  canReview(roles: readonly Role[], ownSession: boolean): boolean {
    return ownSession && Roles.runsReadAs(roles);
  },

  /** A draft is evidence for the owner. It never grants recovery access. */
  canSave(review: SupportReview | null): boolean {
    return (
      review?.supportProposal === SupportProposal.ClientHelp &&
      review.supportFinding === SupportFinding.Unresolved &&
      review.outstanding > 0
    );
  },

  /** Anonymous counts for one proposal over the preceding 30 days.
   * Keep the result allowlisted even when a caller has richer input. */
  review(evidence: SupportEvidence): SupportReview | null {
    if (!Tag.has(SupportProposal, evidence.supportProposal)) return null;
    const incidents = whole(evidence.incidents);
    const recovered = whole(evidence.recovered);
    const duration = whole(evidence.minutes);
    if (
      incidents === null ||
      recovered === null ||
      recovered > incidents ||
      duration === null ||
      duration > SupportReviewSystem.maxMinutes
    )
      return null;
    const minutes = DurationMinutes.of(duration);
    if (!minutes.ok) return null;
    const outstanding = incidents - recovered;
    return {
      supportProposal: evidence.supportProposal,
      supportFinding:
        evidence.observed !== true
          ? SupportFinding.Rehearsal
          : outstanding === 0
            ? SupportFinding.Covered
            : SupportFinding.Unresolved,
      incidents,
      recovered,
      outstanding,
      windowMinutes: minutes.value,
    };
  },
} as const;
