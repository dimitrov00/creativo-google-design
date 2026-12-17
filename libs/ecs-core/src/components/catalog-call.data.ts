import type {
  ClientOperationId,
  LocalDate,
  ServiceCategoryId,
  ServiceId,
  ServiceVariantId,
} from '@core/primitives';
import { Result } from '@core/primitives';
import type { PipelineError } from '@core/errors';
import { CallAnswer } from './call-answer.data';
import type { LocalizedText } from './localized-text.data';
import type { ServiceStatus } from './service-status.data';
import type { ServiceTermsInput } from './service-terms-input.data';

/**
 * Which act an `editCatalog` call makes — the ONLY source of these strings,
 * the field `catalogEdit` (`docs/designs/catalogue-editor.md`). One
 * callable, eighteen acts, as `editBarber` is one callable of six: the
 * categories added, renamed, removed and ordered; the services added,
 * changed, archived or restored, and ordered; a service's cover set or
 * removed; a service's variants added, changed, removed and ordered; a
 * service's private draft saved or discarded, and a change to it scheduled
 * from a later day or called off («Drafts and scheduled changes»).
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
  /** A new service, at the end of the order. */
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
  /** A variant's name and its own terms — never a barber's price for it. */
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
} as const;
export type CatalogEdit = (typeof CatalogEdit)[keyof typeof CatalogEdit];

/**
 * A service's own fields as the editor sends them, before the system's
 * guards: both names, both descriptions (left out whole or written whole),
 * the category, the shop's price and times as raw figures
 * (`ServiceTerms.parse` reads them). Whether it reads as popular is counted
 * from bookings, never sent (owner, 2026-12-17). What a barber charges is theirs (`setBarberOfferings`); the variants are
 * their own acts ({@link VariantDraft}); the cover, shops and conflicts are
 * not the editor's yet.
 */
export type ServiceDraft = ServiceTermsInput & {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
};

/**
 * A variant's own fields as the editor sends them, before the system's
 * guards: its name in every language and its starting terms as raw figures
 * (`ServiceTerms.parse` reads them), in its service's currency
 * (`docs/designs/catalogue-editor.md` «Variants»).
 */
export type VariantDraft = ServiceTermsInput & {
  readonly variantName: LocalizedText;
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
  export type AddService = ServiceDraft & {
    readonly catalogEdit: typeof CatalogEdit.AddService;
  };
  export type ChangeService = ServiceDraft & {
    readonly catalogEdit: typeof CatalogEdit.ChangeService;
    readonly serviceId: ServiceId;
  };
  export type SetServiceStatus = {
    readonly catalogEdit: typeof CatalogEdit.SetServiceStatus;
    readonly serviceId: ServiceId;
    readonly serviceStatus: ServiceStatus;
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
    | CancelServiceChange;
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
