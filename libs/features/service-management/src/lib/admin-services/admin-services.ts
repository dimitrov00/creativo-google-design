import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type CatalogCall,
} from '@creativo/domains/catalog/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type {
  ServiceCategoryId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { CategoryGroup } from '@creativo/domains/catalog/systems';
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
  UiPageActionBar,
} from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiEmptyState } from '@creativo/ui/patterns';
import {
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiReorderHandle,
  UiReorderList,
  type UiReorderMove,
} from '@creativo/ui/inputs';

import { AdminServicesStore } from '../admin-services.store';
import {
  archivedServicesVm,
  servicesPageVm,
} from '../admin-services.presenter';
import { scheduleWordsOf } from '../service-schedule.presenter';
import { CategorySheet } from '../category-sheet/category-sheet';
import { RowPlace, placeIndex } from '../catalogue-form';
import { ServiceSheet } from '../service-sheet/service-sheet';

/** Which sheet is open — the page's field `catalogueSheet`. */
const CatalogueSheet = {
  Service: 'SERVICE',
  Category: 'CATEGORY',
} as const;

type OpenSheet =
  | {
      readonly catalogueSheet: typeof CatalogueSheet.Service;
      readonly service: Service | null;
      readonly categoryId: ServiceCategoryId | null;
      /** The service's draft as the sheet opened: the form starts from it. */
      readonly draft: ServiceDraftRecord | null;
    }
  | {
      readonly catalogueSheet: typeof CatalogueSheet.Category;
      readonly category: ServiceCategory | null;
    };

/** The list whose order a move changed: the categories, or one category's services. */
const CATEGORIES = 'CATEGORIES';

/** A move shown before the store answers: the list it changed, in its new order. */
type PendingOrder = {
  readonly list: string;
  readonly ids: readonly string[];
};

/** `ids` first, in their order; the rest after, as they were. */
function inOrder<T extends { readonly id: string }>(
  items: readonly T[],
  ids: readonly string[],
): readonly T[] {
  const byId = new Map(items.map((item) => [item.id, item] as const));
  const ordered: T[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) ordered.push(item);
  }
  for (const item of items) if (!ids.includes(item.id)) ordered.push(item);
  return ordered;
}

/**
 * `/admin/services` — the shop's service catalogue, where an owner or a
 * content manager keeps it (`docs/designs/catalogue-editor.md`): every
 * category under its name, its services under it — archived ones too, so
 * they can come back — each with its price and time.
 *
 * A row opens the service sheet; a category's «Промени» opens its sheet;
 * ＋ in the dock adds either. ORDER is not a field of either sheet: it is
 * arranged in the list, as the booking page shows it (≙ `List` in edit
 * mode with `.onMove`, the programs page's grammar). «Подреди» gives every
 * row a handle — dragged, stepped with the arrow keys, or placed from its
 * menu — first the categories, then each category's services; each move is
 * saved at once, and «Готово» leaves.
 *
 * Every write is the `editCatalog` callable's; the page decides nothing.
 */
@Component({
  selector: 'lib-admin-services',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiDisclosureGroup,
    CategorySheet,
    ServiceSheet,
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiNotice,
    UiPaddingDirective,
    UiPageActionBar,
    UiReorderHandle,
    UiReorderList,
    UiSectionHeader,
    UiSheetHeader,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  providers: [AdminServicesStore],
  templateUrl: './admin-services.html',
  styleUrl: './admin-services.css',
})
export class AdminServices {
  protected readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  protected readonly RowPlace = RowPlace;
  protected readonly CatalogueSheet = CatalogueSheet;
  protected readonly CATEGORIES = CATEGORIES;

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly locale = computed(() => localeFor(this.lang()));

  protected readonly arranging = signal(false);
  protected readonly orderFailed = signal(false);
  protected readonly orderAnnouncement = signal('');
  /** The row whose place menu is open — `list:id`; `null` while none is. */
  protected readonly placeMenu = signal<string | null>(null);
  protected readonly addMenu = signal(false);
  protected readonly sheet = signal<OpenSheet | null>(null);
  private readonly pendingOrder = signal<PendingOrder | null>(null);

  /** The grouping, with a move not yet answered already shown. */
  private readonly groups = computed(
    (): readonly CategoryGroup<ServiceCategory, Service>[] => {
      const groups = this.store.groups();
      const pending = this.pendingOrder();
      if (pending === null) return groups;
      if (pending.list === CATEGORIES) {
        const order = inOrder(
          groups.map((group) => ({ id: group.category.id, group })),
          pending.ids,
        );
        return order.map((entry) => entry.group);
      }
      return groups.map((group) =>
        group.category.id === pending.list
          ? { ...group, services: inOrder(group.services, pending.ids) }
          : group,
      );
    },
  );

  /** How every row is worded: the language, the figures, what is to come. */
  private readonly rowWording = computed(() => ({
    locale: this.locale(),
    lang: intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
    // Read once the language is loaded (`lang` waits for it), so the
    // word is never the key.
    fromLabel: this.transloco.translate('landing.services.from'),
    addOnLabel: this.transloco.translate('admin.services.addOn.row'),
    words: scheduleWordsOf((key, params) =>
      this.transloco.translate(key, params),
    ),
    today: this.store.today(),
    drafts: this.store.drafts(),
  }));

  protected readonly sections = computed(() =>
    servicesPageVm({ ...this.rowWording(), groups: this.groups() }),
  );
  /** The archived services, folded at the page's foot. */
  protected readonly archivedRows = computed(() =>
    archivedServicesVm(this.store.archived(), this.rowWording()),
  );
  /** The archive's fold: shut until the owner opens it. */
  protected readonly archiveOpen = signal(false);

  /** Nothing stored yet: the page says where the first one comes from. */
  protected readonly empty = computed(
    () => this.store.listed() && this.sections().length === 0,
  );
  /** Arranging needs two of something. */
  protected readonly canArrange = computed(() =>
    this.groups().some(
      (group, index) => index > 0 || group.services.length > 1,
    ),
  );

  constructor() {
    const title = inject(Title);
    this.transloco
      .selectTranslate('admin.services.documentTitle')
      .pipe(takeUntilDestroyed())
      .subscribe((words: string) => title.setTitle(words));
  }

  protected startArranging(): void {
    this.arranging.set(true);
    this.orderFailed.set(false);
  }

  protected stopArranging(): void {
    this.arranging.set(false);
    this.placeMenu.set(null);
    this.orderAnnouncement.set('');
  }

  protected openService(serviceId: ServiceId): void {
    const service = this.store
      .services()
      .find((entry) => entry.id === serviceId);
    if (service === undefined) return;
    this.sheet.set({
      catalogueSheet: CatalogueSheet.Service,
      service,
      categoryId: service.categoryId,
      draft: this.store.draftOf(service.id),
    });
  }

  protected openCategory(serviceCategoryId: ServiceCategoryId): void {
    const category = this.store
      .categories()
      .find((entry) => entry.id === serviceCategoryId);
    if (category === undefined) return;
    this.sheet.set({ catalogueSheet: CatalogueSheet.Category, category });
  }

  /** A new service: in the category whose «＋ Нова услуга» was pressed,
   *  else (the page's «＋» menu) in the first one. */
  protected addService(categoryId: ServiceCategoryId | null = null): void {
    this.addMenu.set(false);
    this.sheet.set({
      catalogueSheet: CatalogueSheet.Service,
      service: null,
      categoryId: categoryId ?? this.groups()[0]?.category.id ?? null,
      draft: null,
    });
  }

  protected addCategory(): void {
    this.addMenu.set(false);
    this.sheet.set({ catalogueSheet: CatalogueSheet.Category, category: null });
  }

  protected sheetClosed(): void {
    this.sheet.set(null);
  }

  /** A row's place menu: a place by name, turned into the move it means. */
  protected placeRow(
    list: string,
    from: number,
    place: RowPlace,
    count: number,
  ): void {
    void this.moveRow(list, { from, to: placeIndex(from, place, count) });
  }

  /**
   * One move, however it was made: the list shows it at once, the list's
   * new order is saved, and a refused save puts the stored order back and
   * says so.
   */
  protected async moveRow(list: string, move: UiReorderMove): Promise<void> {
    this.placeMenu.set(null);
    this.orderFailed.set(false);
    const groups = this.groups();
    if (list === CATEGORIES) {
      const next = ProgramsSystem.moved(
        groups.map((group) => group.category),
        move.from,
        move.to,
      );
      this.announce(next[move.to]?.name[this.locale()], move.to, next.length);
      await this.saveOrder(list, next, {
        catalogEdit: CatalogEdit.OrderCategories,
        serviceCategoryIds: next.map((category) => category.id),
      });
      return;
    }
    const services =
      groups.find((group) => group.category.id === list)?.services ?? [];
    const next = ProgramsSystem.moved(services, move.from, move.to);
    this.announce(next[move.to]?.name[this.locale()], move.to, next.length);
    await this.saveOrder(list, next, {
      catalogEdit: CatalogEdit.OrderServices,
      serviceIds: next.map((service) => service.id),
    });
  }

  private async saveOrder(
    list: string,
    next: readonly { readonly id: string }[],
    request: CatalogCall.Request,
  ): Promise<void> {
    const pending: PendingOrder = { list, ids: next.map((entry) => entry.id) };
    this.pendingOrder.set(pending);
    const saved = await this.store.edit(request);
    if (this.pendingOrder() === pending) this.pendingOrder.set(null);
    if (!saved.ok) this.orderFailed.set(true);
  }

  private announce(name: string | undefined, to: number, count: number): void {
    if (name === undefined) return;
    this.orderAnnouncement.set(
      this.transloco.translate('admin.services.order.moved', {
        name,
        place: to + 1,
        count,
      }),
    );
  }
}
