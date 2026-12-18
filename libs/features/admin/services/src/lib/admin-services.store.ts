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
import { combineLatest, map, startWith, switchMap } from 'rxjs';
import { CatalogEdit, type CatalogCall, type MediaRef } from '@core/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@core/entities';
import { PipelineError, PipelineErrorCode } from '@core/errors';
import { changeServiceCover } from '@core/pipelines';
import {
  ClientOperationId,
  type LocalDate,
  Result,
  type ServiceId,
} from '@core/primitives';
import { CatalogSystem, ZonedTimeSystem } from '@core/systems';
import { AccountStateService } from '@creativo/features/client/account-state';
import {
  mediaUrlCache,
  serviceCoverRefOf,
} from '@creativo/features/shared/catalog';
import {
  CATALOG_EDIT_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  ID_PORTS,
  MEDIA_RESOLVE_PORTS,
  STAGED_UPLOAD_PORTS,
  ShopZoneService,
} from '@creativo/infrastructure/port-tokens';
import { downscaleImage } from '@creativo/infrastructure/storage';

/** The three live lists, read together: all, or `null` when any failed. */
type CatalogRead = {
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
  readonly drafts: readonly ServiceDraftRecord[];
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
 */
@Injectable()
export class AdminServicesStore {
  private readonly reads = inject(CATALOG_EDITOR_READ_PORTS);
  private readonly catalog = inject(CATALOG_PORTS);
  private readonly ports = inject(CATALOG_EDIT_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly staging = inject(STAGED_UPLOAD_PORTS);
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

  /** Every cover the list names, archived services' too. */
  private readonly coverRefs = computed((): readonly MediaRef[] =>
    this.services().flatMap((service) => {
      const ref = serviceCoverRefOf(service);
      return ref === null ? [] : [ref];
    }),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.media.dispose());
    effect(() => {
      const refs = this.coverRefs();
      // Tracks the list only; the cache's bookkeeping is no dependency.
      untracked(() => this.media.request(refs));
    });
  }

  /**
   * The address of a service's cover, as the live list holds it — `null`
   * while it has none, or while its address is on its way.
   */
  coverUrlOf(service: Service): string | null {
    return this.media.url(serviceCoverRefOf(service)) ?? null;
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
}
