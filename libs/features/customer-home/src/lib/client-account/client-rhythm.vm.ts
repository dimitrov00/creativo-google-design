import type { StreakQualifierRule } from '@creativo/domains/loyalty/components';
import type { Locale } from '@creativo/domains/foundation/primitives';
import type { UiStreakPeriod } from '@creativo/ui/loyalty';

export type { ClientRhythmWords } from './client-rhythm.words';

/** The visible mark and its spoken count, shared by Home and Loyalty. */
export interface ClientRhythmMarkVm {
  readonly lang: Locale;
  readonly count: number;
  readonly figure: string;
  readonly unit: string;
  readonly trackName: string;
  readonly frozen: boolean;
  readonly symbol:
    'loyalty.rhythm.active' | 'loyalty.freeze' | 'loyalty.category.rhythm';
}

export interface ClientRhythmVm extends ClientRhythmMarkVm {
  readonly bestLabel: string | null;
  readonly stateLine: string;
  readonly since: string | null;
  /** The last periods and the open one, oldest first. */
  readonly track: readonly UiStreakPeriod[];
  readonly periods: readonly {
    readonly id: string;
    readonly date: string;
    readonly outcome: string;
  }[];
  readonly qualifier: StreakQualifierRule | null;
  readonly detail: readonly { readonly title: string; readonly text: string }[];
}
