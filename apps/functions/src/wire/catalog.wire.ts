import {
  type CatalogCall,
  CatalogEdit,
  type LocalizedText,
  type ServiceAddOn,
  type ServiceDraft,
  ServiceLifecycle,
  ServiceStatus,
  type ServiceTermsInput,
  type VariantDraft,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import { CatalogError } from '@creativo/domains/catalog/errors';
import {
  type CatalogCaller,
  admitCatalogCaller,
  type EditCatalogCommand,
} from '@creativo/domains/catalog/pipelines';
import {
  LocalDate,
  Result,
  ServiceCategoryId,
  ServiceId,
  ServiceVariantId,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import {
  idOf,
  idsOf,
  operationIdOf,
  type Payload,
  payloadOf,
  type WireRequest,
} from './wire-read';

/**
 * THE CATALOGUE EDITOR'S WIRE (`docs/designs/catalogue-editor.md`) —
 * `editCatalog`. The caller and their roles come off the VERIFIED token,
 * never the payload, and the token gate is asked before the payload is
 * read (`CATALOG_EDIT_UNAUTHENTICATED`, `CATALOG_EDIT_FORBIDDEN`). Every
 * field is re-read through its smart constructor or a type check, the
 * first unreadable one named (`CATALOG_EDIT_INVALID_INPUT`). The act's name
 * (`operationId`) is REQUIRED: a replay is the same act, and an added
 * document's id.
 *
 * Whether a name is blank or too long, a price a price, a category
 * stored and a cover's name and size a picture's is the system's question,
 * not the wire's.
 */

/** A catalogue holds tens of services and a handful of categories; a longer list is no list. */
const ORDER_MAX = 200;

const invalid = (field: string) =>
  Result.err(CatalogError.editInvalidInput(field));

/** The verified caller, as the pipeline's gate reads them. */
function callerOf(request: WireRequest): CatalogCaller {
  return {
    callerUserId: callerUserId(request),
    callerRoles: callerKnownRoles(request),
  };
}

/** A text in both shop languages — two strings — else `null`. */
function localizedOf(payload: Payload, field: string): LocalizedText | null {
  const raw = StoredFields.field(payload, field);
  const bg = StoredFields.field(raw, 'bg');
  const en = StoredFields.field(raw, 'en');
  return typeof bg === 'string' && typeof en === 'string' ? { bg, en } : null;
}

/** A finite number as sent — whether it is a price, a duration or a size is the system's question. */
function figureOf(payload: Payload, field: string): number | null {
  const raw = StoredFields.field(payload, field);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

/** The five terms figures as sent — or the first unreadable one. */
function termsInputOf(payload: Payload): Result<ServiceTermsInput, EdgeError> {
  const currency = StoredFields.field(payload, 'currency');
  if (typeof currency !== 'string') return invalid('currency');
  const priceCents = figureOf(payload, 'priceCents');
  if (priceCents === null) return invalid('priceCents');
  const durationMinutes = figureOf(payload, 'durationMinutes');
  if (durationMinutes === null) return invalid('durationMinutes');
  const setupMinutes = figureOf(payload, 'setupMinutes');
  if (setupMinutes === null) return invalid('setupMinutes');
  const cleanupMinutes = figureOf(payload, 'cleanupMinutes');
  if (cleanupMinutes === null) return invalid('cleanupMinutes');
  return Result.ok({
    priceCents,
    currency,
    durationMinutes,
    setupMinutes,
    cleanupMinutes,
  });
}

/** A service's own fields as sent — or the first unreadable one. */
function draftOf(payload: Payload): Result<ServiceDraft, EdgeError> {
  const name = localizedOf(payload, 'name');
  if (name === null) return invalid('name');
  const description = localizedOf(payload, 'description');
  if (description === null) return invalid('description');
  const categoryId = idOf(
    StoredFields.field(payload, 'categoryId'),
    ServiceCategoryId.parse,
  );
  if (categoryId === null) return invalid('categoryId');
  const terms = termsInputOf(payload);
  if (!terms.ok) return terms;
  return Result.ok({
    name,
    description,
    categoryId,
    ...terms.value,
  });
}

/**
 * Whether the service is an add-on, and the services it is offered with,
 * as sent — or the first unreadable field. Whether those services exist,
 * and are no add-ons themselves, is the system's question.
 */
function addOnOf(payload: Payload): Result<ServiceAddOn, EdgeError> {
  const upsellOnly = StoredFields.field(payload, 'upsellOnly');
  if (typeof upsellOnly !== 'boolean') return invalid('upsellOnly');
  const offeredWith = idsOf(
    StoredFields.field(payload, 'offeredWith'),
    ServiceId.parse,
    ORDER_MAX,
  );
  return offeredWith === null
    ? invalid('offeredWith')
    : Result.ok({ upsellOnly, offeredWith });
}

/** A variant's own fields as sent — or the first unreadable one. */
function variantDraftOf(payload: Payload): Result<VariantDraft, EdgeError> {
  const variantName = localizedOf(payload, 'variantName');
  if (variantName === null) return invalid('variantName');
  // One of the curated set, or `null` for none; absent is unreadable.
  const variantIcon = StoredFields.field(payload, 'variantIcon');
  if (variantIcon !== null && !Tag.has(VariantIcon, variantIcon)) {
    return invalid('variantIcon');
  }
  const terms = termsInputOf(payload);
  return terms.ok
    ? Result.ok({ variantName, variantIcon, ...terms.value })
    : terms;
}

function serviceIdOf(payload: Payload): ServiceId | null {
  return idOf(StoredFields.field(payload, 'serviceId'), ServiceId.parse);
}

function variantIdOf(payload: Payload): ServiceVariantId | null {
  return idOf(StoredFields.field(payload, 'variantId'), ServiceVariantId.parse);
}

function categoryIdOf(payload: Payload): ServiceCategoryId | null {
  return idOf(
    StoredFields.field(payload, 'serviceCategoryId'),
    ServiceCategoryId.parse,
  );
}

/**
 * How a new service opens (`serviceStatus`, and `launchLocalDate` when it
 * is `UPCOMING`) — `DRAFT` only where `draftAllowed`, as `ADD_SERVICE`
 * reads it; `LAUNCH_SERVICE` takes `ACTIVE` or `UPCOMING`. Whether the day
 * is after today is the system's question, on each shop's clock.
 */
function openingOf(
  payload: Payload,
  draftAllowed: boolean,
): Result<ServiceLifecycle.Opening, EdgeError> {
  const serviceStatus = StoredFields.field(payload, 'serviceStatus');
  switch (serviceStatus) {
    case ServiceStatus.Active:
      return Result.ok(ServiceLifecycle.active());
    case ServiceStatus.Draft:
      return draftAllowed
        ? Result.ok(ServiceLifecycle.draft())
        : invalid('serviceStatus');
    case ServiceStatus.Upcoming: {
      const raw = StoredFields.field(payload, 'launchLocalDate');
      const day = typeof raw === 'string' ? LocalDate.parse(raw) : null;
      return day === null || !day.ok
        ? invalid('launchLocalDate')
        : Result.ok(ServiceLifecycle.upcoming(day.value));
    }
    default:
      return invalid('serviceStatus');
  }
}

/** The act's request half — or the first unreadable field. */
function requestOf(
  catalogEdit: CatalogEdit,
  payload: Payload,
): Result<CatalogCall.Request, EdgeError> {
  switch (catalogEdit) {
    case CatalogEdit.AddCategory: {
      const categoryName = localizedOf(payload, 'categoryName');
      return categoryName === null
        ? invalid('categoryName')
        : Result.ok({ catalogEdit, categoryName });
    }
    case CatalogEdit.RenameCategory: {
      const serviceCategoryId = categoryIdOf(payload);
      if (serviceCategoryId === null) return invalid('serviceCategoryId');
      const categoryName = localizedOf(payload, 'categoryName');
      return categoryName === null
        ? invalid('categoryName')
        : Result.ok({ catalogEdit, serviceCategoryId, categoryName });
    }
    case CatalogEdit.RemoveCategory: {
      const serviceCategoryId = categoryIdOf(payload);
      return serviceCategoryId === null
        ? invalid('serviceCategoryId')
        : Result.ok({ catalogEdit, serviceCategoryId });
    }
    case CatalogEdit.OrderCategories: {
      const raw = StoredFields.field(payload, 'serviceCategoryIds');
      const serviceCategoryIds = Array.isArray(raw)
        ? idsOf(raw, ServiceCategoryId.parse, ORDER_MAX)
        : null;
      return serviceCategoryIds === null
        ? invalid('serviceCategoryIds')
        : Result.ok({ catalogEdit, serviceCategoryIds });
    }
    case CatalogEdit.AddService: {
      const draft = draftOf(payload);
      if (!draft.ok) return draft;
      const addOn = addOnOf(payload);
      if (!addOn.ok) return addOn;
      const opening = openingOf(payload, true);
      return opening.ok
        ? Result.ok({
            ...draft.value,
            ...addOn.value,
            ...opening.value,
            catalogEdit,
          })
        : opening;
    }
    case CatalogEdit.LaunchService: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const draft = draftOf(payload);
      if (!draft.ok) return draft;
      const addOn = addOnOf(payload);
      if (!addOn.ok) return addOn;
      const opening = openingOf(payload, false);
      if (!opening.ok) return opening;
      const launch = opening.value;
      return launch.serviceStatus === ServiceStatus.Draft
        ? invalid('serviceStatus')
        : Result.ok({
            ...draft.value,
            ...addOn.value,
            ...launch,
            catalogEdit,
            serviceId,
          });
    }
    case CatalogEdit.ChangeService: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const draft = draftOf(payload);
      if (!draft.ok) return draft;
      const addOn = addOnOf(payload);
      return addOn.ok
        ? Result.ok({ ...draft.value, ...addOn.value, catalogEdit, serviceId })
        : addOn;
    }
    case CatalogEdit.SetServiceStatus: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const serviceStatus = StoredFields.field(payload, 'serviceStatus');
      return ServiceLifecycle.isPublishedStatus(serviceStatus)
        ? Result.ok({ catalogEdit, serviceId, serviceStatus })
        : invalid('serviceStatus');
    }
    case CatalogEdit.OrderServices: {
      const raw = StoredFields.field(payload, 'serviceIds');
      const serviceIds = Array.isArray(raw)
        ? idsOf(raw, ServiceId.parse, ORDER_MAX)
        : null;
      return serviceIds === null
        ? invalid('serviceIds')
        : Result.ok({ catalogEdit, serviceIds });
    }
    case CatalogEdit.AddVariant: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const draft = variantDraftOf(payload);
      return draft.ok
        ? Result.ok({ ...draft.value, catalogEdit, serviceId })
        : draft;
    }
    case CatalogEdit.ChangeVariant: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const variantId = variantIdOf(payload);
      if (variantId === null) return invalid('variantId');
      const draft = variantDraftOf(payload);
      return draft.ok
        ? Result.ok({ ...draft.value, catalogEdit, serviceId, variantId })
        : draft;
    }
    case CatalogEdit.RemoveVariant: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const variantId = variantIdOf(payload);
      return variantId === null
        ? invalid('variantId')
        : Result.ok({ catalogEdit, serviceId, variantId });
    }
    case CatalogEdit.OrderVariants: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const raw = StoredFields.field(payload, 'variantIds');
      const variantIds = Array.isArray(raw)
        ? idsOf(raw, ServiceVariantId.parse, ORDER_MAX)
        : null;
      return variantIds === null
        ? invalid('variantIds')
        : Result.ok({ catalogEdit, serviceId, variantIds });
    }
    case CatalogEdit.SetServiceCover: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const stagedName = StoredFields.field(payload, 'stagedName');
      if (typeof stagedName !== 'string') return invalid('stagedName');
      const mediaWidth = figureOf(payload, 'mediaWidth');
      if (mediaWidth === null) return invalid('mediaWidth');
      const mediaHeight = figureOf(payload, 'mediaHeight');
      if (mediaHeight === null) return invalid('mediaHeight');
      return Result.ok({
        catalogEdit,
        serviceId,
        stagedName,
        mediaWidth,
        mediaHeight,
      });
    }
    case CatalogEdit.RemoveServiceCover:
    case CatalogEdit.DiscardServiceDraft:
    case CatalogEdit.CancelServiceChange:
    case CatalogEdit.CancelServiceLaunch:
    case CatalogEdit.DiscardService: {
      const serviceId = serviceIdOf(payload);
      return serviceId === null
        ? invalid('serviceId')
        : Result.ok({ catalogEdit, serviceId });
    }
    case CatalogEdit.SaveServiceDraft: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const draft = draftOf(payload);
      return draft.ok
        ? Result.ok({ ...draft.value, catalogEdit, serviceId })
        : draft;
    }
    case CatalogEdit.ScheduleServiceChange: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      // Whether the day is after today is the system's question, on each
      // shop's clock; the wire only reads a day.
      const raw = StoredFields.field(payload, 'fromLocalDate');
      const fromLocalDate =
        typeof raw === 'string' ? LocalDate.parse(raw) : null;
      if (fromLocalDate === null || !fromLocalDate.ok) {
        return invalid('fromLocalDate');
      }
      const draft = draftOf(payload);
      return draft.ok
        ? Result.ok({
            ...draft.value,
            catalogEdit,
            serviceId,
            fromLocalDate: fromLocalDate.value,
          })
        : draft;
    }
  }
}

/**
 * `editCatalog` `{ catalogEdit, …the act's fields, operationId }` →
 * `{ catalogEdit }` — a token whose roles write the catalogue
 * (`Roles.CATALOG`); the pipeline asks the stored account again.
 */
export function decodeEditCatalog(
  request: WireRequest,
): Result<EditCatalogCommand, EdgeError> {
  const caller = callerOf(request);
  const admitted = admitCatalogCaller(caller);
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const catalogEdit = StoredFields.field(payload, 'catalogEdit');
  if (!Tag.has(CatalogEdit, catalogEdit)) return invalid('catalogEdit');
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  const asked = requestOf(catalogEdit, payload);
  if (!asked.ok) return asked;
  return Result.ok({ ...caller, ...asked.value, operationId });
}
