import {
  CustomerPhotoConsent,
  PhotoConsent,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
} from '@creativo/domains/catalog/components';
import { CatalogError } from '@creativo/domains/catalog/errors';
import { PrivacyError } from '@creativo/domains/governance/errors';
import {
  admitGalleryCaller,
  type CatalogCaller,
  type EditServiceGalleryCommand,
  type ServicePhotoConsentEvent,
} from '@creativo/domains/catalog/pipelines';
import type { SetPhotoConsentCommand } from '@creativo/domains/customers/pipelines';
import {
  AppointmentPhotoId,
  CustomerId,
  Result,
  ServiceId,
  ServicePhotoId,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import {
  type ConsentRecord,
  ServicePhotoSystem,
} from '@creativo/domains/catalog/systems';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import type { DocumentWriteEvent, StoredSnapshot } from './triggers.wire';
import {
  idOf,
  idsOf,
  operationIdOf,
  type Payload,
  payloadOf,
  type WireRequest,
} from './wire-read';

/**
 * THE SERVICE GALLERY'S WIRE (`docs/designs/catalogue-editor.md`
 * «Gallery») — the two callables, `editServiceGallery` and
 * `setPhotoConsent`, and the consent trigger's event on `customers/{id}`.
 *
 * The callers and their roles come off the VERIFIED token, never the
 * payload, and the token gate is asked before the payload is read: a
 * gallery act needs a staff token (`CATALOG_EDIT_UNAUTHENTICATED`,
 * `CATALOG_EDIT_FORBIDDEN`), a consent answer a session
 * (`PRIVACY_UNAUTHENTICATED`). Every field is re-read through its smart
 * constructor or a type check, the first unreadable one named
 * (`CATALOG_EDIT_INVALID_INPUT`, `PRIVACY_INVALID_INPUT`). The act's name
 * (`operationId`) is REQUIRED: a replay is the same act, and an added
 * photo's id. Whether a staged name and size are a picture's, and who
 * may touch which service, is the system's question, not the wire's.
 */

const invalid = (field: string) =>
  Result.err(CatalogError.editInvalidInput(field));

/** The verified caller, as the pipeline's gate reads them. */
function callerOf(request: WireRequest): CatalogCaller {
  return {
    callerUserId: callerUserId(request),
    callerRoles: callerKnownRoles(request),
  };
}

/** A finite number as sent — the system judges it — else `null`. */
function figureOf(payload: Payload, field: string): number | null {
  const raw = StoredFields.field(payload, field);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

function serviceIdOf(payload: Payload): ServiceId | null {
  return idOf(StoredFields.field(payload, 'serviceId'), ServiceId.parse);
}

/** One gallery act's own fields, by its tag — or the first unreadable one. */
function requestOf(
  serviceGalleryEdit: ServiceGalleryEdit,
  payload: Payload,
): Result<ServiceGalleryCall.Request, EdgeError> {
  switch (serviceGalleryEdit) {
    case ServiceGalleryEdit.AddUpload: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const stagedName = StoredFields.field(payload, 'stagedName');
      if (typeof stagedName !== 'string') return invalid('stagedName');
      const mediaWidth = figureOf(payload, 'mediaWidth');
      if (mediaWidth === null) return invalid('mediaWidth');
      const mediaHeight = figureOf(payload, 'mediaHeight');
      if (mediaHeight === null) return invalid('mediaHeight');
      return Result.ok({
        serviceGalleryEdit,
        serviceId,
        stagedName,
        mediaWidth,
        mediaHeight,
      });
    }
    case ServiceGalleryEdit.AddVisitPhoto: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const appointmentPhotoId = idOf(
        StoredFields.field(payload, 'appointmentPhotoId'),
        AppointmentPhotoId.parse,
      );
      return appointmentPhotoId === null
        ? invalid('appointmentPhotoId')
        : Result.ok({ serviceGalleryEdit, serviceId, appointmentPhotoId });
    }
    case ServiceGalleryEdit.RemovePhoto: {
      const servicePhotoId = idOf(
        StoredFields.field(payload, 'servicePhotoId'),
        ServicePhotoId.parse,
      );
      return servicePhotoId === null
        ? invalid('servicePhotoId')
        : Result.ok({ serviceGalleryEdit, servicePhotoId });
    }
    case ServiceGalleryEdit.OrderPhotos: {
      const serviceId = serviceIdOf(payload);
      if (serviceId === null) return invalid('serviceId');
      const raw = StoredFields.field(payload, 'servicePhotoIds');
      const servicePhotoIds =
        raw === undefined
          ? null
          : idsOf(
              raw,
              ServicePhotoId.parse,
              ServicePhotoSystem.MAX_PER_SERVICE,
            );
      return servicePhotoIds === null
        ? invalid('servicePhotoIds')
        : Result.ok({ serviceGalleryEdit, serviceId, servicePhotoIds });
    }
  }
}

/**
 * The ONE reading of an `editServiceGallery` call: the verified caller's
 * gate before the payload, the act's tag and name, then its own fields.
 */
export function decodeEditServiceGallery(
  request: WireRequest,
): Result<EditServiceGalleryCommand, EdgeError> {
  const caller = callerOf(request);
  const admitted = admitGalleryCaller(caller);
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const serviceGalleryEdit = StoredFields.field(payload, 'serviceGalleryEdit');
  if (!Tag.has(ServiceGalleryEdit, serviceGalleryEdit)) {
    return invalid('serviceGalleryEdit');
  }
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  const asked = requestOf(serviceGalleryEdit, payload);
  if (!asked.ok) return asked;
  return Result.ok({ ...caller, ...asked.value, operationId });
}

/**
 * The ONE reading of a `setPhotoConsent` call: a session first, then the
 * answer (`GRANTED` or `NOT_GIVEN`), the record — absent or `null` is the
 * caller's own; a record named is staff's to answer for, which the
 * pipeline asks of the STORED roles — and the act's name.
 */
export function decodeSetPhotoConsent(
  request: WireRequest,
): Result<SetPhotoConsentCommand, EdgeError> {
  const callerUid = callerUserId(request);
  if (callerUid === null) return Result.err(PrivacyError.unauthenticated());
  const payload = payloadOf(request);
  const photoConsent = StoredFields.field(payload, 'photoConsent');
  if (!Tag.has(PhotoConsent, photoConsent)) {
    return Result.err(PrivacyError.invalidInput('photoConsent'));
  }
  const rawCustomerId = StoredFields.field(payload, 'customerId');
  const customerId =
    rawCustomerId === undefined || rawCustomerId === null
      ? null
      : idOf(rawCustomerId, CustomerId.parse);
  if (
    customerId === null &&
    rawCustomerId !== undefined &&
    rawCustomerId !== null
  ) {
    return Result.err(PrivacyError.invalidInput('customerId'));
  }
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) {
    return Result.err(PrivacyError.invalidInput('operationId'));
  }
  return Result.ok({
    callerUserId: callerUid,
    callerRoles: callerKnownRoles(request),
    customerId,
    photoConsent,
    operationId,
  });
}

/**
 * One side of a record's write as the consent pass reads it: its consent
 * and erasure slices, both well-formed — else `null`, as for an absent
 * side. An unreadable record therefore counts as no consent: its photos
 * are taken out of view, never put in it.
 */
function consentOf(snapshot: StoredSnapshot | undefined): ConsentRecord | null {
  if (snapshot?.exists !== true) return null;
  const data = snapshot.data();
  if (data === undefined) return null;
  if (CustomerPhotoConsent.fieldFault(data) !== null) return null;
  if (ErasureLifecycle.fieldFault(data) !== null) return null;
  return data as unknown as ConsentRecord;
}

/**
 * A client record's write as the gallery's consent pass reads it — its id
 * and its consent on both sides — or `null` for an id that is no record's.
 */
export function decodeServicePhotoConsentEvent(
  event: DocumentWriteEvent<{ readonly customerId: string }>,
): ServicePhotoConsentEvent | null {
  const customerId = CustomerId.parse(event.params.customerId);
  if (!customerId.ok) return null;
  return {
    customerId: customerId.value,
    before: consentOf(event.data?.before),
    after: consentOf(event.data?.after),
  };
}
