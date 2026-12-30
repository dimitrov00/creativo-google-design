import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { fromEvent } from 'rxjs';
import { DepositCall } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { Callables } from '@creativo/domains/contracts/ports';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import {
  ClientOperationId,
  Currency,
  PriceCents,
  type AppointmentId,
} from '@creativo/domains/foundation/primitives';
import { Principal, Role } from '@creativo/domains/identity/components';
import { AccountStateService } from '@creativo/features/session';
import {
  DEPOSIT_REHEARSAL,
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { formatCents } from '@creativo/ui/foundations/formatting';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAlert } from '@creativo/ui/presentation';
import {
  UiTextField,
  formatAmountFigure,
  parseAmountFigure,
} from '@creativo/ui/selection-and-input';
import { openTestCheckout } from '../deposit-return';

const { action, state } = DepositCall;

/** Two perspectives on the same saved visit. Only the server quotes money,
 * authorizes an operation or reports a payment. A return from Checkout,
 * browser Back and a lost reply each need a fresh server observation. */
@Component({
  selector: 'lib-visit-deposit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visit-deposit.html',
  styleUrl: './visit-deposit.css',
  imports: [
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiStack,
    UiButton,
    UiAlert,
    UiTextField,
  ],
})
export class VisitDeposit {
  readonly appointmentId = input.required<AppointmentId>();
  readonly visitRevision = input.required<number | null>();
  readonly bookingStatus = input.required<BookingStatus | null>();
  readonly admin = input(false);
  private readonly enabled = inject(DEPOSIT_REHEARSAL, { optional: true });
  private readonly doc = inject(DOCUMENT);
  private readonly account = inject(AccountStateService);
  private readonly readAs = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  private readonly ids = inject(ID_PORTS);
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ManageDeposit,
  );
  private readonly i18n = inject(TranslocoService);
  private readonly destroy = inject(DestroyRef);
  protected readonly action = action;
  protected readonly state = state;
  protected readonly cancelled = computed(
    () => this.bookingStatus() === BookingStatus.Cancelled,
  );
  protected readonly context = computed(
    () => {
      const principal = this.account.principal();
      if (
        !this.enabled ||
        this.readAs() !== null ||
        !Principal.isActive(principal)
      )
        return null;
      const user = this.account.account();
      if (
        user?.id !== principal.userId ||
        principal.roles.includes(Role.Sysadmin) ||
        user.roles.includes(Role.Sysadmin)
      )
        return null;
      if (
        this.admin() &&
        (!principal.roles.includes(Role.Admin) ||
          !user.roles.includes(Role.Admin))
      )
        return null;
      return {
        appointmentId: this.appointmentId(),
        userId: principal.userId,
        session: principal.sessionRevision,
        admin: this.admin(),
        status: this.bookingStatus(),
        version: this.visitRevision(),
      };
    },
    {
      equal: (a, b) =>
        a?.userId === b?.userId &&
        a?.appointmentId === b?.appointmentId &&
        a?.version === b?.version &&
        a?.session === b?.session &&
        a?.admin === b?.admin &&
        a?.status === b?.status,
    },
  );
  protected readonly view = linkedSignal<DepositCall.Answer | null>(() => {
    this.context();
    return null;
  });
  protected readonly pending = signal(false);
  protected readonly problem = signal<'failed' | 'redirect' | null>(null);
  protected readonly retry = signal<DepositCall | null>(null);
  protected readonly question = signal<DepositCall | null>(null);
  protected readonly refund = linkedSignal(() =>
    formatAmountFigure(
      this.view()?.refundableCents ?? 0,
      this.i18n.getActiveLang() === 'en' ? '.' : ',',
    ),
  );
  protected readonly refundAmount = computed(() => {
    const row = this.view();
    if (row?.fullRefundOnly && row.canRefund) return row.refundableCents;
    const raw = parseAmountFigure(this.refund());
    const amount = raw === null ? null : PriceCents.of(raw);
    return row && amount?.ok && DepositCall.validRefund(row, amount.value)
      ? amount.value
      : null;
  });

  constructor() {
    effect(() => {
      const session = this.context();
      untracked(() => {
        this.question.set(null);
        this.retry.set(null);
        this.problem.set(null);
        this.pending.set(false);
        if (session) this.refresh();
      });
    });
    const window = this.doc.defaultView;
    if (window)
      fromEvent<PageTransitionEvent>(window, 'pageshow')
        .pipe(takeUntilDestroyed())
        .subscribe((event) => {
          if (event.persisted) this.refresh();
        });
  }

  protected money(cents: PriceCents): string {
    return formatCents(cents, Currency.EUR, this.i18n.getActiveLang());
  }

  protected refresh(): void {
    this.request(action.Read);
  }

  protected resume(): void {
    const row = this.view();
    if (
      this.pending() ||
      !this.context() ||
      this.admin() ||
      this.cancelled() ||
      !row?.checkoutUrl ||
      row.simulated ||
      row.depositState !== state.Open
    )
      return;
    if (!openTestCheckout(this.doc, this.appointmentId(), row.checkoutUrl))
      this.problem.set('redirect');
  }

  protected request(depositAction: DepositCall.Action): void {
    const context = this.context();
    if (!context || this.pending() || this.question()) return;
    const row = this.view();
    const refundCents =
      depositAction === action.Refund ? this.refundAmount() : null;
    if (depositAction !== action.Read) {
      if (!row || this.problem()) return;
      if (context.admin) {
        if (depositAction === action.Refund) {
          if (refundCents === null) return;
        } else if (depositAction === action.Resolve) {
          if (!row.simulated || row.depositState !== state.Disputed) return;
        } else if (
          depositAction !== action.Dispute ||
          !row.simulated ||
          (row.depositState !== state.Paid &&
            row.depositState !== state.PartiallyRefunded)
        )
          return;
      } else if (depositAction === action.Start) {
        if (!row.canStart || this.cancelled()) return;
      } else if (depositAction === action.Abandon) {
        if (!row.canAbandon) return;
      } else if (
        this.cancelled() ||
        !row.simulated ||
        !row.canAbandon ||
        row.depositState !== state.Open ||
        (depositAction !== action.Pay && depositAction !== action.Expire)
      )
        return;
    }
    const op = ClientOperationId.parse(this.ids.nextId());
    if (!op.ok) {
      this.problem.set('failed');
      return;
    }
    const command: DepositCall = {
      depositAction,
      appointmentId: context.appointmentId,
      operationId: op.value,
      revision: depositAction === action.Read ? 0 : (row?.revision ?? 0),
      refundCents,
    };
    if (
      depositAction === action.Start ||
      depositAction === action.Refund ||
      depositAction === action.Dispute ||
      depositAction === action.Resolve
    )
      this.question.set(command);
    else void this.send(command);
  }

  protected confirm(answer: string): void {
    const cmd = this.question();
    this.question.set(null);
    if (cmd && answer === 'confirm') void this.send(cmd);
  }

  protected async send(command: DepositCall): Promise<void> {
    const context = this.context();
    if (
      !context ||
      this.pending() ||
      command.appointmentId !== context.appointmentId
    )
      return;
    this.pending.set(true);
    this.problem.set(null);
    this.retry.set(null);
    const stale = () => this.destroy.destroyed || context !== this.context();
    const lost = () => {
      this.problem.set('failed');
      if (command.depositAction !== action.Read) this.retry.set(command);
    };
    try {
      const result = await this.call(command);
      if (stale()) return;
      if (!result.ok) {
        if (
          result.error.errorCode === PipelineErrorCode.Unknown ||
          result.error.errorCode === PipelineErrorCode.Unavailable
        )
          lost();
        else this.problem.set('failed');
        return;
      }
      const row = result.value;
      this.view.set(row);
      if (
        !context.admin &&
        !this.cancelled() &&
        command.depositAction === action.Start &&
        row.depositState === state.Open &&
        !row.simulated
      ) {
        if (
          !row.checkoutUrl ||
          !openTestCheckout(this.doc, context.appointmentId, row.checkoutUrl)
        )
          this.problem.set('redirect');
      } else if (
        !context.admin &&
        command.depositAction === action.Pay &&
        row.simulated &&
        row.depositState === state.Paid
      ) {
        openTestCheckout(this.doc, context.appointmentId, null);
      }
    } catch {
      if (!stale()) lost();
    } finally {
      if (!stale()) this.pending.set(false);
    }
  }
}
