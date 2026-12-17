import {
  type CatalogCall,
  CatalogEdit,
  type LocalizedText,
  type ServiceDraft,
  ServiceStatus,
} from '@core/components';
import { CatalogError } from '@core/errors';
import {
  type CatalogCaller,
  admitCatalogCaller,
  type EditCatalogCommand,
} from '@core/pipelines';
import {
  Result,
  ServiceCategoryId,
  ServiceId,
  StoredFields,
  Tag,
} from '@core/primitives';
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
  const popular = StoredFields.field(payload, 'popular');
  if (typeof popular !== 'boolean') return invalid('popular');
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
    name,
    description,
    categoryId,
    popular,
    priceCents,
    currency,
    durationMinutes,
    setupMinutes,
    cleanupMinutes,
  });
}

function serviceIdOf(payload: Payload): ServiceId | null {
  return idOf(StoredFields.field(payload, 'serviceId'), ServiceId.parse);
}

function categoryIdOf(payload: Payload): ServiceCategoryId | null {
  return idOf(
    StoredFields.field(payload, 'serviceCategoryId'),
    ServiceCategoryId.parse,
  );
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
      return draft.ok ? Result.ok({ ...draft.value, catalogEdit }) : draft;
    }
    case CatalogEdit.ChangeService: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const draft = draftOf(payload);
      return draft.ok
        ? Result.ok({ ...draft.value, catalogEdit, serviceId })
        : draft;
    }
    case CatalogEdit.SetServiceStatus: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const serviceStatus = StoredFields.field(payload, 'serviceStatus');
      return Tag.has(ServiceStatus, serviceStatus)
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
    case CatalogEdit.RemoveServiceCover: {
      const serviceId = serviceIdOf(payload);
      return serviceId === null
        ? invalid('serviceId')
        : Result.ok({ catalogEdit, serviceId });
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
