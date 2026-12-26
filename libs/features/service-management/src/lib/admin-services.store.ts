import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, map, of, startWith, switchMap } from 'rxjs';
import {
  CatalogEdit,
  type CatalogCall,
  ServiceGalleryEdit,
  type ServiceGalleryCall,
} from '@creativo/domains/catalog/components';
import type { MediaRef } from '@creativo/domains/contracts/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
  ServicePhoto,
} from '@creativo/domains/catalog/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  addServicePhoto,
  changeServiceCover,
} from '@creativo/domains/catalog/pipelines';
import {
  ClientOperationId,
  type LocalDate,
  Result,
  type ServiceId,
  type ServicePhotoId,
} from '@creativo/domains/foundation/primitives';
import {
  CatalogSystem,
  ServiceGallerySystem,
  ServicePhotoSystem,
} from '@creativo/domains/catalog/systems';
import { StoredMediaSystem } from '@creativo/domains/contracts/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { AccountStateService } from '@creativo/features/session';
import { mediaUrlCache } from '@creativo/features/catalog-browser';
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
import { downscaleImage } from '@creativo/infrastructure/browser';
import { servicePhotoRefOf } from './service-gallery/service-photo-ref';

/** The three live lists, read together: all, or `null` when any failed. */
type CatalogRead = {
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
  readonly drafts: readonly ServiceDraftRecord[];
};

/** Where an add of several pictures stands: the one on its way, of how many. */
export type GalleryProgress = {
  readonly index: number;
  readonly count: number;
};

/**
 * What an add of several pictures came to: how many landed, how many the
 * gallery had no room for, and the refusal that stopped it — the pictures
 * after it were not sent.
 */
export type GalleryAdded = {
  readonly added: number;
  readonly leftOut: number;
  readonly refusal: PipelineError | null;
};

/**
 * Page-scoped store for `/admin/services` (`docs/designs/catalogue-editor.md`):
 * the whole catalogue live — every service, archived ones too, every
 * category and every private draft — and the one write, `editCatalog`, one
 * act at a time. The shop's today, read once as the page opens, is the
 * day a change may be scheduled after («Drafts and scheduled changes»).
 *
 * The catalogue stays server-written (`services` and `serviceCategories`
 * are `write: false` in the rules), so each act is the callable's: it
 * reads the stored catalogue, lets `CatalogEditSystem` judge the act and
 * commits only what changed, with its audit rows. The live lists show the
 * result when it lands; the page reads the answer for a refusal to word.
 *
 * A service's cover (`SET_SERVICE_COVER`) goes up first: sized here, staged
 * under the signed-in account, then named to the callable
 * (`changeServiceCover`). Every cover the list names — an archived
 * service's too — resolves through the store's own URL cache.
 *
 * The open service's GALLERY («Галерия», `servicePhotos`) is read live
 * while its sheet shows it (`showGallery`), waiting photos too, and its
 * pictures resolve through the same cache — a waiting photo's is the
 * visit's own staff-only picture, which a content editor's account may not
 * read: it stays on its placeholder. Its acts are `editServiceGallery`'s:
 * a picture added (`addServicePhoto`, one at a time), one removed, the
 * order sent whole.
 */
@Injectable()
export class AdminServicesStore {
  private readonly reads = inject(CATALOG_EDITOR_READ_PORTS);
  private readonly catalog = inject(CATALOG_PORTS);
  private readonly ports = inject(CATALOG_EDIT_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly staging = inject(STAGED_UPLOAD_PORTS);
  private readonly galleryReads = inject(SERVICE_GALLERY_STAFF_READ_PORTS);
  private readonly galleryPorts = inject(SERVICE_GALLERY_EDIT_PORTS);
  private readonly account = inject(AccountStateService);
  /** The default shop's zone: its today is the editor's. */
  private readonly zone = inject(ShopZoneService).defaultZone();
  /** The instant the page opened: "today" is read once from it. */
  private readonly openedAtUtcMs = inject(CLOCK_PORTS).nowUtcMs();
  /** The covers' addresses, one resolve per object. */
  private readonly media = mediaUrlCache(inject(MEDIA_RESOLVE_PORTS));

  private readonly attempt = signal(0);

  private readonly read = toSignal(
    toObservable(this.attempt).pipe(
      switchMap(() =>
        combineLatest([
          this.reads.observeEveryService(),
          this.catalog.observeCategories(),
          this.reads.observeServiceDrafts(),
        ]).pipe(
          map(([services, categories, drafts]): CatalogRead | null =>
            services.ok && categories.ok && drafts.ok
              ? {
                  services: services.value,
                  categories: categories.value,
                  drafts: drafts.value,
                }
              : null,
          ),
          startWith(undefined),
        ),
      ),
    ),
    { initialValue: undefined },
  );

  /** The lists answered: neither still loading nor failed. */
  readonly listed = computed(() => {
    const read = this.read();
    return read !== undefined && read !== null;
  });
  /** A list did not load: the page says so, with «Опитай пак». */
  readonly failed = computed(() => this.read() === null);

  /** Every service, archived ones too, by `sortOrder`. */
  readonly services = computed(
    (): readonly Service[] => this.read()?.services ?? [],
  );
  /** Every category, by `sortOrder`. */
  readonly categories = computed(
    (): readonly ServiceCategory[] => this.read()?.categories ?? [],
  );
  /** Every private draft — at most one a service. */
  readonly drafts = computed(
    (): readonly ServiceDraftRecord[] => this.read()?.drafts ?? [],
  );
  /** The shop's today, as the page opened; `null` until its zone is read. */
  readonly today = computed((): LocalDate | null => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this.openedAtUtcMs, zone).localDate;
  });
  /** The services still offered, and the archived ones set apart. */
  private readonly split = computed(() =>
    CatalogSystem.splitArchived(this.services()),
  );
  /** THE CATEGORY GROUPING — every category, the services it offers under it. */
  readonly groups = computed(() =>
    CatalogSystem.byCategory(this.categories(), this.split().offered),
  );
  /** The archived services, in the catalogue's order: the page's foot. */
  readonly archived = computed(() =>
    CatalogSystem.byCategory(this.categories(), this.split().archived).flatMap(
      (group) => group.services,
    ),
  );

  /** The service whose gallery an open sheet shows; `null` while none does. */
  private readonly galleryServiceId = signal<ServiceId | null>(null);
  private readonly galleryAttempt = signal(0);

  /** The open service's photos, as shown; `null` when the read failed. */
  private readonly galleryRead = toSignal(
    combineLatest([
      toObservable(this.galleryServiceId),
      toObservable(this.galleryAttempt),
    ]).pipe(
      switchMap(([serviceId]) =>
        serviceId === null
          ? of(undefined)
          : this.galleryReads.observeServiceGallery(serviceId).pipe(
              map((read): readonly ServicePhoto[] | null =>
                read.ok ? ServiceGallerySystem.ordered(read.value) : null,
              ),
              startWith(undefined),
            ),
      ),
    ),
    { initialValue: undefined },
  );

  /** The gallery answered: neither still loading nor failed. */
  readonly galleryListed = computed(() => {
    const read = this.galleryRead();
    return read !== undefined && read !== null;
  });
  /** The gallery did not load: the sheet says so, with «Опитай пак». */
  readonly galleryFailed = computed(() => this.galleryRead() === null);
  /** The open service's photos, waiting ones too, by place. */
  readonly gallery = computed(
    (): readonly ServicePhoto[] => this.galleryRead() ?? [],
  );
  /** How many more pictures the gallery takes (`ServicePhotoSystem.roomLeft`). */
  readonly galleryRoom = computed(() =>
    ServicePhotoSystem.roomLeft(this.gallery()),
  );
  /** Whether the signed-in account may arrange the gallery (`mayOrder`). */
  readonly galleryOrders = computed(() => {
    const staff = this.account.account();
    const serviceId = this.galleryServiceId();
    return (
      staff !== null &&
      serviceId !== null &&
      ServicePhotoSystem.mayOrder(staff, serviceId).ok
    );
  });
  /** An add of several pictures on its way; `null` while none is. */
  readonly galleryProgress = signal<GalleryProgress | null>(null);

  /** Every cover the list names, archived services' too, and the open gallery's pictures. */
  private readonly mediaRefs = computed((): readonly MediaRef[] => {
    const refs: MediaRef[] = [];
    for (const service of this.services()) {
      const ref = StoredMediaSystem.coverRefOf(service);
      if (ref !== null) refs.push(ref);
    }
    for (const photo of this.gallery()) {
      const ref = servicePhotoRefOf(photo);
      if (ref !== null) refs.push(ref);
    }
    return refs;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.media.dispose());
    effect(() => {
      const refs = this.mediaRefs();
      // Tracks the lists only; the cache's bookkeeping is no dependency.
      untracked(() => this.media.request(refs));
    });
  }

  /**
   * The address of a service's cover, as the live list holds it — `null`
   * while it has none, or while its address is on its way.
   */
  coverUrlOf(service: Service): string | null {
    return this.media.url(StoredMediaSystem.coverRefOf(service)) ?? null;
  }

  /**
   * «Добави снимка» / «Избери снимка» — the picture sized for the wire
   * here, then `changeServiceCover`: checked, staged under the signed-in
   * account and handed to `editCatalog`, which copies it into the
   * service's media and names it. A picture the browser cannot measure is
   * refused there: the service holds its size. The live list draws it.
   */
  async changeCover(
    serviceId: ServiceId,
    file: Blob,
  ): Promise<Result<CatalogCall.Saved, PipelineError>> {
    const userId = this.account.userId();
    if (userId === null) {
      return Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated));
    }
    const sized = await downscaleImage(file);
    return changeServiceCover({
      ...this.ports,
      ...this.staging,
      ...this.ids,
    })({
      userId,
      serviceId,
      image: sized.image,
      mediaWidth: sized.width,
      mediaHeight: sized.height,
    });
  }

  /** «Премахни снимката» — the service goes back to the booking page's placeholder. */
  removeCover(
    serviceId: ServiceId,
  ): Promise<Result<CatalogCall.Saved, PipelineError>> {
    return this.edit({
      catalogEdit: CatalogEdit.RemoveServiceCover,
      serviceId,
    });
  }

  /** The service's private draft, or `null` while it has none. */
  draftOf(serviceId: ServiceId): ServiceDraftRecord | null {
    return this.drafts().find((draft) => draft.id === serviceId) ?? null;
  }

  /** Reads the catalogue again after a failed read. */
  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /** The gallery an open sheet shows — `null` when it closes. */
  showGallery(serviceId: ServiceId | null): void {
    this.galleryServiceId.set(serviceId);
  }

  /** Reads the gallery again after a failed read. */
  retryGallery(): void {
    this.galleryAttempt.update((attempt) => attempt + 1);
  }

  /**
   * A gallery photo's address — `null` while it is on its way, or when
   * the account may not read its picture (a waiting photo's is the
   * visit's own).
   */
  photoUrlOf(photo: ServicePhoto): string | null {
    return this.media.url(servicePhotoRefOf(photo)) ?? null;
  }

  /** Whether the signed-in account may take `photo` out (`mayRemove`). */
  removesPhoto(photo: ServicePhoto): boolean {
    const staff = this.account.account();
    return staff !== null && ServicePhotoSystem.mayRemove(staff, photo).ok;
  }

  /**
   * «Добави снимки» — the picked pictures, as many as the gallery has room
   * for (`ServicePhotoSystem.roomLeft`), each sized for the wire here and
   * handed to `addServicePhoto`: checked, staged under the signed-in
   * account and named to `editServiceGallery`, which copies it into the
   * gallery. One at a time, in the order picked — each lands after the
   * last — and a refusal stops the rest. The live gallery draws each.
   */
  async addPhotos(
    serviceId: ServiceId,
    files: readonly Blob[],
  ): Promise<GalleryAdded> {
    const userId = this.account.userId();
    if (userId === null) {
      return {
        added: 0,
        leftOut: 0,
        refusal: PipelineError.bare(PipelineErrorCode.Unauthenticated),
      };
    }
    const taken = files.slice(0, ServicePhotoSystem.roomLeft(this.gallery()));
    const add = addServicePhoto({
      ...this.galleryPorts,
      ...this.staging,
      ...this.ids,
    });
    let added = 0;
    let refusal: PipelineError | null = null;
    for (const file of taken) {
      this.galleryProgress.set({ index: added + 1, count: taken.length });
      const sized = await downscaleImage(file);
      const answer = await add({
        userId,
        serviceId,
        image: sized.image,
        mediaWidth: sized.width,
        mediaHeight: sized.height,
      });
      if (!answer.ok) {
        refusal = answer.error;
        break;
      }
      added += 1;
    }
    this.galleryProgress.set(null);
    return { added, leftOut: files.length - taken.length, refusal };
  }

  /** «Премахни от галерията» — the photo out, its public copy with it. */
  removePhoto(
    servicePhotoId: ServicePhotoId,
  ): Promise<Result<ServiceGalleryCall.Saved, PipelineError>> {
    return this.editGallery({
      serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
      servicePhotoId,
    });
  }

  /** The gallery's photos in a new order, every one named. */
  orderPhotos(
    serviceId: ServiceId,
    servicePhotoIds: readonly ServicePhotoId[],
  ): Promise<Result<ServiceGalleryCall.Saved, PipelineError>> {
    return this.editGallery({
      serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
      serviceId,
      servicePhotoIds,
    });
  }

  /**
   * One act on the catalogue, sent with an operation id of its own — a
   * retried call is the same act, and the server writes it once.
   */
  async edit(
    request: CatalogCall.Request,
  ): Promise<Result<CatalogCall.Saved, PipelineError>> {
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    }
    return this.ports.editCatalog({
      ...request,
      operationId: operationId.value,
    });
  }

  /** One act on the gallery, with an operation id of its own (as {@link edit}). */
  private async editGallery(
    request: ServiceGalleryCall.Request,
  ): Promise<Result<ServiceGalleryCall.Saved, PipelineError>> {
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    }
    return this.galleryPorts.editServiceGallery({
      ...request,
      operationId: operationId.value,
    });
  }
}
