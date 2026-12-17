import {
  Callables,
  type GatewayPorts,
  type PhotoConsentPorts,
  type ServiceGalleryEditPorts,
} from '@core/ports';

/**
 * THE SERVICE GALLERY'S CALLS as the web's ports
 * (`docs/designs/catalogue-editor.md` «Gallery»): `editServiceGallery`
 * (`ServiceGalleryEditPorts`) and `setPhotoConsent` (`PhotoConsentPorts`),
 * each dialled through the ONE typed callable client
 * (`gateway.callableClient`) — the act the screen's store built, sent as it
 * is with its own minted operation id; the answer decoded by its call
 * component; a failure the one `PipelineError` classification.
 */
export const serviceGalleryEditPorts = (
  gateway: GatewayPorts,
): ServiceGalleryEditPorts => ({
  editServiceGallery: gateway.callableClient(Callables.EditServiceGallery),
});

export const photoConsentPorts = (
  gateway: GatewayPorts,
): PhotoConsentPorts => ({
  setPhotoConsent: gateway.callableClient(Callables.SetPhotoConsent),
});
