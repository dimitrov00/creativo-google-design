import type { ServiceCategoryId, ServiceId } from '@core/primitives';

/**
 * One service of the editor's list, worded: its name in the language in
 * view, and its terms — «30,00 € · 40 мин».
 */
export type ServiceRowVm = {
  readonly serviceId: ServiceId;
  readonly name: string;
  readonly terms: string;
  /** Off the booking page: the row says so and stays to be restored. */
  readonly archived: boolean;
  /**
   * The quiet line under the name — «Чернова», «Промяна от 1 март», or
   * both — `null` while the service has neither a draft nor a change
   * scheduled.
   */
  readonly pending: string | null;
};

/** One category of the editor's list: its name and its services, in order. */
export type CategorySectionVm = {
  readonly serviceCategoryId: ServiceCategoryId;
  readonly name: string;
  readonly rows: readonly ServiceRowVm[];
};

/**
 * The service sheet's preview: the booking card's two lines, worded from
 * what the sheet holds now (`servicePreviewVm`).
 */
export type ServicePreviewVm = {
  /** The name in the language in view, or the untitled word. */
  readonly name: string;
  /** False while no name is typed: the card's name then reads quiet. */
  readonly named: boolean;
  /** «28,00 €» · «от 28,00 €»; `null` while a typed figure does not parse. */
  readonly meta: string | null;
};

/**
 * A change scheduled on a service, worded for the sheet's notice
 * (`scheduledChangeVm`): from when, and what clients will see then.
 */
export type ScheduledChangeVm = {
  /** «От 1 март» */
  readonly from: string;
  /** «32,00 € · 45 мин»; `null` when the change rewrites nothing. */
  readonly changes: string | null;
};
