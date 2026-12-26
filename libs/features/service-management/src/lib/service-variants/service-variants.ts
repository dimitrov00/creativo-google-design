import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type ServiceVariant,
} from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ServiceVariantId } from '@creativo/domains/foundation/primitives';
import { CatalogEditSystem } from '@creativo/domains/catalog/systems';
import { ProgramsSystem } from '@creativo/domains/marketing/systems';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  localeFor,
} from '@creativo/infrastructure/i18n';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiIcon, UiVisuallyHiddenDirective } from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiNotice } from '@creativo/ui/presentation';
import {
  UiReorderHandle,
  UiReorderList,
  type UiReorderMove,
} from '@creativo/ui/inputs';
import { AdminServicesStore } from '../admin-services.store';
import { RowPlace, placeIndex } from '../catalogue-form';
import { variantRowsVm } from './service-variants.presenter';

/** A variant's page asked for: the variant, or `null` for a new one, and
 *  the row that asked — where the way back lands. */
export type VariantOpened = {
  readonly variantId: ServiceVariantId | null;
  readonly originTestId: string;
};

/**
 * THE SERVICE'S VARIANTS — a section of the service sheet, for a stored
 * service (`docs/designs/catalogue-editor.md` «Variants»): each variant a
 * row with its own terms, asking the service sheet to push the variant's
 * page in its place (`opened`); «＋ Добави вариант» under them while the
 * service may take one more.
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
    UiIcon,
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
  /** A variant's page asked for: the sheet pushes it in its place. */
  readonly opened = output<VariantOpened>();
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

  /** A variant's page, pushed inside the service sheet. */
  protected open(variantId: ServiceVariantId): void {
    this.opened.emit({
      variantId,
      originTestId: `services-variant-${variantId}`,
    });
  }

  protected add(): void {
    this.opened.emit({ variantId: null, originTestId: 'services-variant-add' });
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
