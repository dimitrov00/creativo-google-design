import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Role } from '@creativo/domains/identity/components';
import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
  ServicePhotoLifecycle,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type { ServiceGalleryStaffReadPorts } from '@creativo/domains/catalog/ports';
import {
  BarberId,
  Result,
  ServiceId,
  ServicePhotoId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  memoryIdPorts,
  memoryMediaResolvePorts,
} from '@creativo/domains/contracts/testing';
import {
  memoryCatalogEditorReadPorts,
  memoryCatalogReadPorts,
  memoryServiceGalleryStaffReadPorts,
  servicePhotoFixture,
} from '@creativo/domains/catalog/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';
import { AccountStateService } from '@creativo/features/session';
import {
  CATALOG_EDIT_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  ID_PORTS,
  MEDIA_RESOLVE_PORTS,
  SERVICE_GALLERY_EDIT_PORTS,
  SERVICE_GALLERY_STAFF_READ_PORTS,
  STAGED_UPLOAD_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import { AdminServicesStore } from './admin-services.store';

/*
 * The admin services store's gallery (`docs/designs/catalogue-editor.md`
 * «Gallery»): the open service's photos read live and resolved, the
 * pictures added one at a time within the gallery's room, and the acts it
 * names to `editServiceGallery` — recorded here and answered as the case
 * sets.
 */

const CUT = serviceFixture({ id: ServiceId.of('svc-cut') });
const WAITING_PATH = 'appointmentPhotos/apt-1/photo-visit-1';

/** A photo of the cut's gallery at `sortOrder`. */
const photoAt = (id: string, sortOrder: number): ServicePhoto =>
  servicePhotoFixture({
    id: ServicePhotoId.of(id),
    serviceId: CUT.id,
    sortOrder,
  });

/** A visit's photo waiting for its client — its picture the visit's own, out of a content editor's reach. */
const WAITING: ServicePhoto = servicePhotoFixture({
  id: ServicePhotoId.of('p-waiting'),
  serviceId: CUT.id,
  sortOrder: 1,
  photoMediaPath: WAITING_PATH,
  photoMediaWidth: null,
  photoMediaHeight: null,
  addedByUserId: UserId.of('u-ivan'),
  ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
});

const EDITOR: User = registeredUserFixture({
  id: UserId.of('u-editor'),
  roles: [Role.ContentManager],
});
const IVAN: User = registeredUserFixture({
  id: UserId.of('u-ivan'),
  roles: [Role.Barber],
  linkedBarberId: BarberId.of('ivan'),
});

const JPEG = new File([new Uint8Array(2048)], 'cut.jpg', {
  type: 'image/jpeg',
});

/** The acts sent, the pictures staged, and how many acts are answered before a refusal. */
const calls: {
  sent: ServiceGalleryCall.Edit[];
  staged: string[];
  refuseAfter: number | null;
} = { sent: [], staged: [], refuseAfter: null };

const LIMIT = PipelineError.of(
  PipelineErrorCode.InvalidRequest,
  CatalogErrorCode.ServicePhotoLimit,
  null,
  null,
);

beforeEach(() => {
  calls.sent = [];
  calls.staged = [];
  calls.refuseAfter = null;
  // The browser's own picture reading, which jsdom has none of.
  vi.stubGlobal('createImageBitmap', async () => ({
    width: 1200,
    height: 1500,
    close: () => undefined,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function storeOver(
  photos: readonly ServicePhoto[],
  account: User = EDITOR,
  gallery: ServiceGalleryStaffReadPorts = memoryServiceGalleryStaffReadPorts({
    servicePhotos: photos,
  }),
): AdminServicesStore {
  TestBed.configureTestingModule({
    providers: [
      AdminServicesStore,
      {
        provide: CATALOG_EDITOR_READ_PORTS,
        useValue: memoryCatalogEditorReadPorts({ services: [CUT] }),
      },
      { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      { provide: CATALOG_EDIT_PORTS, useValue: { editCatalog: vi.fn() } },
      { provide: ID_PORTS, useValue: memoryIdPorts('operation-0123456789') },
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: () => FIXTURE_NOW_UTC_MS },
      },
      {
        provide: ShopZoneService,
        useValue: { defaultZone: () => signal(FIXTURE_TIME_ZONE) },
      },
      {
        provide: MEDIA_RESOLVE_PORTS,
        useValue: memoryMediaResolvePorts({ forbidden: [WAITING_PATH] }),
      },
      { provide: SERVICE_GALLERY_STAFF_READ_PORTS, useValue: gallery },
      {
        provide: SERVICE_GALLERY_EDIT_PORTS,
        useValue: {
          editServiceGallery: async (call: ServiceGalleryCall.Edit) => {
            calls.sent.push(call);
            if (
              calls.refuseAfter !== null &&
              calls.sent.length > calls.refuseAfter
            ) {
              return Result.err(LIMIT);
            }
            return Result.ok({
              serviceGalleryEdit: call.serviceGalleryEdit,
              servicePhotoStatus:
                call.serviceGalleryEdit === ServiceGalleryEdit.AddUpload
                  ? ServicePhotoStatus.Published
                  : null,
            });
          },
        },
      },
      {
        provide: STAGED_UPLOAD_PORTS,
        useValue: {
          stageUpload: async (userId: string, stagedName: string) => {
            calls.staged.push(`${userId}/${stagedName}`);
            return Result.ok(undefined);
          },
        },
      },
      {
        provide: AccountStateService,
        useValue: { userId: signal(account.id), account: signal(account) },
      },
    ],
  });
  return TestBed.inject(AdminServicesStore);
}

/** Lets the reads land and the media answers resolve. */
async function settle(): Promise<void> {
  TestBed.tick();
  await new Promise((done) => setTimeout(done));
  TestBed.tick();
}

describe('AdminServicesStore — the open service’s gallery', () => {
  it('reads it live while a sheet shows it, by place, a waiting photo too — and lets it go when the sheet closes', async () => {
    const store = storeOver([photoAt('p-last', 2), WAITING, photoAt('p-a', 0)]);
    await settle();
    expect(store.gallery()).toEqual([]);

    store.showGallery(CUT.id);
    await settle();
    expect(store.galleryListed()).toBe(true);
    expect(store.gallery().map((photo) => photo.id)).toEqual([
      'p-a',
      'p-waiting',
      'p-last',
    ]);
    expect(store.galleryRoom()).toBe(9);

    store.showGallery(null);
    await settle();
    expect(store.gallery()).toEqual([]);
  });

  it('resolves each picture; a waiting one’s, the visit’s own, stays on its placeholder', async () => {
    const store = storeOver([photoAt('p-a', 0), WAITING]);
    store.showGallery(CUT.id);
    await settle();
    const [published, waiting] = store.gallery();
    expect(published && store.photoUrlOf(published)).toBe(
      `https://media.test/media/services/${CUT.id}/gallery/p-a`,
    );
    expect(waiting && store.photoUrlOf(waiting)).toBeNull();
  });

  it('says a failed read failed, and reads again on «Опитай пак»', async () => {
    let fail = true;
    const store = storeOver([], EDITOR, {
      observeServiceGallery: () =>
        fail
          ? of(
              Result.err(
                RepositoryError.readFailed('servicePhotos', 'unavailable'),
              ),
            )
          : of(Result.ok([photoAt('p-a', 0)])),
    });
    store.showGallery(CUT.id);
    await settle();
    expect(store.galleryFailed()).toBe(true);

    fail = false;
    store.retryGallery();
    await settle();
    expect(store.galleryFailed()).toBe(false);
    expect(store.gallery().map((photo) => photo.id)).toEqual(['p-a']);
  });

  it('lets a catalogue manager arrange it and take any photo out; a barber only what they added', async () => {
    const editor = storeOver([photoAt('p-a', 0), WAITING]);
    editor.showGallery(CUT.id);
    await settle();
    expect(editor.galleryOrders()).toBe(true);
    expect(editor.gallery().map((photo) => editor.removesPhoto(photo))).toEqual(
      [true, true],
    );

    TestBed.resetTestingModule();
    const barber = storeOver([photoAt('p-a', 0), WAITING], IVAN);
    barber.showGallery(CUT.id);
    await settle();
    expect(barber.galleryOrders()).toBe(false);
    expect(barber.gallery().map((photo) => barber.removesPhoto(photo))).toEqual(
      [false, true],
    );
  });
});

describe('AdminServicesStore — adding pictures', () => {
  it('sends each picked picture in turn: staged under the signed-in account, named to ADD_UPLOAD with its size', async () => {
    const store = storeOver([photoAt('p-a', 0)]);
    store.showGallery(CUT.id);
    await settle();

    const answer = await store.addPhotos(CUT.id, [JPEG, JPEG]);

    expect(answer).toEqual({ added: 2, leftOut: 0, refusal: null });
    expect(calls.staged).toEqual([
      'u-editor/operation-0123456789-1',
      'u-editor/operation-0123456789-3',
    ]);
    expect(calls.sent).toEqual([
      {
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        serviceId: CUT.id,
        stagedName: 'operation-0123456789-1',
        mediaWidth: 1200,
        mediaHeight: 1500,
        operationId: 'operation-0123456789-2',
      },
      {
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        serviceId: CUT.id,
        stagedName: 'operation-0123456789-3',
        mediaWidth: 1200,
        mediaHeight: 1500,
        operationId: 'operation-0123456789-4',
      },
    ]);
    expect(store.galleryProgress()).toBeNull();
  });

  it('sends no more than the gallery has room for, and says how many were left out', async () => {
    const eleven = Array.from({ length: 11 }, (_, index) =>
      photoAt(`p-${index}`, index),
    );
    const store = storeOver(eleven);
    store.showGallery(CUT.id);
    await settle();

    const answer = await store.addPhotos(CUT.id, [JPEG, JPEG, JPEG]);

    expect(answer).toEqual({ added: 1, leftOut: 2, refusal: null });
    expect(calls.sent).toHaveLength(1);
  });

  it('stops at a refusal: the pictures after it are not sent', async () => {
    calls.refuseAfter = 1;
    const store = storeOver([]);
    store.showGallery(CUT.id);
    await settle();

    const answer = await store.addPhotos(CUT.id, [JPEG, JPEG, JPEG]);

    expect(answer).toEqual({ added: 1, leftOut: 0, refusal: LIMIT });
    expect(calls.sent).toHaveLength(2);
  });
});

describe('AdminServicesStore — removing and arranging', () => {
  it('names a removal and a new order, each with an operation id of its own', async () => {
    const store = storeOver([photoAt('p-a', 0), photoAt('p-b', 1)]);
    store.showGallery(CUT.id);
    await settle();

    await store.removePhoto(ServicePhotoId.of('p-a'));
    await store.orderPhotos(CUT.id, [
      ServicePhotoId.of('p-b'),
      ServicePhotoId.of('p-a'),
    ]);

    expect(calls.sent).toEqual([
      {
        serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
        servicePhotoId: 'p-a',
        operationId: 'operation-0123456789-1',
      },
      {
        serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
        serviceId: CUT.id,
        servicePhotoIds: ['p-b', 'p-a'],
        operationId: 'operation-0123456789-2',
      },
    ]);
  });
});
