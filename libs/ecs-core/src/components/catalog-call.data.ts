import type {
  ClientOperationId,
  ServiceCategoryId,
  ServiceId,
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
 * callable, ten acts, as `editBarber` is one callable of six: the
 * categories added, renamed, removed and ordered; the services added,
 * changed, archived or restored, and ordered; a service's cover set or
 * removed.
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
} as const;
export type CatalogEdit = (typeof CatalogEdit)[keyof typeof CatalogEdit];

/**
 * A service's own fields as the editor sends them, before the system's
 * guards: both names, both descriptions (left out whole or written whole),
 * the category, the shop's price and times as raw figures
 * (`ServiceTerms.parse` reads them) and whether it is marked popular. What
 * a barber charges is theirs (`setBarberOfferings`); the variants, cover,
 * shops and conflicts are not the editor's yet.
 */
export type ServiceDraft = ServiceTermsInput & {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
  readonly popular: boolean;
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
    | RemoveServiceCover;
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
