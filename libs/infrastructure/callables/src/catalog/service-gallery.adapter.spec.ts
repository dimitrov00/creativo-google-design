import { describe, expect, it } from 'vitest';
import {
  PhotoConsent,
  type PhotoConsentCall,
} from '@creativo/domains/customers/components';
import {
  type ServiceGalleryCall,
  ServiceGalleryEdit,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  AppointmentPhotoId,
  ClientOperationId,
  CustomerId,
  Result,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  deepFreeze,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  photoConsentPorts,
  serviceGalleryEditPorts,
} from './service-gallery.adapter';

const EDIT: ServiceGalleryCall.Edit = {
  serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
  serviceId: ServiceId.of('svc-classic-cut'),
  appointmentPhotoId: AppointmentPhotoId.of('photo-an-august-1'),
  operationId: unwrapOk(ClientOperationId.parse('op-gallery-add-0001')),
};

const WAITS: ServiceGalleryCall.Saved = {
  serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
  servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
};

const CONSENT: PhotoConsentCall.Set = {
  customerId: CustomerId.of('cus_0123456789abcdef0123'),
  photoConsent: PhotoConsent.Granted,
  operationId: unwrapOk(ClientOperationId.parse('op-photo-consent-0001')),
};

describe('serviceGalleryEditPorts', () => {
  it('editServiceGallery dials editServiceGallery with the act as built, answering whether the photo shows or waits', async () => {
    const calls: GatewayCall[] = [];
    const ports = serviceGalleryEditPorts(
      scriptedGatewayPorts(
        { [Callables.EditServiceGallery]: () => Result.ok(WAITS) },
        calls,
      ),
    );
    const edit = deepFreeze({ ...EDIT });

    const answer = await ports.editServiceGallery(edit);

    expect(unwrapOk(answer)).toBe(WAITS);
    expect(calls).toEqual([
      { callable: Callables.EditServiceGallery, input: EDIT },
    ]);
    // The act is sent as it is: the same object, untouched.
    expect(calls[0]?.input).toBe(edit);
  });

  it('hands a refusal on as the one PipelineError, its server code kept', async () => {
    const refused = PipelineError.fromWire('functions/permission-denied', {
      errorCode: 'CATALOG_SERVICE_PHOTO_FORBIDDEN',
    });
    const ports = serviceGalleryEditPorts(
      scriptedGatewayPorts({
        [Callables.EditServiceGallery]: () => Result.err(refused),
      }),
    );

    const error = unwrapErr(await ports.editServiceGallery(EDIT));

    expect(error).toBe(refused);
    expect(error.serverErrorCode).toBe('CATALOG_SERVICE_PHOTO_FORBIDDEN');
  });
});

describe('photoConsentPorts', () => {
  it('setPhotoConsent dials setPhotoConsent with the answer as captured, answering what the record now holds', async () => {
    const calls: GatewayCall[] = [];
    const saved: PhotoConsentCall.Saved = {
      photoConsent: PhotoConsent.Granted,
    };
    const ports = photoConsentPorts(
      scriptedGatewayPorts(
        { [Callables.SetPhotoConsent]: () => Result.ok(saved) },
        calls,
      ),
    );
    const call = deepFreeze({ ...CONSENT });

    const answer = await ports.setPhotoConsent(call);

    expect(unwrapOk(answer)).toBe(saved);
    expect(calls).toEqual([
      { callable: Callables.SetPhotoConsent, input: CONSENT },
    ]);
    expect(calls[0]?.input).toBe(call);
  });

  it('answers PIPELINE_UNKNOWN when the client cannot reach the callable', async () => {
    const ports = photoConsentPorts(scriptedGatewayPorts());

    const error = unwrapErr(await ports.setPhotoConsent(CONSENT));

    expect(error.errorCode).toBe(PipelineErrorCode.Unknown);
  });
});
