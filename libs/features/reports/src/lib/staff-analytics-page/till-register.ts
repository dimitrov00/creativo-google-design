import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  type TillRegisterCount,
  TillRegisterSystem,
} from '@creativo/domains/analytics/systems';
import {
  Currency,
  type LocalDate,
  type PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatDayLong,
} from '@creativo/ui/foundations/formatting';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  UiCheckList,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import { netAmount } from './till-net-amount';

type Draft = TillRegisterCount & {
  readonly cash: string;
  readonly card: string;
};

/** A single screen-local draft per shop day. Both accounts disappear when
 * the administrator leaves this mode, changes scope or reloads the report. */
@Component({
  selector: 'lib-till-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './till-register.html',
  imports: [
    UiNotice,
    TranslocoDirective,
    UiButton,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiStack,
    UiCheckList,
    UiTextDirective,
    UiTextField,
  ],
})
export class TillRegister {
  readonly report = input.required<TillMonthCall.Report>();
  readonly lang = input.required<string>();
  readonly today = input.required<LocalDate>();
  readonly compared = output<TillMonthCall.Comparison | null>();
  protected readonly menu = signal(false);
  protected readonly confirmed = signal(false);
  private readonly drafts = signal<ReadonlyMap<LocalDate, Draft>>(new Map());
  protected readonly selected = linkedSignal(
    () => this.report().days[0]?.localDate ?? this.report().monthStart,
  );
  protected readonly draft = computed(() => this.drafts().get(this.selected()));
  protected readonly state = computed(() =>
    TillRegisterSystem.reconcile(
      this.report(),
      this.drafts(),
      this.confirmed(),
    ),
  );
  protected readonly active = computed(() =>
    this.state().days.find((day) => day.localDate === this.selected()),
  );
  protected readonly options = computed(() =>
    this.state().days.map((day) => ({
      id: day.localDate,
      label: this.date(day.localDate),
      testId: 'register-pick-' + day.localDate,
    })),
  );
  protected readonly next = computed(
    () =>
      this.state().days.find(
        (day) => day.incomplete && day.localDate !== this.selected(),
      )?.localDate,
  );
  private readonly cashField = viewChild('cashField', {
    read: ElementRef<HTMLInputElement>,
  });

  protected money(value: PriceCents): string {
    return formatCents(value, Currency.EUR, this.lang());
  }
  protected date(value: LocalDate): string {
    return formatDayLong(value, this.today(), this.lang());
  }
  protected pick(id: string): void {
    const day = this.options().find((item) => item.id === id);
    if (day) this.selected.set(day.id);
  }
  protected edit(localDate: LocalDate): void {
    this.selected.set(localDate);
    this.cashField()?.nativeElement.focus();
  }
  protected change(cash: string, card: string): void {
    const counts = new Map(this.drafts());
    if (!cash && !card) counts.delete(this.selected());
    else
      counts.set(this.selected(), {
        cash,
        card,
        cashCents: netAmount(cash),
        cardCents: netAmount(card),
      });
    this.drafts.set(counts);
    this.confirm(false);
  }
  protected confirm(value: boolean): void {
    this.confirmed.set(value);
    this.compared.emit(this.state().comparison);
  }
}
