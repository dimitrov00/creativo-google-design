import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CatalogEdit, type ServiceVariant } from '@core/components';
import type { Service } from '@core/entities';
import type { ServiceVariantId } from '@core/primitives';
import { CatalogEditSystem, ProgramsSystem } from '@core/systems';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  loadedLanguage,
  localeFor,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import { UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiListGroup,
  UiListRow,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiNotice,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/patterns';
import {
  UiReorderHandle,
  UiReorderList,
  type UiReorderMove,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { AdminServicesStore } from '../admin-services.store';
import { RowPlace, placeIndex } from '../catalogue-form';
import { VariantSheet } from '../variant-sheet/variant-sheet';
import { variantRowsVm } from './service-variants.presenter';

/** The variant sheet open: the variant changed, or `null` for a new one. */
type OpenVariant = { readonly variantId: ServiceVariantId | null };

/**
 * THE SERVICE'S VARIANTS — a section of the service sheet, for a stored
 * service (`docs/designs/catalogue-editor.md` «Variants»): each variant a
 * row with its own terms, opening the variant sheet stacked on this one;
 * «Добави вариант» under them while the service may take one more.
 *
 * Order is arranged in the list, the page's grammar said again: the
 * heading's «Подреди» gives every row a place menu and a handle, each move
 * is saved at once (`ORDER_VARIANTS`), and «Готово» leaves. Every write is
 * the `editCatalog` callable's; the section decides nothing.
 */
@Component({
  selector: 'lib-service-variants',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiButton,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiNotice,
    UiReorderHandle,
    UiReorderList,
    UiSectionFooter,
    UiSectionHeader,
    UiStack,
    UiVisuallyHiddenDirective,
    VariantSheet,
  ],
  templateUrl: './service-variants.html',
  styleUrl: '../catalogue-sheet.css',
})
export class ServiceVariants {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  protected readonly RowPlace = RowPlace;
  protected readonly most = CatalogEditSystem.VARIANTS_MAX;

  /** The stored service as it stands now — a saved variant shows at once. */
  readonly service = input.required<Service>();
  /** The service sheet is saving: the rows wait for it. */
  readonly disabled = input(false);

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly locale = computed(() => localeFor(this.lang()));

  protected readonly arranging = signal(false);
  protected readonly orderFailed = signal(false);
  protected readonly announcement = signal('');
  /** The row whose place menu is open; `null` while none is. */
  protected readonly placeMenu = signal<ServiceVariantId | null>(null);
  protected readonly sheet = signal<OpenVariant | null>(null);
  /** A move shown before the store answers: the variants in their new order. */
  private readonly pendingOrder = signal<readonly ServiceVariant[] | null>(
    null,
  );

  private readonly variants = computed(
    () => this.pendingOrder() ?? this.service().variants,
  );
  protected readonly rows = computed(() =>
    variantRowsVm({
      variants: this.variants(),
      locale: this.locale(),
      lang: intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
    }),
  );
  protected readonly canAdd = computed(() =>
    CatalogEditSystem.canAddVariant(this.service()),
  );

  protected toggleArranging(): void {
    this.arranging.update((arranging) => !arranging);
    this.placeMenu.set(null);
    this.orderFailed.set(false);
    this.announcement.set('');
  }

  /** A variant's sheet; never a second over one still on its way out. */
  protected open(variantId: ServiceVariantId): void {
    if (this.sheet() === null) this.sheet.set({ variantId });
  }

  protected add(): void {
    if (this.sheet() === null) this.sheet.set({ variantId: null });
  }

  /** A row's place menu: a place by name, turned into the move it means. */
  protected placeRow(from: number, place: RowPlace, count: number): void {
    void this.move({ from, to: placeIndex(from, place, count) });
  }

  /**
   * One move, however it was made: the list shows it at once, the new
   * order is saved, and a refused save puts the stored order back and says
   * so.
   */
  protected async move(move: UiReorderMove): Promise<void> {
    this.placeMenu.set(null);
    this.orderFailed.set(false);
    const next = ProgramsSystem.moved(this.variants(), move.from, move.to);
    const name = next[move.to]?.name[this.locale()];
    if (name !== undefined) {
      this.announcement.set(
        this.transloco.translate('admin.services.order.moved', {
          name,
          place: move.to + 1,
          count: next.length,
        }),
      );
    }
    this.pendingOrder.set(next);
    const saved = await this.store.edit({
      catalogEdit: CatalogEdit.OrderVariants,
      serviceId: this.service().id,
      variantIds: next.map((variant) => variant.variantId),
    });
    if (this.pendingOrder() === next) this.pendingOrder.set(null);
    if (!saved.ok) this.orderFailed.set(true);
  }
}
