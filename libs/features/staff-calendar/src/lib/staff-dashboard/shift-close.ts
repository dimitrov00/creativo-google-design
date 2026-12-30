import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  ShiftReason,
  TillAction,
  TillCall,
  TillShift,
} from '@creativo/domains/booking/components';
import {
  RegisterFileSystem,
  TillShiftSystem,
} from '@creativo/domains/booking/systems';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  Currency,
  PriceCents,
  type TimeZone,
  type UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatInstant,
} from '@creativo/ui/foundations/formatting';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiAlert } from '@creativo/ui/presentation';
import {
  UiTextField,
  parseAmountFigure,
} from '@creativo/ui/selection-and-input';

import { RegisterStatement } from './register-statement';
import { registerRecovery } from './register-recovery';

function parseNet(raw: string): PriceCents | null {
  const text = raw.trim();
  const negative = /^[-−]/.test(text);
  const amount = parseAmountFigure(negative ? text.slice(1) : text);
  if (amount === null) return null;
  const parsed = PriceCents.signed(negative ? -amount : amount);
  return parsed.ok ? parsed.value : null;
}

/** One live register per location and currency across all service dates. */
@Component({
  selector: 'lib-shift-close',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shift-close.html',
  imports: [
    UiButton,
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiStack,
    UiListGroup,
    UiListRow,
    UiTextField,
    UiAlert,
    RegisterStatement,
  ],
})
export class ShiftClose {
  readonly scope = input.required<TillShift.Scope>();
  readonly operator = input.required<UserId>();
  private readonly doc = inject(DOCUMENT);
  private readonly recovery = computed(() =>
    registerRecovery(this.doc, this.operator(), this.scope()),
  );
  readonly zone = input.required<TimeZone>();
  readonly shopName = input.required<string>();
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ReviewTill,
  );
  private readonly ids = inject(ID_PORTS);
  private readonly i18n = inject(TranslocoService);
  protected readonly reason = ShiftReason;
  protected readonly euro = Currency.EUR;
  protected readonly expected = TillShiftSystem.expectedCash;
  protected readonly hasEntries = RegisterFileSystem.hasEntries;
  protected readonly registerFull = RegisterFileSystem.full;
  protected readonly amount = signal('');
  protected readonly question = signal<TillCall.Move | null>(null);
  protected readonly cashOptions = computed(() =>
    TillShiftSystem.cashOptions(this.snapshot()?.shift ?? null),
  );
  protected readonly invalidMove = signal(false);
  protected readonly retry = linkedSignal(() => this.recovery().cash());
  protected readonly pending = signal(false);
  protected readonly failed = signal(false);
  protected readonly snapshot = signal<TillCall.Answer | null>(null);
  protected readonly cash = signal('');
  protected readonly card = signal('');
  protected readonly confirming = signal(false);
  protected readonly comparison = computed(() => {
    const shift = this.snapshot()?.shift;
    const countedCashCents = parseNet(this.cash());
    const countedCardCents = parseNet(this.card());
    if (
      !shift?.changes ||
      countedCashCents === null ||
      countedCardCents === null
    )
      return null;
    const counted = { countedCardCents, countedCashCents };
    const delta = TillShiftSystem.compare(shift, counted);
    return (
      delta && {
        ...counted,
        ...delta,
        balanced: TillShiftSystem.balanced(delta),
      }
    );
  });
  protected money(cents: PriceCents): string {
    return formatCents(cents, this.scope().currency, this.i18n.getActiveLang());
  }
  protected when(at: UtcEpochMs): string {
    return formatInstant(at, this.zone(), this.i18n.getActiveLang(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }

  protected ask(cashReason: TillShift.MovementReason): void {
    const amount = parseAmountFigure(this.amount());
    const operationId = ClientOperationId.parse(this.ids.nextId());
    const shift = this.snapshot()?.shift;
    if (!this.snapshot() || this.pending() || !operationId.ok || this.retry())
      return;
    if (
      !PriceCents.is(amount) ||
      !amount ||
      !TillShiftSystem.canMove(shift ?? null, cashReason, amount)
    ) {
      this.invalidMove.set(true);
      return;
    }
    this.invalidMove.set(false);
    this.question.set({
      ...this.scope(),
      tillAction: TillAction.Move,
      cashReason,
      amountCents: amount,
      operationId: operationId.value,
      revision: shift?.revision ?? 0,
    });
  }

  protected confirm(action: string): void {
    const cmd = this.question();
    this.question.set(null);
    if (cmd && action === 'record') void this.send(cmd);
  }

  protected async check(decision?: string): Promise<void> {
    this.confirming.set(false);
    if (this.pending()) return;
    const scope = this.scope();
    const shift = this.snapshot()?.shift;
    const delta = this.comparison();
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      this.failed.set(true);
      return;
    }
    const base = { ...scope, operationId: operationId.value };
    let command: TillCall.Inspect | TillCall.Close;
    if (decision === undefined)
      command = { ...base, tillAction: TillAction.Inspect };
    else {
      if (!delta || !shift || !TillShift.reason(decision)) return;
      command = {
        ...base,
        tillAction: TillAction.Close,
        revision: shift.revision,
        countedCashCents: delta.countedCashCents,
        countedCardCents: delta.countedCardCents,
        shiftReason: decision,
      };
    }
    await this.send(command);
  }

  protected async send(
    command: TillCall.Inspect | TillCall.Close | TillCall.Move,
  ): Promise<void> {
    if (this.pending()) return;
    const scope = this.scope();
    this.pending.set(true);
    this.failed.set(false);
    this.invalidMove.set(false);
    const recovery = this.recovery();
    if (command.tillAction === TillAction.Move) recovery.remember(command);
    try {
      const result = await this.call(command);
      const answer = result.ok ? result.value : null;
      if (
        !answer ||
        answer.shift === undefined ||
        answer.closed === undefined ||
        (answer.shift && !TillShiftSystem.matches(scope, answer.shift)) ||
        (answer.closed && !TillShiftSystem.matches(scope, answer.closed)) ||
        (command.tillAction === TillAction.Close &&
          answer.closed?.operationId !== command.operationId) ||
        (command.tillAction === TillAction.Move &&
          !answer.shift?.cashMovements.some(
            (entry) =>
              entry.operationId === command.operationId &&
              entry.amountCents === command.amountCents &&
              entry.cashReason === command.cashReason,
          ))
      ) {
        if (command.tillAction === TillAction.Move) {
          const uncertain =
            result.ok ||
            result.error.errorCode === PipelineErrorCode.Unavailable ||
            result.error.errorCode === PipelineErrorCode.Unknown;
          if (!uncertain) recovery.resolve(command);
          this.retry.set(uncertain ? command : null);
        }
        this.snapshot.set(null);
        this.failed.set(true);
        return;
      }
      const prior = this.retry();
      if (command.tillAction === TillAction.Move) {
        recovery.resolve(command);
        this.retry.set(null);
      } else if (
        prior &&
        (answer.shift?.cashMovements.some(
          (row) => row.operationId === prior.operationId,
        ) ||
          answer.closed?.cashMovements.some(
            (row) => row.operationId === prior.operationId,
          ))
      ) {
        recovery.resolve(prior);
        this.retry.set(null);
      }
      this.cash.set('');
      this.card.set('');
      this.amount.set('');
      this.snapshot.set(answer);
    } catch {
      this.snapshot.set(null);
      this.failed.set(true);
      if (command.tillAction === TillAction.Move) this.retry.set(command);
    } finally {
      this.pending.set(false);
    }
  }
}
