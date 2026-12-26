import {
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { type Observable, catchError, map, of, switchMap } from 'rxjs';
import type { MediaRef } from '@creativo/domains/contracts/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { ServiceId } from '@creativo/domains/foundation/primitives';
import { ServiceGallerySystem } from '@creativo/domains/catalog/systems';
import { SERVICE_GALLERY_READ_PORTS } from '@creativo/infrastructure/port-tokens';
import {
  CatalogContentService,
  servicePhotoRefOf,
} from '../content/catalog-content.service';

/** No photos: not asked yet, still on its way, failed, or none published. */
const NO_PHOTOS: readonly ServicePhoto[] = [];

/** A published photo and its picture as the resolver reads it. */
type GalleryPicture = {
  readonly photo: ServicePhoto;
  readonly ref: MediaRef;
};

/**
 * THE SERVICE'S OWN GALLERY on its detail sheet — the photos the shop
 * published for the service on show (`SERVICE_GALLERY_READ_PORTS`, live),
 * in `ServiceGallerySystem.ordered`'s one order, each resolved through the
 * session's one media cache (`CatalogContentService.requestMedia`).
 *
 * It never stands in the sheet's way: without the port (a host that binds
 * none), while the read is on its way, after it failed, or for a picture
 * Storage has not answered, there are simply fewer photos — the sheet keeps
 * its editorial art (`serviceGalleryFrames`). A read of the PREVIOUS
 * service never shows on the next one: the sheet is reused across subjects,
 * so the answer is kept to the service on show.
 *
 * Provided by the sheet: one read per sheet, following its subject.
 */
@Injectable()
export class ServiceGalleryStore {
  private readonly reads = inject(SERVICE_GALLERY_READ_PORTS, {
    optional: true,
  });
  private readonly catalog = inject(CatalogContentService);
  private readonly serviceId = signal<ServiceId | null>(null);

  /** The live read's latest answer, for whichever service it was opened on. */
  private readonly answered = toSignal(
    toObservable(this.serviceId).pipe(
      switchMap((serviceId) => this.read(serviceId)),
    ),
    { initialValue: NO_PHOTOS },
  );

  /** The service on show's published photos with their pictures, in the gallery's order. */
  private readonly pictures = computed<readonly GalleryPicture[]>(() => {
    const serviceId = this.serviceId();
    const own = this.answered().filter(
      (photo) => photo.serviceId === serviceId,
    );
    return ServiceGallerySystem.ordered(own).flatMap((photo) => {
      const ref = servicePhotoRefOf(photo);
      return ref === null ? [] : [{ photo, ref }];
    });
  });

  /** The pictures resolved so far, in the gallery's order — one still on its way is not in it yet. */
  readonly photoUrls = computed<readonly string[]>(() =>
    this.pictures().flatMap(({ ref }) => {
      const url = this.catalog.mediaUrl(ref);
      return url === undefined ? [] : [url];
    }),
  );

  constructor() {
    effect(() => {
      const refs = this.pictures().map(({ ref }) => ref);
      // Tracks the gallery only; the cache's own bookkeeping is not a dependency.
      untracked(() => this.catalog.requestMedia(refs));
    });
  }

  /** Follow the sheet's subject: its gallery is read from now on. */
  show(serviceId: ServiceId): void {
    this.serviceId.set(serviceId);
  }

  private read(
    serviceId: ServiceId | null,
  ): Observable<readonly ServicePhoto[]> {
    if (serviceId === null || this.reads === null) return of(NO_PHOTOS);
    return this.reads.observePublishedServicePhotos(serviceId).pipe(
      map((answer) => (answer.ok ? answer.value : NO_PHOTOS)),
      catchError(() => of(NO_PHOTOS)),
    );
  }
}
