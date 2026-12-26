import type { UiStreakPeriod } from '@creativo/ui/patterns';

/** Display model for the Client Home rhythm / streak card (Law 10.3). */
export interface ClientRhythmVm {
  readonly count: number;
  readonly unit: string;
  readonly bestLabel: string | null;
  readonly stateLine: string;
  readonly trackName: string;
  readonly frozen: boolean;
  readonly periods: readonly UiStreakPeriod[];
}

/** Translated wording inputs for {@link clientRhythmVm}. */
export interface ClientRhythmWords {
  readonly title: string;
  readonly unitOne: string;
  readonly unitMany: string;
  readonly best: string;
  readonly dueBy: string;
  readonly active: string;
  readonly frozen: string;
  readonly broken: string;
  readonly periodKept: string;
  readonly periodProtected: string;
  readonly periodMissed: string;
  readonly periodOpen: string;
  readonly openLabel: string;
}
