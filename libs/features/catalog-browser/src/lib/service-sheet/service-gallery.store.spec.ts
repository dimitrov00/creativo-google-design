import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';
import {
  CATALOG_PORTS,
  MEDIA_RESOLVE_PORTS,
  SERVICE_GALLERY_READ_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { ServicePhotoLifecycle } from '@creativo/domains/catalog/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { ServiceGalleryReadPorts } from '@creativo/domains/catalog/ports';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  Result,
  ServiceId,
  ServicePhotoId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryMediaResolvePorts,
} from '@creativo/domains/contracts/testing';
import {
  memoryCatalogReadPorts,
  memoryServiceGalleryReadPorts,
  servicePhotoFixture,
} from '@creativo/domains/catalog/testing';
import { ServiceGalleryStore } from './service-gallery.store';

const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');

/** A photo of `serviceId` at place `sortOrder`, its picture under its own id. */
function photo(
  id: string,
  sortOrder: number,
  serviceId: ServiceId = CUT,
  overrides: Partial<ServicePhoto> = {},
): ServicePhoto {
  return servicePhotoFixture({
    id: ServicePhotoId.of(id),
    serviceId,
    sortOrder,
    photoMediaPath: `media/services/${serviceId}/gallery/${id}`,
    ...overrides,
  });
}

const urlOf = (photo: ServicePhoto): string =>
  `https://media.test/${photo.photoMediaPath}`;

function setUp(options: {
  readonly reads?: ServiceGalleryReadPorts | null;
  readonly notFound?: readonly string[];
}): ServiceGalleryStore {
  TestBed.configureTestingModule({
    providers: [
      ServiceGalleryStore,
      { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      {
        provide: MEDIA_RESOLVE_PORTS,
        useValue: memoryMediaResolvePorts({ notFound: options.notFound }),
      },
      ...(options.reads === null
        ? []
        : [
            {
              provide: SERVICE_GALLERY_READ_PORTS,
              useValue: options.reads ?? memoryServiceGalleryReadPorts(),
            },
          ]),
    ],
  });
  return TestBed.inject(ServiceGalleryStore);
}

/** Effects, the read's answer and the resolves' promises — each pass flushes one generation. */
async function settle(): Promise<void> {
  for (let pass = 0; pass < 4; pass++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('ServiceGalleryStore — the shop’s own photos on the service sheet', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('resolves the service’s published photos in the gallery’s one order: by place, then by id', async () => {
    const late = photo('op-c', 2);
    const tieB = photo('op-b', 1);
    const tieA = photo('op-a', 1);
    const first = photo('op-d', 0);
    const store = setUp({
      reads: memoryServiceGalleryReadPorts({
        servicePhotos: [late, tieB, tieA, first, photo('op-x', 0, BEARD)],
      }),
    });
    store.show(CUT);
    await settle();

    expect(store.photoUrls()).toEqual([
      urlOf(first),
      urlOf(tieA),
      urlOf(tieB),
      urlOf(late),
    ]);
  });

  it('never shows a photo still waiting for its client’s yes', async () => {
    const waiting = photo('op-wait', 0, CUT, {
      subjectCustomerId: CustomerId.of('cus-petar'),
      ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
    });
    const shown = photo('op-shown', 1);
    const store = setUp({
      reads: memoryServiceGalleryReadPorts({ servicePhotos: [waiting, shown] }),
    });
    store.show(CUT);
    await settle();

    expect(store.photoUrls()).toEqual([urlOf(shown)]);
  });

  it('leaves out a picture Storage cannot find, and keeps the rest', async () => {
    const gone = photo('op-gone', 0);
    const kept = photo('op-kept', 1);
    const store = setUp({
      reads: memoryServiceGalleryReadPorts({ servicePhotos: [gone, kept] }),
      notFound: [gone.photoMediaPath],
    });
    store.show(CUT);
    await settle();

    expect(store.photoUrls()).toEqual([urlOf(kept)]);
  });

  it('has no photos without the read port — a host that binds none', async () => {
    const store = setUp({ reads: null });
    store.show(CUT);
    await settle();

    expect(store.photoUrls()).toEqual([]);
  });

  it('has no photos when the read answers a failure, or its stream errors', async () => {
    const failing = setUp({
      reads: {
        observePublishedServicePhotos: () =>
          throwError(() => new Error('listener torn down')),
      },
    });
    failing.show(CUT);
    await settle();
    expect(failing.photoUrls()).toEqual([]);
    TestBed.resetTestingModule();

    const answers = new Subject<
      Result<readonly ServicePhoto[], RepositoryError>
    >();
    const refused = setUp({
      reads: { observePublishedServicePhotos: () => answers },
    });
    refused.show(CUT);
    await settle();
    answers.next(Result.ok([photo('op-a', 0)]));
    await settle();
    expect(refused.photoUrls()).toEqual([urlOf(photo('op-a', 0))]);

    answers.next(
      Result.err(RepositoryError.readFailed('servicePhotos', 'unavailable')),
    );
    await settle();
    expect(refused.photoUrls()).toEqual([]);
  });

  it('waits for a slow read with no photos, then shows them when it answers', async () => {
    const answers = new Subject<
      Result<readonly ServicePhoto[], RepositoryError>
    >();
    const store = setUp({
      reads: { observePublishedServicePhotos: () => answers },
    });
    store.show(CUT);
    await settle();
    expect(store.photoUrls()).toEqual([]);

    answers.next(Result.ok([photo('op-a', 0)]));
    await settle();
    expect(store.photoUrls()).toEqual([urlOf(photo('op-a', 0))]);
  });

  it('follows the sheet’s subject, and never shows the last service’s photos on the next', async () => {
    const reads = new Map<
      ServiceId,
      Subject<Result<readonly ServicePhoto[], RepositoryError>>
    >([
      [CUT, new Subject()],
      [BEARD, new Subject()],
    ]);
    const store = setUp({
      reads: {
        observePublishedServicePhotos: (serviceId) => {
          const answers = reads.get(serviceId);
          if (answers === undefined) throw new Error(`no read ${serviceId}`);
          return answers;
        },
      },
    });
    store.show(CUT);
    await settle();
    reads.get(CUT)?.next(Result.ok([photo('op-cut', 0)]));
    await settle();
    expect(store.photoUrls()).toEqual([urlOf(photo('op-cut', 0))]);

    store.show(BEARD);
    await settle();
    // The cut's listener is closed and the beard's has not answered yet.
    reads.get(CUT)?.next(Result.ok([photo('op-cut-2', 1)]));
    await settle();
    expect(store.photoUrls()).toEqual([]);

    const beard = photo('op-beard', 0, BEARD);
    reads.get(BEARD)?.next(Result.ok([beard]));
    await settle();
    expect(store.photoUrls()).toEqual([urlOf(beard)]);
  });
});
