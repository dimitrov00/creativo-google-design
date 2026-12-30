import type {
  BadgeSeriesId,
  BarberId,
} from '@creativo/domains/foundation/primitives';
import type { UiIconName } from '@creativo/ui/foundations';
import type { UiMedalState } from '@creativo/ui/loyalty';

/** The tile and its larger face inside the sheet share a single reading. */
export interface ClientMedalVm {
  readonly id: BadgeSeriesId;
  readonly title: string;
  readonly caption: string | null;
  readonly state: UiMedalState;
  readonly level: string | null;
  readonly icon: UiIconName;
  readonly barberId: BarberId | null;
  readonly value: number | null;
  readonly label: string;
  readonly figureLabel: string;
}

export interface ClientAchievementDetailVm {
  readonly medal: ClientMedalVm;
  readonly stateLine: string;
  readonly heading: string;
  readonly window: string | null;
  readonly requirement: string;
  readonly singleReward: string | null;
  readonly value: string | null;
  readonly unit: string | null;
  readonly remaining: string | null;
  readonly note: string | null;
  readonly levels: readonly {
    readonly name: string;
    readonly requirement: string;
    readonly awarded: string | null;
    readonly reward: string;
    readonly next: boolean;
  }[];
}
