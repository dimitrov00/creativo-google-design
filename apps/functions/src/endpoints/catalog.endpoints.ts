import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  editCatalog as editCatalogPipeline,
  editServiceGallery as editServiceGalleryPipeline,
  foldServiceChanges,
  setBarberOfferings as setBarberOfferingsPipeline,
  syncServicePhotoConsent,
} from '@creativo/domains/catalog/pipelines';
import { Callables } from '@creativo/domains/contracts/ports';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  CUSTOMER_DOC,
  LOG_DIGEST_SECRETS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import { decodeEditCatalog } from '../wire/catalog.wire';
import {
  decodeEditServiceGallery,
  decodeServicePhotoConsentEvent,
} from '../wire/service-gallery.wire';
import { decodeSetBarberOfferings } from '../wire/team.wire';
import { failOnRefusal, type DocumentWriteEvent } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const SYNC_CONSENT_FN = 'syncServicePhotoConsent';

export function createCatalogEndpoints() {
  /**
   * A barber's services and prices, saved as one act (team onboarding D5,
   * D6): the editor's complete list, or a colleague's terms copied. Only the
   * services whose list changes are written, stamped with the act, beside
   * one `TEAM_BARBER_OFFERINGS_CHANGED` row on the barber, in one commit.
   */
  const setBarberOfferings = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetBarberOfferings, null),
      root.ports,
      decodeSetBarberOfferings,
      (ports, cmd) => setBarberOfferingsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * One act on the catalogue (`docs/designs/catalogue-editor.md`): a
   * category or a service added, changed, removed, archived or reordered,
   * or a service's cover set from a staged upload or removed — only the
   * documents that change, each with its `CATALOG_*` row, in one commit.
   * The cover's bytes are copied into `media/` first, so it takes the
   * Storage ports beside the server's.
   */
  const editCatalog = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EditCatalog, null),
      root.photo,
      decodeEditCatalog,
      (ports, cmd) => editCatalogPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * 00:05 — just past midnight on the schedules' clock: every service's
   * scheduled change whose day has come on every shop's clock is folded
   * into its own fields, with one row each (`docs/designs/catalogue-editor.md`
   * «Drafts and scheduled changes»). Prices never wait for it — booking
   * reads a scheduled change on its day — so the catalogue's own card is
   * what it moves. A second run, or a retry, finds nothing due.
   */
  const foldServiceChangesDaily = onSchedule(
    { schedule: 'every day 00:05', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await foldServiceChanges(root.ports())());
    },
  );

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
    setBarberOfferings,
    editCatalog,
    foldServiceChangesDaily,
    editServiceGallery,
    syncServicePhotoConsentOnCustomerWrite,
  };
}
