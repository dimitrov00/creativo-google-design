import { StaffVisitFaces, type StaffVisitFace } from './staff-visit-faces';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  RetailCall,
  TillAction,
  type TillCall,
} from '@creativo/domains/booking/components';
import { RetailSystem } from '@creativo/domains/booking/systems';
import { Callables } from '@creativo/domains/contracts/ports';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import {
  ClientOperationId,
  Currency,
  PriceCents,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import { CatalogWording } from '@creativo/features/catalog-browser';
import {
  UiTextDirective,
  UiForegroundStyleDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatInstant,
} from '@creativo/ui/foundations/formatting';
import {
  UiStack,
  UiListRow,
  UiListGroup,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAlert } from '@creativo/ui/presentation';
import {
  UiTextField,
  UiChoiceLeading,
  UiChoiceMenu,
  type UiChoiceOption,
  parseAmountFigure,
} from '@creativo/ui/selection-and-input';

import { registerRecovery } from './register-recovery';

const { action, reason } = RetailCall;
type Mode = RetailCall.Change['retailAction'];
type Adjustment = Extract<
  RetailCall.Change,
  { retailAction: typeof action.Adjust }
>['stockReason'];
type Register = {
  readonly shop: ShopLocation;
  readonly scope: RetailCall.Scope;
};
type Bill = TillCall.Price & {
  readonly label: string;
  readonly people: readonly StaffVisitFace[];
};
type Review = {
  readonly command: RetailCall.Change;
  readonly amount: string;
  readonly detail: string;
};

/** Only the operation and register reach the stock journal. Client labels
 * are derived from currently visible, completed visits and stay in the UI. */
@Component({
  selector: 'lib-retail-stock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './retail-stock.html',
  styleUrl: './retail-stock.css',
  imports: [
    StaffVisitFaces,
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiStack,
    UiChoiceLeading,
    UiChoiceMenu,
    UiListRow,
    UiListGroup,
    UiButton,
    UiAlert,
    UiTextField,
  ],
})
export class RetailStock {
  readonly operator = input.required<UserId>();
  readonly sales = input.required<boolean>();
  readonly inventory = input.required<boolean>();
  readonly refunds = input.required<boolean>();
  private readonly doc = inject(DOCUMENT);
  readonly registers = input.required<readonly Register[]>();
  readonly visits = input.required<readonly Bill[]>();
  readonly changed = output<RetailCall.Scope>();
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ManageRetail,
  );
  private readonly destroy = inject(DestroyRef);
  private readonly ids = inject(ID_PORTS);
  private readonly i18n = inject(TranslocoService);
  private readonly wording = inject(CatalogWording);
  protected readonly action = action;
  protected readonly reason = reason;
  protected readonly tender = TillAction;
  protected readonly board = signal<RetailCall.Answer | null>(null);
  protected readonly retry = signal<RetailCall.Change | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly mode = signal<Mode>(action.Receive);
  private readonly modes = computed(() =>
    Object.values(action).filter(
      (id): id is Mode => id !== action.Inspect && this.permitted(id),
    ),
  );
  protected permitted(id: Mode): boolean {
    const capability = RetailSystem.capability(id);
    if (capability === StaffCapability.Inventory) return this.inventory();
    return this.sales() && (capability === null || this.refunds());
  }
  protected filterModes(
    options: readonly UiChoiceOption[],
  ): readonly UiChoiceOption[] {
    return options.filter((option) =>
      this.modes().some((mode) => mode === option.id),
    );
  }
  protected readonly adjustment = signal<Adjustment>(reason.Correction);
  protected readonly code = signal('');
  protected readonly units = signal('');
  protected readonly price = signal('');
  protected readonly low = signal('');
  protected readonly exporting = signal(false);
  protected readonly restock = computed(() =>
    RetailSystem.replenishment(this.board()?.products ?? []),
  );
  protected readonly suggested = RetailSystem.suggested;
  protected readonly saleId = signal('');
  protected readonly visitId = signal('');
  protected readonly openRegister = signal(false);
  protected readonly openMode = signal(false);
  protected readonly openVisit = signal(false);
  protected readonly openDestination = signal(false);
  protected readonly destinationId = signal('');
  protected readonly destinations = computed(() =>
    this.choices()
      .filter((row) => row.id !== this.selected()?.id)
      .map((row) => ({ ...row, testId: 'retail-destination-' + row.shop.id })),
  );
  protected shopLabel(id: string): string {
    return this.choices().find((row) => row.shop.id === id)?.label ?? id;
  }
  protected readonly openReason = signal(false);
  private readonly registerId = signal('');
  private readonly review = signal<Review | null>(null);
  protected readonly choices = computed(() =>
    this.registers()
      .filter(
        ({ scope, shop }) =>
          scope.currency === Currency.EUR &&
          shop.locationStatus === LocationStatus.Active,
      )
      .map(({ scope, shop }) => ({
        id: shop.id + '/' + scope.currency,
        scope,
        shop,
        label: this.wording.text(shop.name) + ' · ' + scope.currency,
        testId: 'retail-register-' + shop.id + '-' + scope.currency,
      })),
  );
  protected readonly selected = computed(
    () =>
      this.choices().find((row) => row.id === this.registerId()) ??
      this.choices()[0],
  );
  private readonly location = computed(() => this.selected()?.id);
  protected readonly visitChoices = computed(() => {
    const scope = this.selected()?.scope;
    return scope
      ? this.visits()
          .filter((v) => RetailSystem.sameScope(v, scope))
          .map((v) => ({
            ...v,
            id: v.appointmentId,
            testId: 'retail-visit-' + v.appointmentId,
          }))
      : [];
  });
  protected readonly visit = computed(() =>
    this.visitChoices().find((v) => v.id === this.visitId()),
  );
  protected readonly question = computed(() => {
    const review = this.review();
    if (review && !this.permitted(review.command.retailAction)) return null;
    if (review?.command.retailAction === action.Transfer) {
      const current = this.destinations().find(
        (row) => row.id === this.destinationId(),
      );
      return current?.label === review.detail &&
        current.shop.id === review.command.destinationId
        ? review
        : null;
    }
    if (review?.command.retailAction !== action.Sell) return review;
    const visit = this.visit();
    return visit &&
      visit.id === review.command.appointmentId &&
      visit.visitRevision === review.command.visitRevision &&
      visit.visitWriteOperationId === review.command.visitWriteOperationId &&
      visit.label === review.detail
      ? review
      : null;
  });
  protected readonly sale = computed(() =>
    this.board()?.movements.find(
      (m) =>
        m.retailAction === action.Sell &&
        m.operationId === this.saleId().trim(),
    ),
  );
  private generation = 0;
  constructor() {
    effect(() => {
      const id = this.location();
      const operator = this.operator();
      // Changing between the desk and stock-only access must clear the old journal.
      this.sales();
      untracked(() => {
        this.generation++;
        this.busy.set(false);
        const selection = this.selected();
        this.retry.set(
          selection
            ? registerRecovery(this.doc, operator, selection.scope).transfer()
            : null,
        );
        this.board.set(null);
        this.switchMode(this.modes()[0] ?? '');
        if (id) this.refresh();
      });
    });
    effect(() => {
      const modes = this.modes();
      untracked(() => {
        this.openMode.set(false);
        if (!modes.includes(this.mode())) {
          this.dismiss();
          this.openDestination.set(false);
          this.openReason.set(false);
          this.openVisit.set(false);
          this.switchMode(modes[0] ?? '');
        }
      });
    });
  }
  protected pick(id: string): void {
    if (!this.busy() && !this.retry()) this.registerId.set(id);
  }
  protected switchMode(value: string): void {
    const mode = this.modes().find((id) => id === value);
    if (!mode) return;
    this.mode.set(mode);
    this.adjustment.set(reason.Correction);
    this.visitId.set('');
    this.destinationId.set('');
    this.saleId.set('');
    this.code.set('');
    this.units.set('');
    this.price.set('');
    this.low.set('');
    this.notice.set('');
    this.review.set(null);
  }
  protected choose(product: RetailCall.Product): void {
    this.code.set(product.code);
    switch (this.mode()) {
      case action.Levels:
        this.units.set(String(product.targetUnits));
        this.low.set(String(product.reorderAt));
        break;
      case action.Order:
        this.units.set(String(this.suggested(product) || ''));
        break;
      case action.Deliver:
      case action.CancelOrder:
        this.units.set(String(product.onOrder || ''));
        break;
    }
  }
  protected async exportList(): Promise<void> {
    const rows = this.restock();
    const board = this.board();
    if (!this.inventory() || !board || this.exporting() || !rows.length) return;
    this.exporting.set(true);
    try {
      // Only validated SKU codes and integers, no customer or staff data.
      const lines = rows.map((p) =>
        [
          p.code,
          p.onHand,
          p.reorderAt,
          p.targetUnits,
          p.onOrder,
          p.suggested,
        ].join(';'),
      );
      const text = [
        'code;onHand;reorderAt;target;outstanding;suggested',
        ...lines,
        '',
      ].join('\r\n');
      await shareOrDownloadFile(
        'creativo-stock-' + board.stockRevision + '.csv',
        new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }),
      );
    } finally {
      this.exporting.set(false);
    }
  }
  protected setReason(value: string): void {
    if (
      value === reason.Damage ||
      value === reason.Loss ||
      value === reason.Correction
    )
      this.adjustment.set(value);
  }
  protected useSale(id: string): void {
    if (!this.permitted(action.Return)) return;
    this.switchMode(action.Return);
    this.saleId.set(id);
  }
  protected money(cents: PriceCents | null): string {
    const register = this.selected();
    return register && cents !== null
      ? formatCents(cents, register.scope.currency, this.i18n.getActiveLang())
      : '';
  }
  protected when(row: RetailCall.Movement): string {
    const shop = this.selected()?.shop;
    return shop
      ? formatInstant(
          row.recordedAtUtcMs,
          shop.timeZone,
          this.i18n.getActiveLang(),
          {
            dateStyle: 'medium',
            timeStyle: 'short',
          },
        )
      : '';
  }
  protected readonly amount = RetailSystem.amount;
  protected refresh(lookup = false): void {
    const scope = this.selected()?.scope;
    const id = ClientOperationId.parse(this.ids.nextId());
    const sale = ClientOperationId.parse(this.saleId().trim());
    if (!scope || !id.ok || (lookup && !sale.ok)) {
      this.notice.set('invalid');
      return;
    }
    if (!lookup) this.switchMode(this.mode());
    this.send({
      ...scope,
      operationId: id.value,
      retailAction: action.Inspect,
      saleId: lookup && sale.ok ? sale.value : null,
    });
  }
  private build(): Review | null {
    const board = this.board();
    const operation = ClientOperationId.parse(this.ids.nextId());
    const mode = this.mode();
    const sale = this.sale();
    const code =
      mode === action.Return ? sale?.code : this.code().trim().toUpperCase();
    const raw = this.units().trim().replace(/^−/, '-');
    if (
      !board ||
      !operation.ok ||
      !RetailCall.code(code) ||
      !/^[+-]?\d+$/.test(raw)
    )
      return null;
    const product = board.products.find((row) => row.code === code);
    const units = Number(raw);
    const base = {
      locationId: board.locationId,
      currency: board.currency,
      code,
      units,
      operationId: operation.value,
      expectedRevision: board.stockRevision,
    };
    let command: RetailCall.Change;
    let amount = '';
    let detail = '';
    switch (mode) {
      case action.Receive: {
        if (product?.orderId) return null;
        const cents = parseAmountFigure(this.price());
        if (cents === null) return null;
        const price = PriceCents.of(cents);
        if (!price.ok) return null;
        command = { ...base, retailAction: mode, unitCents: price.value };
        amount = this.money(price.value);
        break;
      }
      case action.Sell: {
        const visit = this.visit();
        if (!visit || !product || units > product.onHand) return null;
        const { appointmentId, visitRevision, visitWriteOperationId } = visit;
        command = {
          ...base,
          retailAction: mode,
          retailTender: TillAction.Cash,
          appointmentId,
          visitRevision,
          visitWriteOperationId,
        };
        amount = this.money(RetailSystem.total(units, product.unitCents));
        detail = visit.label;
        if (!amount) return null;
        break;
      }
      case action.Return: {
        if (!sale || !sale.retailTender) return null;
        command = { ...base, retailAction: mode, saleId: sale.operationId };
        amount = this.money(RetailSystem.total(units, sale.unitCents));
        detail = this.i18n.translate('staff.day.till.' + sale.retailTender);
        if (!amount) return null;
        break;
      }
      case action.Adjust:
        if (!product) return null;
        command = {
          ...base,
          retailAction: mode,
          stockReason: this.adjustment(),
        };
        detail = this.i18n.translate('staff.retail.' + this.adjustment());
        break;
      case action.Levels:
        if (!product || !/^\d+$/.test(this.low().trim())) return null;
        command = {
          ...base,
          retailAction: mode,
          reorderAt: Number(this.low()),
        };
        detail = String(command.reorderAt);
        break;
      case action.Transfer: {
        const to = this.destinations().find(
          (row) => row.id === this.destinationId(),
        );
        if (!product || !to || units > product.onHand) return null;
        command = { ...base, retailAction: mode, destinationId: to.shop.id };
        detail = to.label;
        break;
      }
      case action.Order:
        if (!product || product.orderId) return null;
        command = { ...base, retailAction: mode };
        break;
      case action.Deliver:
      case action.CancelOrder:
        if (
          !product?.orderId ||
          units > product.onOrder ||
          (mode === action.CancelOrder && units !== product.onOrder)
        )
          return null;
        command = { ...base, retailAction: mode, orderId: product.orderId };
        detail = product.orderId;
        break;
      case action.Count:
        if (!product) return null;
        command = { ...base, retailAction: mode };
        break;
    }
    return RetailCall.accepts(command) ? { command, amount, detail } : null;
  }
  protected ask(): void {
    if (this.busy() || this.retry() || !this.permitted(this.mode())) return;
    const review = this.build();
    const restocking = [
      action.Levels,
      action.Order,
      action.Deliver,
      action.CancelOrder,
      action.Receive,
    ].some((m) => m === this.mode());
    this.notice.set(
      review
        ? ''
        : this.mode() === action.Transfer
          ? 'invalidTransfer'
          : restocking
            ? 'invalidOrder'
            : 'invalid',
    );
    this.review.set(review);
  }
  protected dismiss(): void {
    this.review.set(null);
  }
  protected confirm(answer: string): void {
    const request = this.question()?.command;
    this.dismiss();
    if (!request || this.busy() || this.retry()) return;
    if (request.retailAction === action.Sell) {
      if (answer === TillAction.Cash || answer === TillAction.Card)
        this.send({ ...request, retailTender: answer });
    } else if (answer === 'apply') this.send(request);
  }
  protected async send(request: RetailCall): Promise<void> {
    if (request.retailAction === action.Inspect) {
      if (
        request.saleId ? !this.permitted(action.Return) : !this.modes().length
      )
        return;
    } else if (!this.permitted(request.retailAction)) return;
    const register = this.selected();
    if (
      this.busy() ||
      !register ||
      !RetailSystem.sameScope(request, register.scope)
    )
      return;
    const generation = this.generation;
    this.busy.set(true);
    this.notice.set('');
    const reading = request.retailAction === action.Inspect;
    const recovery = registerRecovery(
      this.doc,
      this.operator(),
      register.scope,
    );
    if (request.retailAction === action.Transfer) recovery.remember(request);
    try {
      const result = await this.call(request);
      if (generation !== this.generation) return;
      if (!result.ok || !RetailSystem.sameScope(request, result.value)) {
        if (
          !reading &&
          (result.ok ||
            result.error.errorCode === PipelineErrorCode.Unknown ||
            result.error.errorCode === PipelineErrorCode.Unavailable)
        )
          this.retry.set(request);
        else if (!reading) {
          if (request.retailAction === action.Transfer)
            recovery.resolve(request);
          this.retry.set(null);
        }
        this.notice.set(reading && request.saleId ? 'notFound' : 'failed');
        return;
      }
      this.board.set(result.value);
      const prior = this.retry();
      if (request.retailAction === action.Transfer) recovery.resolve(request);
      if (
        !reading ||
        (prior &&
          result.value.movements.some(
            (row) => row.operationId === prior.operationId,
          ))
      ) {
        if (prior?.retailAction === action.Transfer) recovery.resolve(prior);
        this.retry.set(null);
      }
      if (!reading) {
        this.switchMode(this.mode());
        this.notice.set('saved');
      }
    } catch {
      if (generation === this.generation) {
        if (!reading) this.retry.set(request);
        this.notice.set('failed');
      }
    } finally {
      if (
        !this.destroy.destroyed &&
        (request.retailAction === action.Sell ||
          request.retailAction === action.Return)
      )
        this.changed.emit(register.scope);
      if (generation === this.generation) this.busy.set(false);
    }
  }
}
