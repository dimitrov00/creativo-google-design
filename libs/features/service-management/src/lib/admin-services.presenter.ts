import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type { Locale } from '@creativo/domains/foundation/primitives';
import {
  CatalogPricingSystem,
  type CategoryGroup,
} from '@creativo/domains/catalog/systems';
import { formatServiceMeta } from '@creativo/features/catalog-browser';
import {
  formatCents,
  formatMinutesRange,
} from '@creativo/ui/foundations/formatting';
import type { CategorySectionVm, ServiceRowVm } from './admin-services.vm';
import { type DayWording, pendingLine } from './service-schedule.presenter';

/** What each row of the editor's list is worded from. */
export type ServiceRowWording = DayWording & {
  /** The language in view: which text of each name is shown. */
  readonly locale: Locale;
  /** The `Intl` locale the figures are written in. */
  readonly lang: string;
  /** «от» / «from», before a price some barber charges more than. */
  readonly fromLabel: string;
  /** «Добавка» / «Add-on» — first on the quiet line of a service sold only beside another. */
  readonly addOnLabel: string;
  /** Every private draft: a drafted service's row says so. */
  readonly drafts: readonly ServiceDraftRecord[];
};

/** What the editor's list is worded from. */
export type ServicesPageInput = ServiceRowWording & {
  /** `CatalogSystem.byCategory`'s answer — the grouping and the order are its. */
  readonly groups: readonly CategoryGroup<ServiceCategory, Service>[];
};

/**
 * The editor's list, worded (Law 10): each category under its name, each
 * service as its name and the terms clients see — the booking page's own
 * line (`formatServiceMeta`), so the editor never quotes a price the
 * booking page does not. Those are each barber's own offering terms; the
 * service's terms show only while nobody performs it
 * (`CatalogPricingSystem`). Under the name, quietly, that it is an add-on
 * («Add-ons»), then what is still to come: a private draft, a change
 * scheduled from a day (`pendingLine`). The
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

/**
 * The archived services at the page's foot, worded as every row — the
 * catalogue's order and the set apart arrive decided
 * (`CatalogSystem.splitArchived`).
 */
export function archivedServicesVm(
  services: readonly Service[],
  input: ServiceRowWording,
): readonly ServiceRowVm[] {
  return services.map((service) => serviceRowVm(service, input));
}

function serviceRowVm(
  service: Service,
  input: ServiceRowWording,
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
    pending: quietLine(
      service.upsellOnly ? input.addOnLabel : null,
      pendingLine(
        service,
        input.drafts.some((draft) => draft.id === service.id),
        input,
      ),
    ),
  };
}

/** The parts of a row's quiet line that are there, «·» between — `null` when none is. */
function quietLine(...parts: readonly (string | null)[]): string | null {
  const said = parts.filter((part): part is string => part !== null);
  return said.length === 0 ? null : said.join(' · ');
}
