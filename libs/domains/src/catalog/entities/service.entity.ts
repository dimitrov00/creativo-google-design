import type {
  BarberOffering,
  LocalizedText,
  ServiceAddOn,
  ServiceComposition,
  ServiceLifecycle,
  ServiceSchedule,
  ServiceTerms,
  ServiceVariant,
} from '@creativo/domains/catalog/components';
import type { WriteProvenance } from '@creativo/domains/contracts/components';
import {
  type LocationId,
  type MediaRefId,
  type ServiceCategoryId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';

/**
 * The identity slice of a service: the id and the plain attributes.
 *
 * The terms matrix: the service declares `variants` (short vs long hair),
 * each barber who performs it has an `offerings` element (their base terms
 * plus sparse per-variant overrides — here on the service, never on the
 * barber), and resolution falls back down the axes to the service's own
 * `ServiceTerms` fields, the catalogue price before anyone picks a barber,
 * which keeps a service nobody is priced for yet representable. Every price
 * on the matrix shares the service's `currency`
 * (`BarberOffering.mixedCurrency`). Empty `locationIds` means every
 * location; `conflictsWith` names services that cannot be booked beside this
 * one. Whether it is an add-on, and beside which services, is the
 * `ServiceAddOn` slice.
 */
export type ServiceMeta = {
  readonly id: ServiceId;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
  readonly variants: readonly ServiceVariant[];
  readonly offerings: readonly BarberOffering[];
  readonly locationIds: readonly LocationId[];
  readonly conflictsWith: readonly ServiceId[];
  readonly sortOrder: number;
};

/**
 * The service's cover — the 1-to-1 `cover: MediaRef | null` flattened by
 * prefix (N9): the seven `MediaRef` fields, ALL `null` together.
 */
export type ServiceCover = {
  readonly coverMediaId: MediaRefId | null;
  readonly coverMediaPath: string | null;
  readonly coverMediaWidth: number | null;
  readonly coverMediaHeight: number | null;
  readonly coverMediaBlurhash: string | null;
  readonly coverMediaFocalX: number | null;
  readonly coverMediaFocalY: number | null;
};

/**
 * A bookable offering — `services/{id}` (`catalog-reader.adapter.ts:104-128`):
 * every 1-to-1 field at the root (Law 6). The five `ServiceTerms` fields sit
 * at the root, which is how the document stores them today (the earlier
 * `baseTerms` wrapper is gone); the composition is the flat
 * `compositionKind` (+ `bundleServiceIds`) slice. Until the booking-core
 * flip the stored body kept its legacy `status`, `cover` and
 * `composition`, which the legacy shims converted. A change scheduled for
 * a later shop day (`ServiceSchedule`, the `scheduled*` fields, all `null`
 * when none) rides on the document, so every reader of services prices a
 * visit on that day by it (`ServiceScheduleSystem.asOf`). The last writing call
 * (`writeOperationId`, team onboarding D12) sits beside them: the team's
 * offerings editor stamps it, so the governed trigger knows the write was
 * audited in its own commit; `null` for the seed and the console. Where the
 * service is in its life — a draft, upcoming from a launch day, listed or
 * archived — is the `ServiceLifecycle` slice (`serviceStatus`, and
 * `launchLocalDate` while upcoming): only an `ACTIVE` service is listed or
 * booked, and only the catalogue staff read a `DRAFT` or `UPCOMING` one
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
 */
export type Service = ServiceMeta &
  ServiceAddOn &
  ServiceLifecycle &
  ServiceTerms &
  ServiceComposition &
  ServiceCover &
  ServiceSchedule &
  WriteProvenance;
