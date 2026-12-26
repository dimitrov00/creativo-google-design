import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { Service, ServicePhoto } from '@creativo/domains/catalog/entities';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { ServicePhotoId } from '@creativo/domains/foundation/primitives';
import { ProgramsSystem } from '@creativo/domains/marketing/systems';
import { ServicePhotoSystem } from '@creativo/domains/catalog/systems';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { wordServerRefusal } from '@creativo/features/wording';
import { UiBadge, UiProgressView } from '@creativo/ui/status';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiMediaCard } from '@creativo/ui/content';
import {
  UiControlSizeDirective,
  UiIcon,
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';

import {
  UiGrid,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import { UiNotice } from '@creativo/ui/presentation';
import { AdminServicesStore } from '../admin-services.store';
import { RowPlace, placeIndex } from '../catalogue-form';
import { galleryTilesVm } from './service-gallery.presenter';

/**
 * THE SERVICE'S GALLERY («Галерия») — a section of the service sheet, for
 * a stored service (`docs/designs/catalogue-editor.md` «Gallery»): the
 * photos clients see under the service when they book, as a grid in their
 * order, and «Добави снимки» under it while the gallery has room
 * (`ServicePhotoSystem.roomLeft`).
 *
 * Each photo is its own menu (≙ a photo's context menu in Photos): its
 * place — first, one earlier, one later, last — for whoever may arrange
 * the gallery (`mayOrder`), and «Премахни от галерията» for whoever may
 * take it out (`mayRemove`). A move shows at once and is saved whole
 * (`ORDER_PHOTOS`); a refused one puts the order back. A photo taken from
 * a visit whose client has not agreed is marked «Чака съгласие»: staff see
 * it here, clients do not until the client says yes. Every write is the
 * `editServiceGallery` callable's; the section decides nothing.
 */
@Component({
  selector: 'lib-service-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiBadge,
    UiButton,
    UiControlSizeDirective,
    UiForegroundStyleDirective,
    UiGrid,
    UiIcon,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiNotice,
    UiProgressView,
    UiRadiusDirective,
    UiSectionFooter,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  templateUrl: './service-gallery.html',
  styleUrl: '../catalogue-sheet.css',
})
export class ServiceGallery {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  protected readonly RowPlace = RowPlace;
  protected readonly most = ServicePhotoSystem.MAX_PER_SERVICE;

  /** The stored service whose gallery this is. */
  readonly service = input.required<Service>();
  /** The service sheet is saving: the gallery waits for it. */
  readonly disabled = input(false);

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly serviceId = computed(() => this.service().id);

  /** An add or a removal on its way. */
  protected readonly pending = signal(false);
  protected readonly busy = computed(() => this.disabled() || this.pending());
  /** Why the last act was refused, worded; `null` while none was. */
  protected readonly refusal = signal<string | null>(null);
  /** Pictures picked past the gallery's room, worded; `null` while none were. */
  protected readonly note = signal<string | null>(null);
  protected readonly announcement = signal('');
  /** The photo whose menu is open; `null` while none is. */
  protected readonly menuFor = signal<ServicePhotoId | null>(null);
  /** A move shown before the store answers: the photos in their new order. */
  private readonly pendingOrder = signal<readonly ServicePhoto[] | null>(null);

  protected readonly listed = this.store.galleryListed;
  protected readonly failed = this.store.galleryFailed;
  /** Whether the signed-in account may arrange the gallery. */
  protected readonly orders = this.store.galleryOrders;
  /** The gallery holds all it may: the picker steps aside. */
  protected readonly full = computed(() => this.store.galleryRoom() === 0);

  private readonly photos = computed(
    () => this.pendingOrder() ?? this.store.gallery(),
  );
  protected readonly tiles = computed(() =>
    galleryTilesVm({
      photos: this.photos(),
      urlOf: (photo) => this.store.photoUrlOf(photo),
      removable: (photo) => this.store.removesPhoto(photo),
      words: {
        waiting: this.translate('admin.services.gallery.waiting'),
        photo: (place, count) =>
          this.translate('admin.services.gallery.photo', { place, count }),
        photoWaiting: (place, count) =>
          this.translate('admin.services.gallery.photoWaiting', {
            place,
            count,
          }),
      },
    }),
  );
  /** «Добавям снимка 2 от 3…» while several pictures go up. */
  protected readonly progress = computed((): string | null => {
    const progress = this.store.galleryProgress();
    return progress === null
      ? null
      : this.translate('admin.services.gallery.adding', {
          index: progress.index,
          count: progress.count,
        });
  });

  constructor() {
    effect(() => {
      const serviceId = this.serviceId();
      untracked(() => this.store.showGallery(serviceId));
    });
    inject(DestroyRef).onDestroy(() => this.store.showGallery(null));
  }

  protected toggleMenu(photoId: ServicePhotoId): void {
    this.menuFor.update((open) => (open === photoId ? null : photoId));
  }

  protected retry(): void {
    this.store.retryGallery();
  }

  /** «Добави снимки» — every picked picture the gallery has room for, one at a time. */
  protected async pick(event: Event): Promise<void> {
    const picker = event.target as HTMLInputElement;
    const files = Array.from(picker.files ?? []);
    picker.value = '';
    if (files.length === 0 || this.busy()) return;
    this.pending.set(true);
    this.refusal.set(null);
    this.note.set(null);
    const answer = await this.store.addPhotos(this.serviceId(), files);
    this.pending.set(false);
    if (answer.refusal !== null) {
      this.refusal.set(this.refusalOf(answer.refusal));
    } else if (answer.leftOut > 0) {
      this.note.set(
        this.translate('admin.services.gallery.leftOut', { max: this.most }),
      );
    }
  }

  /** «Премахни от галерията» — saved at once; the live gallery lets it go. */
  protected async remove(photoId: ServicePhotoId): Promise<void> {
    this.menuFor.set(null);
    if (this.busy()) return;
    this.pending.set(true);
    this.refusal.set(null);
    this.note.set(null);
    const answer = await this.store.removePhoto(photoId);
    this.pending.set(false);
    if (!answer.ok) this.refusal.set(this.refusalOf(answer.error));
  }

  /**
   * A photo's menu sends it to a place: the grid shows the move at once,
   * the whole new order is saved, and a refused save puts the stored order
   * back and says so.
   */
  protected async place(
    from: number,
    place: RowPlace,
    count: number,
  ): Promise<void> {
    this.menuFor.set(null);
    if (this.busy()) return;
    const to = placeIndex(from, place, count);
    if (to === from) return;
    this.refusal.set(null);
    this.note.set(null);
    const next = ProgramsSystem.moved(this.photos(), from, to);
    this.announcement.set(
      this.translate('admin.services.gallery.moved', {
        place: to + 1,
        count: next.length,
      }),
    );
    this.pendingOrder.set(next);
    const saved = await this.store.orderPhotos(
      this.serviceId(),
      next.map((photo) => photo.id),
    );
    if (this.pendingOrder() === next) this.pendingOrder.set(null);
    if (!saved.ok) {
      this.refusal.set(this.translate('admin.services.order.failed'));
    }
  }

  private refusalOf(error: PipelineError): string {
    return (
      wordServerRefusal(error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed')
    );
  }

  /**
   * A word in the page's language, read again when the language loads —
   * `lang()` is read so a `computed` that words through here follows it.
   */
  private translate(key: string, params?: Record<string, unknown>): string {
    this.lang();
    return this.transloco.translate(key, params);
  }
}
