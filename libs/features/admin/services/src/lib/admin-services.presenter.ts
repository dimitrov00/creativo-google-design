import { ServiceStatus } from '@core/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@core/entities';
import type { Locale } from '@core/primitives';
import { CatalogPricingSystem, type CategoryGroup } from '@core/systems';
import { formatServiceMeta } from '@creativo/features/shared/catalog';
import { formatCents, formatMinutesRange } from '@creativo/ui/wall-clock';
import type { CategorySectionVm, ServiceRowVm } from './admin-services.vm';
import { type DayWording, pendingLine } from './service-schedule.presenter';

/** What the editor's list is worded from. */
export type ServicesPageInput = DayWording & {
  /** `CatalogSystem.byCategory`'s answer — the grouping and the order are its. */
  readonly groups: readonly CategoryGroup<ServiceCategory, Service>[];
  /** The language in view: which text of each name is shown. */
  readonly locale: Locale;
  /** The `Intl` locale the figures are written in. */
  readonly lang: string;
  /** «от» / «from», before a price some barber charges more than. */
  readonly fromLabel: string;
  /** Every private draft: a drafted service's row says so. */
  readonly drafts: readonly ServiceDraftRecord[];
};

/**
 * The editor's list, worded (Law 10): each category under its name, each
 * service as its name and the terms clients see — the booking page's own
 * line (`formatServiceMeta`), so the editor never quotes a price the
 * booking page does not. Those are each barber's own offering terms; the
 * service's terms show only while nobody performs it
 * (`CatalogPricingSystem`). Under the name, quietly, what is still to come:
 * a private draft, a change scheduled from a day (`pendingLine`). The
 * grouping and the order arrive decided; this only words them.
 */
export function servicesPageVm(
  input: ServicesPageInput,
): readonly CategorySectionVm[] {
  return input.groups.map((group) => ({
    serviceCategoryId: group.category.id,
    name: group.category.name[input.locale],
    rows: group.services.map((service) => serviceRowVm(service, input)),
  }));
}

function serviceRowVm(
  service: Service,
  input: ServicesPageInput,
): ServiceRowVm {
  const { cheapestCents, spread } = CatalogPricingSystem.cardPrice(service);
  const minutes = CatalogPricingSystem.durationRange(service);
  return {
    serviceId: service.id,
    name: service.name[input.locale],
    terms: formatServiceMeta({
      duration: formatMinutesRange(minutes.min, minutes.max, input.lang),
      price: formatCents(cheapestCents, service.currency, input.lang),
      fromLabel: input.fromLabel,
      spread,
    }),
    archived: service.serviceStatus === ServiceStatus.Archived,
    pending: pendingLine(
      service,
      input.drafts.some((draft) => draft.id === service.id),
      input,
    ),
  };
}
