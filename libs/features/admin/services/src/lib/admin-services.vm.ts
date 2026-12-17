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
};

/** One category of the editor's list: its name and its services, in order. */
export type CategorySectionVm = {
  readonly serviceCategoryId: ServiceCategoryId;
  readonly name: string;
  readonly rows: readonly ServiceRowVm[];
};
