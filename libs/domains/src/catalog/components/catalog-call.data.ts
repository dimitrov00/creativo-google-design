import {
  type ClientOperationId,
  type LocalDate,
  type ServiceCategoryId,
  type ServiceId,
  type ServiceVariantId,
  Result,
} from '@creativo/domains/foundation/primitives';

import type { PipelineError } from '@creativo/domains/contracts/errors';
import { CallAnswer } from '@creativo/domains/contracts/components';
import type { LocalizedText } from './localized-text.data';
import type { ServiceAddOn } from './service-add-on.data';
import type { ServiceLifecycle } from './service-lifecycle.data';
import type { ServiceTermsInput } from './service-terms-input.data';
import type { VariantIcon } from './variant-icon.data';

/**
 * Which act an `editCatalog` call makes — the ONLY source of these strings,
 * the field `catalogEdit` (`docs/designs/catalogue-editor.md`). One
 * callable, twenty-one acts, as `editBarber` is one callable of six: the
 * categories added, renamed, removed and ordered; the services added,
 * changed, archived or restored, and ordered; a service's cover set or
 * removed; a service's variants added, changed, removed and ordered; a
 * service's private draft saved or discarded, and a change to it scheduled
 * from a later day or called off («Drafts and scheduled changes»); a new
 * service not published yet launched now or from a later day, its launch
 * called off, or thrown away
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
 */
export const CatalogEdit = {
  /** A new category, at the end of the order. */
  AddCategory: 'ADD_CATEGORY',
  /** A category's name, in every shop language. */
  RenameCategory: 'RENAME_CATEGORY',
  /** An empty category removed — one that still holds a service is refused. */
  RemoveCategory: 'REMOVE_CATEGORY',
  /** The categories named, put in the order sent. */
  OrderCategories: 'ORDER_CATEGORIES',
  /** A new service, at the end of the order — published now, kept as a draft, or launched on a later day. */
  AddService: 'ADD_SERVICE',
  /** A service's own fields: names, category, price and times. */
  ChangeService: 'CHANGE_SERVICE',
  /** A service archived (off the booking flow, kept for history) or restored. */
  SetServiceStatus: 'SET_SERVICE_STATUS',
  /** The services named, put in the order sent. */
  OrderServices: 'ORDER_SERVICES',
  /** A service's cover, set or replaced from a picture the caller staged. */
  SetServiceCover: 'SET_SERVICE_COVER',
  /** A service's cover taken away: the booking page draws its placeholder. */
  RemoveServiceCover: 'REMOVE_SERVICE_COVER',
  /** A new variant of a service, after its others. */
  AddVariant: 'ADD_VARIANT',
  /** A variant's name, icon and own terms — never a barber's price for it. */
  ChangeVariant: 'CHANGE_VARIANT',
  /** A variant taken off its service, and every barber's own price for it with it. */
  RemoveVariant: 'REMOVE_VARIANT',
  /** A service's variants named, put in the order sent. */
  OrderVariants: 'ORDER_VARIANTS',
  /** A service's own fields kept as its private draft, replacing any it had. */
  SaveServiceDraft: 'SAVE_SERVICE_DRAFT',
  /** A service's private draft thrown away. */
  DiscardServiceDraft: 'DISCARD_SERVICE_DRAFT',
  /** A service's own fields set to take effect from a later shop day, replacing any change scheduled. */
  ScheduleServiceChange: 'SCHEDULE_SERVICE_CHANGE',
  /** A service's scheduled change called off before its day. */
  CancelServiceChange: 'CANCEL_SERVICE_CHANGE',
  /** A service not published yet, its own fields saved, published now or listed from a later day. */
  LaunchService: 'LAUNCH_SERVICE',
  /** An upcoming service's launch day called off: it is a draft again. */
  CancelServiceLaunch: 'CANCEL_SERVICE_LAUNCH',
  /** A service never published thrown away, its cover with it. */
  DiscardService: 'DISCARD_SERVICE',
} as const;
export type CatalogEdit = (typeof CatalogEdit)[keyof typeof CatalogEdit];

/**
 * A service's own fields as the editor sends them, before the system's
 * guards: both names, both descriptions (left out whole or written whole),
 * the category, the shop's price and times as raw figures
 * (`ServiceTerms.parse` reads them). Whether it reads as popular is counted
 * from bookings, never sent (owner, 2026-12-17). What a barber charges is theirs (`setBarberOfferings`); the variants are
 * their own acts ({@link VariantDraft}); the cover, shops and conflicts are
 * not the editor's yet. Whether it is an add-on (`ServiceAddOn`) rides
 * beside it on the acts that write the service now — never on a draft or a
 * scheduled change.
 */
export type ServiceDraft = ServiceTermsInput & {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
};

/**
 * A variant's own fields as the editor sends them, before the system's
 * guards: its name in every language, its icon or `null` for none, and its
 * starting terms as raw figures (`ServiceTerms.parse` reads them), in its
 * service's currency (`docs/designs/catalogue-editor.md` «Variants»).
 */
export type VariantDraft = ServiceTermsInput & {
  readonly variantName: LocalizedText;
  readonly variantIcon: VariantIcon | null;
};

export const CatalogCall = {
  /** `editCatalog`'s answer: the act made, or nothing usable. */
  decodeSaved(raw: unknown): Result<CatalogCall.Saved, PipelineError> {
    const answer = CallAnswer.read(raw);
    const catalogEdit =
      answer === null
        ? null
        : CallAnswer.tag(answer, 'catalogEdit', CatalogEdit);
    return catalogEdit === null
      ? CallAnswer.unusable()
      : Result.ok({ catalogEdit });
  },
} as const;

export namespace CatalogCall {
  export type AddCategory = {
    readonly catalogEdit: typeof CatalogEdit.AddCategory;
    readonly categoryName: LocalizedText;
  };
  export type RenameCategory = {
    readonly catalogEdit: typeof CatalogEdit.RenameCategory;
    readonly serviceCategoryId: ServiceCategoryId;
    readonly categoryName: LocalizedText;
  };
  export type RemoveCategory = {
    readonly catalogEdit: typeof CatalogEdit.RemoveCategory;
    readonly serviceCategoryId: ServiceCategoryId;
  };
  export type OrderCategories = {
    readonly catalogEdit: typeof CatalogEdit.OrderCategories;
    /** The categories to reorder, in their new order: they take the places they hold between them. */
    readonly serviceCategoryIds: readonly ServiceCategoryId[];
  };
  /**
   * A new service and how it is born (`ServiceLifecycle.Opening`):
   * `ACTIVE`, published now; `DRAFT`, kept for the catalogue staff; or
   * `UPCOMING` from `launchLocalDate`, a day after today on every shop's
   * wall clock — and whether it is an add-on, beside which services
   * (`ServiceAddOn`).
   */
  export type AddService = ServiceDraft &
    ServiceAddOn &
    ServiceLifecycle.Opening & {
      readonly catalogEdit: typeof CatalogEdit.AddService;
    };
  /**
   * A service's own fields, and whether it is an add-on — the link is
   * written now, whatever the draft or the change scheduled holds.
   */
  export type ChangeService = ServiceDraft &
    ServiceAddOn & {
      readonly catalogEdit: typeof CatalogEdit.ChangeService;
      readonly serviceId: ServiceId;
    };
  /** A published service archived, or restored — never a draft's status. */
  export type SetServiceStatus = {
    readonly catalogEdit: typeof CatalogEdit.SetServiceStatus;
    readonly serviceId: ServiceId;
    readonly serviceStatus: ServiceLifecycle.PublishedStatus;
  };
  export type OrderServices = {
    readonly catalogEdit: typeof CatalogEdit.OrderServices;
    /** The services to reorder, in their new order: they take the places they hold between them. */
    readonly serviceIds: readonly ServiceId[];
  };
  /**
   * A service's cover from a picture the caller staged under their own
   * account (`pending/{caller}/{stagedName}`, `StagedUploadPorts`): the
   * bytes never ride the call. The act's name is the new object's.
   */
  export type SetServiceCover = {
    readonly catalogEdit: typeof CatalogEdit.SetServiceCover;
    readonly serviceId: ServiceId;
    /** The staged file's name under `pending/{caller}/`. */
    readonly stagedName: string;
    /** The picture's pixel size, as the browser measured it. */
    readonly mediaWidth: number;
    readonly mediaHeight: number;
  };
  export type RemoveServiceCover = {
    readonly catalogEdit: typeof CatalogEdit.RemoveServiceCover;
    readonly serviceId: ServiceId;
  };
  export type AddVariant = VariantDraft & {
    readonly catalogEdit: typeof CatalogEdit.AddVariant;
    readonly serviceId: ServiceId;
  };
  export type ChangeVariant = VariantDraft & {
    readonly catalogEdit: typeof CatalogEdit.ChangeVariant;
    readonly serviceId: ServiceId;
    readonly variantId: ServiceVariantId;
  };
  export type RemoveVariant = {
    readonly catalogEdit: typeof CatalogEdit.RemoveVariant;
    readonly serviceId: ServiceId;
    readonly variantId: ServiceVariantId;
  };
  export type OrderVariants = {
    readonly catalogEdit: typeof CatalogEdit.OrderVariants;
    readonly serviceId: ServiceId;
    /** The variants to reorder, in their new order: they take the positions they hold between them. */
    readonly variantIds: readonly ServiceVariantId[];
  };
  /** The sheet's fields kept as the service's private draft — nothing is published. */
  export type SaveServiceDraft = ServiceDraft & {
    readonly catalogEdit: typeof CatalogEdit.SaveServiceDraft;
    readonly serviceId: ServiceId;
  };
  export type DiscardServiceDraft = {
    readonly catalogEdit: typeof CatalogEdit.DiscardServiceDraft;
    readonly serviceId: ServiceId;
  };
  /**
   * The sheet's fields — a draft's, when the sheet opened on one — to take
   * effect on `fromLocalDate`, a day after today on every shop's wall clock.
   */
  export type ScheduleServiceChange = ServiceDraft & {
    readonly catalogEdit: typeof CatalogEdit.ScheduleServiceChange;
    readonly serviceId: ServiceId;
    /** The first shop day the change applies to. */
    readonly fromLocalDate: LocalDate;
  };
  export type CancelServiceChange = {
    readonly catalogEdit: typeof CatalogEdit.CancelServiceChange;
    readonly serviceId: ServiceId;
  };
  /**
   * A draft or upcoming service's fields as the sheet holds them, and its
   * launch (`ServiceLifecycle.Launch`): `ACTIVE`, published now, or
   * `UPCOMING` from `launchLocalDate`, replacing a day set before — and
   * whether it is an add-on (`ServiceAddOn`).
   */
  export type LaunchService = ServiceDraft &
    ServiceAddOn &
    ServiceLifecycle.Launch & {
      readonly catalogEdit: typeof CatalogEdit.LaunchService;
      readonly serviceId: ServiceId;
    };
  export type CancelServiceLaunch = {
    readonly catalogEdit: typeof CatalogEdit.CancelServiceLaunch;
    readonly serviceId: ServiceId;
  };
  export type DiscardService = {
    readonly catalogEdit: typeof CatalogEdit.DiscardService;
    readonly serviceId: ServiceId;
  };
  /** What one `editCatalog` call asks — flat variants on `catalogEdit`. */
  export type Request =
    | AddCategory
    | RenameCategory
    | RemoveCategory
    | OrderCategories
    | AddService
    | ChangeService
    | SetServiceStatus
    | OrderServices
    | SetServiceCover
    | RemoveServiceCover
    | AddVariant
    | ChangeVariant
    | RemoveVariant
    | OrderVariants
    | SaveServiceDraft
    | DiscardServiceDraft
    | ScheduleServiceChange
    | CancelServiceChange
    | LaunchService
    | CancelServiceLaunch
    | DiscardService;
  /** `editCatalog` on the wire: the act and its name — an added document's id is the act's. */
  export type Edit = Request & {
    /** The act's name — the web mints one per save. */
    readonly operationId: ClientOperationId;
  };
  /** The act the call made. */
  export type Saved = {
    readonly catalogEdit: CatalogEdit;
  };
}
