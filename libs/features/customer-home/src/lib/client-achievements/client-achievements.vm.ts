import type { UiIconName } from '@creativo/ui/icons';
import type { UiMedalState } from '@creativo/ui/patterns';

/** Display model for one medal tile on `/account/achievements` (Law 10.3). */
export interface ClientMedalVm {
  readonly id: string;
  readonly title: string;
  readonly caption: string | null;
  readonly state: UiMedalState;
  readonly level: string | null;
  readonly icon: UiIconName;
  readonly value: number | null;
  readonly label: string;
}

/** Display model for the Client Achievements sub-page (Law 10.3). */
export interface ClientAchievementsVm {
  readonly earned: readonly ClientMedalVm[];
  readonly inProgress: readonly ClientMedalVm[];
}
