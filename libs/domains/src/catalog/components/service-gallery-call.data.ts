import {
  type AppointmentPhotoId,
  type ClientOperationId,
  Result,
  type ServiceId,
  type ServicePhotoId,
} from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import { CallAnswer } from '@creativo/domains/contracts/components';
import { ServicePhotoStatus } from './service-photo-lifecycle.data';

/**
 * Which act an `editServiceGallery` call makes — the ONLY source of these
 * strings, the field `serviceGalleryEdit`
 * (`docs/designs/catalogue-editor.md` «Gallery»): a photo added from a
 * picture the caller staged, or from a visit's photo; a photo removed; the
 * gallery put in a new order.
 */
export const ServiceGalleryEdit = {
  /** A picture the caller staged under their own account — published at once. */
  AddUpload: 'ADD_UPLOAD',
  /** A visit's photo — published when its client has agreed, else waiting for them. */
  AddVisitPhoto: 'ADD_VISIT_PHOTO',
  /** A photo taken out of the gallery, and its public copy with it. */
  RemovePhoto: 'REMOVE_PHOTO',
  /** The gallery's photos named, put in the order sent. */
  OrderPhotos: 'ORDER_PHOTOS',
} as const;
export type ServiceGalleryEdit =
  (typeof ServiceGalleryEdit)[keyof typeof ServiceGalleryEdit];

export const ServiceGalleryCall = {
  /** `editServiceGallery`'s answer: the act made, and the status of a photo it added. */
  decodeSaved(raw: unknown): Result<ServiceGalleryCall.Saved, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const serviceGalleryEdit = CallAnswer.tag(
      answer,
      'serviceGalleryEdit',
      ServiceGalleryEdit,
    );
    const status = answer['servicePhotoStatus'];
    const servicePhotoStatus =
      status === null
        ? null
        : CallAnswer.tag(answer, 'servicePhotoStatus', ServicePhotoStatus);
    return serviceGalleryEdit === null ||
      (status !== null && servicePhotoStatus === null)
      ? CallAnswer.unusable()
      : Result.ok({ serviceGalleryEdit, servicePhotoStatus });
  },
} as const;

export namespace ServiceGalleryCall {
  /**
   * A photo from a picture the caller staged under their own account
   * (`pending/{caller}/{stagedName}`, `StagedUploadPorts`): the bytes never
   * ride the call, and the act's name is the photo's id.
   */
  export type AddUpload = {
    readonly serviceGalleryEdit: typeof ServiceGalleryEdit.AddUpload;
    readonly serviceId: ServiceId;
    /** The staged file's name under `pending/{caller}/`. */
    readonly stagedName: string;
    /** The picture's pixel size, as the browser measured it. */
    readonly mediaWidth: number;
    readonly mediaHeight: number;
  };
  /** A visit's photo, by its id: the server reads the visit, its client and its picture. */
  export type AddVisitPhoto = {
    readonly serviceGalleryEdit: typeof ServiceGalleryEdit.AddVisitPhoto;
    readonly serviceId: ServiceId;
    readonly appointmentPhotoId: AppointmentPhotoId;
  };
  export type RemovePhoto = {
    readonly serviceGalleryEdit: typeof ServiceGalleryEdit.RemovePhoto;
    readonly servicePhotoId: ServicePhotoId;
  };
  export type OrderPhotos = {
    readonly serviceGalleryEdit: typeof ServiceGalleryEdit.OrderPhotos;
    readonly serviceId: ServiceId;
    /** The photos to reorder, in their new order: they take the places they hold between them. */
    readonly servicePhotoIds: readonly ServicePhotoId[];
  };
  /** What one `editServiceGallery` call asks — flat variants on `serviceGalleryEdit`. */
  export type Request = AddUpload | AddVisitPhoto | RemovePhoto | OrderPhotos;
  /** `editServiceGallery` on the wire: the act and its name — an added photo's id is the act's. */
  export type Edit = Request & {
    readonly operationId: ClientOperationId;
  };
  /** The act the call made; for an added photo, whether it is public or waits for its client. */
  export type Saved = {
    readonly serviceGalleryEdit: ServiceGalleryEdit;
    readonly servicePhotoStatus: ServicePhotoStatus | null;
  };
}
