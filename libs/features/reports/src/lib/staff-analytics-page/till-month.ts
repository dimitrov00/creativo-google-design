import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  Currency,
  type LocalDate,
  type LocationId,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatDayLong,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import { ChairEarnings } from './chair-earnings';
import { netAmount } from './till-net-amount';
import { TillRegister } from './till-register';

/** Reads only after an explicit request. Counts live on this screen until
 * the disclosure closes, a scope changes or the administrator reloads. */
@Component({
  selector: 'lib-till-month',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './till-month.html',
  imports: [
    UiNotice,
    TranslocoDirective,
    UiButton,
    UiChoiceMenu,
    UiDisclosureGroup,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiStack,
    UiSwitch,
    UiTextDirective,
    UiTextField,
    TillRegister,
    ChairEarnings,
  ],
})
export class TillMonth {
  readonly today = input.required<LocalDate>();
  readonly lang = input.required<string>();
  private readonly catalog = inject(CatalogContentService);
  private readonly wording = inject(CatalogWording);
  private readonly read = inject(GATEWAY_PORTS).callableClient(
    Callables.ReadTillMonth,
  );
  private readonly destroy = inject(DestroyRef);
  protected readonly locations = computed(() =>
    this.catalog.locations().map((shop) => ({
      id: shop.id,
      label: this.wording.text(shop.name),
      testId: 'till-shop-' + shop.id,
    })),
  );
  protected readonly months = computed(() =>
    TillMonthCall.months(this.today()).map((day) => ({
      id: day,
      label: formatWallClock(day, null, this.lang(), {
        month: 'long',
        year: 'numeric',
      }),
      testId: 'till-period-' + day,
    })),
  );
  // A different shop can join or leave the catalogue while counts are
  // being entered. Keep the chosen shop while it is still visible.
  protected readonly shop = linkedSignal<
    ReturnType<typeof this.locations>,
    LocationId | null
  >({
    source: this.locations,
    computation: (list, previous) =>
      list.find((option) => option.id === previous?.value)?.id ??
      list.at(0)?.id ??
      null,
  });
  protected readonly month = linkedSignal(
    () => this.months().at(0)?.id ?? null,
  );
  protected readonly monthMenu = signal(false);
  protected readonly shopMenu = signal(false);
  protected readonly pending = signal(false);
  protected readonly failed = signal(false);
  protected readonly cash = signal('');
  protected readonly card = signal('');
  protected readonly daily = signal(false);
  protected readonly earningsOpen = signal(false);
  protected readonly dailyCheck = signal<TillMonthCall.Comparison | null>(null);
  private readonly answer = signal<TillMonthCall.Report | null>(null);
  protected readonly report = computed(() => {
    const value = this.answer();
    return value?.locationId === this.shop() &&
      value.monthStart === this.month()
      ? value
      : null;
  });
  protected readonly total = computed(() => {
    const value = this.report();
    return value ? TillMonthCall.total(value.days) : null;
  });
  protected readonly check = computed(() => {
    if (this.daily()) return this.dailyCheck();
    const total = this.total();
    const cash = netAmount(this.cash());
    const card = netAmount(this.card());
    return total && cash !== null && card !== null
      ? TillMonthCall.compare(total, cash, card)
      : null;
  });
  protected readonly needsReview = TillMonthCall.needsReview;

  protected money(value: PriceCents): string {
    return formatCents(value, Currency.EUR, this.lang());
  }
  protected date(value: LocalDate): string {
    return formatDayLong(value, this.today(), this.lang());
  }
  protected pickShop(id: string): void {
    this.reset();
    this.shop.set(
      this.locations().find((entry) => entry.id === id)?.id ?? null,
    );
  }
  protected pickMonth(id: string): void {
    this.reset();
    this.month.set(this.months().find((entry) => entry.id === id)?.id ?? null);
  }
  private reset(): void {
    this.failed.set(false);
    this.earningsOpen.set(false);
    this.answer.set(null);
    this.byDay(false);
  }
  protected byDay(value: boolean): void {
    this.daily.set(value);
    this.dailyCheck.set(null);
    this.cash.set('');
    this.card.set('');
  }
  protected async load(): Promise<void> {
    const monthStart = this.month();
    const locationId = this.shop();
    if (!locationId || !monthStart || this.pending()) return;
    this.reset();
    this.pending.set(true);
    try {
      const result = await this.read({ monthStart, locationId });
      if (this.destroy.destroyed) return;
      if (
        result.ok &&
        result.value.locationId === locationId &&
        result.value.monthStart === monthStart
      )
        this.answer.set(result.value);
      else this.failed.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.pending.set(false);
    }
  }
}
