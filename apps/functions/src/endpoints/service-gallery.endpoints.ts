import { onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  editServiceGallery as editServiceGalleryPipeline,
  syncServicePhotoConsent,
} from '@creativo/domains/catalog/pipelines';
import { setPhotoConsent as setPhotoConsentPipeline } from '@creativo/domains/customers/pipelines';
import { retryingTrigger } from '../edge';
import {
  CUSTOMER_DOC,
  LOG_DIGEST_SECRETS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeEditServiceGallery,
  decodeServicePhotoConsentEvent,
  decodeSetPhotoConsent,
} from '../wire/service-gallery.wire';
import { type DocumentWriteEvent, failOnRefusal } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const SYNC_CONSENT_FN = 'syncServicePhotoConsent';

/**
 * The service gallery (`docs/designs/catalogue-editor.md` «Gallery»):
 * staff add, remove and order a service's photos; a client — or staff
 * for them — answers whether photos of their visits may be shown; and
 * every change of that answer moves their photos in or out of public view
 * (instantiated after global options).
 */
export function createServiceGalleryEndpoints() {
  /**
   * One gallery act: a photo added from a staged upload or a visit photo,
   * removed, or the gallery reordered — the documents that change, each
   * with its `CATALOG_SERVICE_PHOTO_*` row, in one commit. A public copy is
   * made in `media/` first, so it takes the Storage ports beside the
   * server's.
   */
  const editServiceGallery = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EditServiceGallery, null),
      root.gallery,
      decodeEditServiceGallery,
      (ports, cmd) => editServiceGalleryPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A client's answer on their own record, or staff's on a client's
   * («Agreed in person»): the record's consent fields and its
   * `PRIVACY_PHOTO_CONSENT_SET` row, in one commit.
   */
  const setPhotoConsent = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetPhotoConsent, null),
      root.ports,
      decodeSetPhotoConsent,
      (ports, cmd) => setPhotoConsentPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * Every client record write: when whether its photos may be public
   * changed (an answer, an erasure begun), the client's gallery photos
   * are published or taken back. Retried: every step is idempotent.
   */
  const syncServicePhotoConsentOnCustomerWrite = onDocumentWritten(
    { document: CUSTOMER_DOC, retry: true },
    retryingTrigger(
      { fn: SYNC_CONSENT_FN, timeoutSeconds: null },
      root.edge,
      async (event: DocumentWriteEvent<{ readonly customerId: string }>) => {
        const cmd = decodeServicePhotoConsentEvent(event);
        if (cmd === null) return;
        failOnRefusal(await syncServicePhotoConsent(root.gallery())(cmd));
      },
    ),
  );

  return {
    editServiceGallery,
    setPhotoConsent,
    syncServicePhotoConsentOnCustomerWrite,
  };
}
