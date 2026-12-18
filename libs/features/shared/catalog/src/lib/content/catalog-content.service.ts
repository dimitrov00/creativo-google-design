import {
  DestroyRef,
  Injectable,
  type Signal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  Subject,
  distinctUntilChanged,
  map,
  skip,
  startWith,
  switchMap,
} from 'rxjs';
import {
  AUTH_SESSION_PORTS,
  CATALOG_PORTS,
  MEDIA_RESOLVE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { MediaRef, Principal, PrincipalKind } from '@core/components';
import type { MediaRefId, ServiceId } from '@core/primitives';
import type {
  Barber,
  Service,
  ServicePhoto,
  ShopLocation,
} from '@core/entities';
import { CatalogListingSystem } from '@core/systems';
import { CATALOG_ART } from './catalog-art';
import { type BarberVm, type ServiceVm } from './catalog.vm';
import { barberToVm, serviceToVm } from './catalog.presenter';
import { mediaUrlCache } from './media-url-cache';

/**
 * The live catalog, with its media resolved — the one place a surface says
 * "give me the services and barbers, ready to render".
 *
 * Extracted when booking became the third consumer of the same ~50 lines
 * (landing, onboarding, booking): the live `CATALOG_PORTS` streams, a
 * `MediaRef` → URL cache that must not re-fetch on every snapshot re-emit,
 * and the mapping into view models. Three copies of that is three places
 * for the cache to drift.
 *
 * Root-provided: the URL cache is worth sharing across a navigation, and
 * the underlying reads are live snapshots the SDK already de-duplicates.
 */
@Injectable({ providedIn: 'root' })
export class CatalogContentService {
  private readonly catalog = inject(CATALOG_PORTS);
  /** The editorial extras merged onto the catalogue (none in production yet). */
  private readonly art = inject(CATALOG_ART);

  /**
   * Resolved cover and avatar URLs, one resolve per media object — a
   * snapshot re-emit never re-fetches; a transient failure is retried with
   * backoff; a missing or forbidden object is asked about once (a
   * permanent `MediaError`), and a forbidden one again after the viewer
   * changes (see the constructor).
   *
   * THE session's one cache: the landing reads its view models from here
   * too, so a cover resolves once whichever surface asks first.
   */
  private readonly media = mediaUrlCache(inject(MEDIA_RESOLVE_PORTS));

  // The whole active catalogue: every category, every shop.
  private readonly servicesResult = toSignal(this.catalog.observeServices(), {
    initialValue: null,
  });

  private readonly barbersResult = toSignal(this.catalog.observeBarbers(), {
    initialValue: null,
  });

  /** Each value opens the shops' listener afresh ({@link retryLocations}). */
  private readonly locationsRetry = new Subject<void>();

  /**
   * The shops' live read. The first listener opens as the service does (a
   * read that answers at once is there at once); a retry swaps it for a
   * new one and reads as loading until that one answers — a retry that kept
   * showing the failure it is retrying would look dead.
   */
  private readonly locationsResult = toSignal(
    this.locationsRetry.pipe(
      startWith(undefined),
      switchMap(() => this.catalog.observeLocations().pipe(startWith(null))),
    ),
    { initialValue: null },
  );

  /**
   * Active services as STORED — every performer's offering, a staff-only
   * barber's included. The staff surfaces read these (`findAnyService`,
   * `allServiceVms`); a client surface reads {@link services}.
   */
  readonly allServices = computed<readonly Service[]>(() => {
    const result = this.servicesResult();
    return result?.ok ? result.value : [];
  });

  /** The PUBLIC barbers — listed and bookable online (team onboarding D3). */
  readonly barbers = computed<readonly Barber[]>(() => {
    const result = this.barbersResult();
    return result?.ok ? result.value : [];
  });

  /**
   * Active services as the PUBLIC sees them (team onboarding D3,
   * `CatalogListingSystem.listedServices`): offerings of listed barbers
   * only, so a «от» price, an «anyone» span or a performer list never
   * counts a draft or a staff-only barber; a service only unlisted barbers
   * perform is absent. Every client surface — `/book`, the landing,
   * onboarding — reads these. Until the barbers read has answered, the
   * stored services stand: the booking engine and the commit judge who may
   * be booked exactly, so a moment of an unfiltered price is never a
   * booking.
   */
  readonly services = computed<readonly Service[]>(() =>
    this.barbersKnown()
      ? CatalogListingSystem.listedServices(this.allServices(), this.barbers())
      : this.allServices(),
  );

  /**
   * Active shops. The booking flow needs them for their `openingHours` (the
   * outer envelope every slot is clamped to) and their `timeZone` — the
   * scheduling zone is the SHOP's, never the device's.
   */
  readonly locations = computed<readonly ShopLocation[]>(() => {
    const result = this.locationsResult();
    return result?.ok ? result.value : [];
  });

  /** True until the first answer lands — lets consumers tell empty from loading. */
  readonly loading = computed(() => this.servicesResult() === null);

  /**
   * True once the services read has answered SUCCESSFULLY.
   *
   * Not `!loading()`: a failed read also ends the loading, and renders as an
   * empty list. A consumer that decides from what is NOT on the list (a
   * retired service) must wait for this one, or it reads "retired" off a
   * list that never arrived.
   */
  readonly servicesKnown = computed(() => this.servicesResult()?.ok === true);

  /**
   * The same for the barbers, which are a separate read: who is active is
   * known only once that read answers successfully. `loading` covers the
   * services only.
   */
  readonly barbersKnown = computed(() => this.barbersResult()?.ok === true);

  /**
   * The same for the shops, a third read. `locations()` is empty both while
   * the read is pending and after it fails, which is not "no active shop":
   * a consumer that decides from which shops are NOT on the list (a shop
   * that cannot serve somebody) waits for this one.
   */
  readonly locationsKnown = computed(() => this.locationsResult()?.ok === true);

  /**
   * The shops' read answered a failure: not "no shop", and not "still
   * loading" — a surface that lists the shops says so, with
   * {@link retryLocations}. The listener already heals a passing outage on
   * its own backoff; the retry is the person's way not to wait for it.
   */
  readonly locationsFailed = computed(
    () => this.locationsResult()?.ok === false,
  );

  /** Read the shops again — the failure's «Опитай пак». */
  retryLocations(): void {
    this.locationsRetry.next();
  }

  /**
   * True once the services AND the barbers reads have both answered,
   * successfully or not — when a consumer that waits on both may stop
   * waiting, and ask {@link servicesKnown} and {@link barbersKnown} what it
   * may rely on.
   */
  readonly answered = computed(
    () => this.servicesResult() !== null && this.barbersResult() !== null,
  );

  /** The public services' view models — the client surfaces' list. */
  readonly serviceVms = computed<readonly ServiceVm[]>(() =>
    this.services().map((service) => this.toServiceVm(service)),
  );

  /** Every stored service's view model — the staff surfaces' list. */
  readonly allServiceVms = computed<readonly ServiceVm[]>(() =>
    this.allServices().map((service) => this.toServiceVm(service)),
  );

  readonly barberVms = computed<readonly BarberVm[]>(() =>
    this.barbers().map((barber) => this.barberVmOf(barber)),
  );

  /**
   * A barber's view model, its avatar through the session's one URL cache
   * — also for a barber off the public list, whose avatar a caller first
   * hands to {@link alsoResolveAvatars}.
   */
  barberVmOf(barber: Barber): BarberVm {
    return barberToVm(
      barber,
      this.media.url(avatarRefOf(barber)),
      this.art.barbers[barber.id],
    );
  }

  /**
   * A shop's own photos (`ShopLocation.photos`), each resolved through the
   * session's one URL cache, in their stored order — only those resolved
   * so far: a photo still on its way, or one Storage refused, is simply not
   * in the list yet.
   */
  photoUrlsOf(location: ShopLocation): readonly string[] {
    return location.photos.flatMap((photo) => {
      const url = this.media.url(photo);
      return url === undefined ? [] : [url];
    });
  }

  private readonly avatarSources = signal<readonly Signal<readonly Barber[]>[]>(
    [],
  );

  /**
   * More barbers whose avatars this cache resolves — the staff's whole
   * team, a past visit's barber (`TeamCatalogService`). The public
   * catalogue never carries them itself.
   */
  alsoResolveAvatars(source: Signal<readonly Barber[]>): void {
    this.avatarSources.update((sources) => [...sources, source]);
  }

  /**
   * Media the catalogue itself does not name — a service's gallery photos
   * (`ServiceGalleryStore`) — resolved through the session's one cache:
   * each object once, whichever surface asks first. Safe on every emission.
   */
  requestMedia(refs: Iterable<MediaRef>): void {
    this.media.request(refs);
  }

  /** A media object's resolved URL, `undefined` while unknown. Reactive. */
  mediaUrl(ref: MediaRef | null): string | undefined {
    return this.media.url(ref);
  }

  /** Every cover, avatar and shop photo the catalogue names. */
  private readonly mediaRefs = computed<readonly MediaRef[]>(() => [
    ...this.allServices().flatMap((service) => {
      const cover = serviceCoverRefOf(service);
      return cover ? [cover] : [];
    }),
    ...[
      ...this.barbers(),
      ...this.avatarSources().flatMap((source) => source()),
    ].flatMap((barber) => {
      const avatar = avatarRefOf(barber);
      return avatar ? [avatar] : [];
    }),
    ...this.locations().flatMap((location) => location.photos),
  ]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.media.dispose());
    effect(() => {
      const refs = this.mediaRefs();
      // Tracks the catalogue only; the cache's own bookkeeping is not a
      // dependency of this effect.
      untracked(() => this.media.request(refs));
    });
    // A new viewer — a sign-in, a sign-out, a change of roles — may read
    // what Storage's rules refused the last one: the cache forgets its
    // forbidden answers and the catalogue's media are asked for again. The
    // FIRST viewer is not a change: Storage waits for Auth to restore the
    // session before it asks, so the first answers were already its. No
    // session (a test bed without one) means no viewer to change.
    inject(AUTH_SESSION_PORTS, { optional: true })
      ?.observePrincipal()
      .pipe(
        map(viewerOf),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.media.identityChanged();
        this.media.request(this.mediaRefs());
      });
  }

  /**
   * The resolved cover URL for one service, or `undefined` while unknown —
   * by id, for a caller that holds only the id. One that holds the
   * `Service` asks {@link coverUrlOf}, which does not search the list.
   */
  coverUrl(serviceId: ServiceId): string | undefined {
    const service = this.findService(serviceId);
    return service ? this.coverUrlOf(service) : undefined;
  }

  /**
   * The resolved cover URL for a service already in hand, or `undefined`
   * while unknown: a lookup by its cover's path, never a search of the
   * catalogue — a grid that asks per card on every pass stays linear.
   */
  coverUrlOf(service: Service): string | undefined {
    return this.media.url(serviceCoverRefOf(service));
  }

  /**
   * Entity → view model, WITH the shared art direction applied.
   *
   * Passing `undefined` here is what made `/book` render the shared detail
   * sheet with an empty gallery: the sheet was reused, the editorial data it
   * needs was not, and the drift surfaced as a silently missing media section
   * rather than an error. One source, every surface.
   */
  toServiceVm(service: Service): ServiceVm {
    return serviceToVm(
      service,
      this.coverUrlOf(service),
      this.art.services[service.id],
    );
  }

  /** A service as the PUBLIC sees it (see {@link services}). */
  findService(serviceId: ServiceId): Service | undefined {
    return this.services().find((service) => service.id === serviceId);
  }

  /** A service as STORED, every performer included — staff and history. */
  findAnyService(serviceId: ServiceId): Service | undefined {
    return this.allServices().find((service) => service.id === serviceId);
  }
}

/**
 * The cover as the media resolver reads it — the entity stores the seven
 * `coverMedia*` fields flat, all `null` together (N9); the `MediaRef` is
 * built at this one seam through its edge guard (`MediaRef.parse`, R9: a
 * malformed stored ref never reaches Storage). `null` when there is no
 * cover, or one the guard refuses — a placeholder, exactly as an unreadable
 * ref read before. Exported for the catalogue editor, which resolves the
 * covers of archived services too.
 */
export function serviceCoverRefOf(service: Service): MediaRef | null {
  return mediaRefOf(
    service.coverMediaId,
    service.coverMediaPath,
    service.coverMediaWidth,
    service.coverMediaHeight,
    service.coverMediaBlurhash,
    service.coverMediaFocalX,
    service.coverMediaFocalY,
  );
}

/**
 * The size a gallery photo reads as when its visit kept none: the resolve
 * keys on the path alone and the gallery crops every picture to its own
 * frame, so the size names nothing there — but a `MediaRef` needs one.
 */
const UNKNOWN_PIXELS = 1;

/**
 * A gallery photo as the media resolver reads it — {@link serviceCoverRefOf}'s
 * seam, for `photoMedia*`, under the photo's own id. A photo from a visit
 * that kept no size reads as {@link UNKNOWN_PIXELS}; `null` only for a
 * picture the guard refuses (a placeholder, never a broken gallery).
 * Exported for the gallery editor, which shows the same pictures.
 */
export function servicePhotoRefOf(photo: ServicePhoto): MediaRef | null {
  const ref = MediaRef.parse({
    mediaId: photo.id,
    mediaPath: photo.photoMediaPath,
    mediaWidth: photo.photoMediaWidth ?? UNKNOWN_PIXELS,
    mediaHeight: photo.photoMediaHeight ?? UNKNOWN_PIXELS,
    mediaBlurhash: photo.photoMediaBlurhash,
    mediaFocalX: photo.photoMediaFocalX,
    mediaFocalY: photo.photoMediaFocalY,
  });
  return ref.ok ? ref.value : null;
}

/** The avatar as the media resolver reads it — {@link serviceCoverRefOf}'s seam, for `avatarMedia*`. */
function avatarRefOf(barber: Barber): MediaRef | null {
  return mediaRefOf(
    barber.avatarMediaId,
    barber.avatarMediaPath,
    barber.avatarMediaWidth,
    barber.avatarMediaHeight,
    barber.avatarMediaBlurhash,
    barber.avatarMediaFocalX,
    barber.avatarMediaFocalY,
  );
}

function mediaRefOf(
  id: MediaRefId | null,
  path: string | null,
  width: number | null,
  height: number | null,
  blurhash: string | null,
  focalX: number | null,
  focalY: number | null,
): MediaRef | null {
  if (id === null || path === null || width === null || height === null) {
    return null;
  }
  // Half a focal point is none, as the stored ref always read (not a refusal).
  const focused = focalX !== null && focalY !== null;
  const ref = MediaRef.parse({
    mediaId: id,
    mediaPath: path,
    mediaWidth: width,
    mediaHeight: height,
    mediaBlurhash: blurhash,
    mediaFocalX: focused ? focalX : null,
    mediaFocalY: focused ? focalY : null,
  });
  return ref.ok ? ref.value : null;
}

/**
 * Who is asking, as far as Storage's rules can tell: signed out, or an
 * account with its roles. A token refresh with the same claims is the same
 * viewer.
 */
function viewerOf(principal: Principal): string {
  if (principal.principalKind === PrincipalKind.Anonymous) return 'anonymous';
  if (!Principal.isActive(principal)) return `onboarding:${principal.userId}`;
  return `active:${principal.userId}:${[...principal.roles].sort().join(',')}`;
}
