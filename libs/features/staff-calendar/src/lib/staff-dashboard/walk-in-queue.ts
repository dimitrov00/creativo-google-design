import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { fromEvent, interval, merge } from 'rxjs';
import { WalkInCall } from '@creativo/domains/booking/components';
import { Callables } from '@creativo/domains/contracts/ports';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import {
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetActionBar } from '@creativo/ui/presentation';
import { UiChoiceMenu } from '@creativo/ui/selection-and-input';
import type {
  VisitEditorBarberOption,
  VisitEditorShopOption,
} from '../visit-editor/visit-editor.types';
import { serviceOptionsOf } from './staff-day-chrome.presenter';
import { queueNotice, queueTicketVm } from './walk-in-queue.presenter';

const { action, state } = WalkInCall;

/** A desk-only board. The calendar's selected day never drives the queue.
 * A lost answer retains the exact request until retry or an explicit reload. */
@Component({
  selector: 'lib-walk-in-queue',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './walk-in-queue.html',
  imports: [
    TranslocoDirective,
    UiModalSheet,
    UiSheetActionBar,
    UiStack,
    UiListGroup,
    UiListRow,
    UiButton,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiChoiceMenu,
  ],
})
export class WalkInQueue {
  readonly shops = input.required<readonly VisitEditorShopOption[]>();
  readonly chairs = input.required<readonly VisitEditorBarberOption[]>();
  readonly closed = output();
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ManageWalkInQueue,
  );
  private readonly id = inject(ID_PORTS);
  private readonly catalog = inject(CatalogContentService);
  private readonly wording = inject(CatalogWording);
  private readonly session = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  private readonly locale = toSignal(inject(TranslocoService).langChanges$);
  private readonly destroy = inject(DestroyRef);
  protected readonly active = computed(() => this.session() === null);
  protected readonly shopId = signal<string | null>(null);
  protected readonly shop = computed(
    () =>
      this.shops().find((shop) => shop.id === this.shopId()) ?? this.shops()[0],
  );
  protected readonly shopChoices = computed(() =>
    this.shops().map((shop) => ({
      ...shop,
      testId: 'queue-location-' + shop.id,
    })),
  );
  protected readonly chairChoices = computed(() =>
    this.chairs().map((chair) => ({
      ...chair,
      testId: 'queue-barber-' + chair.id,
    })),
  );
  protected readonly board = signal<WalkInCall.Answer | null>(null);
  protected readonly openShop = signal(false);
  protected readonly openChair = signal(false);
  protected readonly openService = signal(false);
  protected readonly busy = signal(false);
  protected readonly failure = signal(false);
  protected readonly retry = signal<WalkInCall | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly number = signal<number | null>(null);
  protected readonly chairId = signal<string | null>(null);
  protected readonly serviceId = signal<string | null>(null);
  protected readonly available = signal<boolean | null>(null);
  protected readonly action = action;
  protected readonly rows = computed(() => {
    const location = this.catalog
      .locations()
      .find((shop) => shop.id === this.shop()?.id);
    const board = this.board();
    return location && board?.locationId === location.id
      ? board.tickets.map((ticket) =>
          queueTicketVm(ticket, location.timeZone, this.locale() ?? 'bg'),
        )
      : [];
  });
  protected readonly selected = computed(() =>
    this.rows().find((row) => row.ticketNumber === this.number() && row.seat),
  );
  protected readonly inLine = computed(() =>
    this.rows().filter((row) => row.ticketState !== state.Seated),
  );
  protected readonly chair = computed(() =>
    this.chairs().find((item) => item.id === this.chairId()),
  );
  protected readonly choices = computed(() => {
    const chair = this.chair();
    const day = this.board()?.localDate;
    return !chair || !day
      ? []
      : serviceOptionsOf(this.catalog.allServiceVms(), chair.id, day, {
          findService: (id) => this.catalog.findAnyService(id),
          text: (name) => this.wording.text(name),
          price: (money) => this.wording.price(money),
        })
          .filter((row) => !row.upsellOnly)
          .map((row) => ({ ...row, testId: 'queue-service-' + row.id }));
  });
  protected readonly service = computed(() =>
    this.choices().find((row) => row.id === this.serviceId()),
  );
  private generation = 0;
  private readonly location = computed(() =>
    this.active() ? this.shop()?.id : null,
  );

  constructor() {
    effect(() => {
      const location = this.location();
      untracked(() => {
        this.generation++;
        this.busy.set(false);
        this.board.set(null);
        this.retry.set(null);
        this.failure.set(false);
        this.notice.set(null);
        this.select(null);
        if (location) this.refresh();
      });
    });
    // Refresh only an open, visible queue. Never replace a pending intent or
    // interrupt a barber/service choice with a background read.
    merge(interval(20_000), fromEvent(document, 'visibilitychange'))
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (
          !document.hidden &&
          !this.failure() &&
          !this.selected() &&
          !this.openShop() &&
          !this.busy() &&
          this.board()
        )
          this.refresh(true);
      });
  }

  private scope() {
    const locationId = this.location();
    const id = ClientOperationId.parse(this.id.nextId());
    if (!locationId || !id.ok) return null;
    return { locationId, operationId: id.value };
  }
  protected refresh(background = false): void {
    const scope = this.scope();
    if (scope)
      void this.send({ ...scope, queueAction: action.Read }, background);
  }
  protected add(): void {
    const scope = this.scope();
    const board = this.board();
    if (scope && board)
      void this.send({
        ...scope,
        queueAction: action.Add,
        localDate: board.localDate,
      });
  }
  protected move(
    row: WalkInCall.Ticket,
    queueAction: WalkInCall.Move['queueAction'],
  ): void {
    const scope = this.scope();
    const board = this.board();
    if (scope && board)
      void this.send({
        ...scope,
        queueAction,
        localDate: board.localDate,
        ticketNumber: row.ticketNumber,
        ticketRevision: row.ticketRevision,
      });
  }
  protected select(ticket: number | null): void {
    this.number.set(ticket);
    this.pickChair(null);
  }
  protected pickChair(id: string | null): void {
    this.chairId.set(id);
    this.pickService(null);
  }
  protected pickService(id: string | null): void {
    this.serviceId.set(id);
    this.available.set(null);
  }
  protected place(queueAction: WalkInCall.Place['queueAction']): void {
    const scope = this.scope();
    const chair = this.chair();
    const service = this.service();
    const ticket = this.selected();
    const board = this.board();
    if (!scope || !chair || !service || !ticket || !board) return;
    if (queueAction === action.Seat && !this.available()) return;
    void this.send({
      ...scope,
      queueAction,
      localDate: board.localDate,
      ticketNumber: ticket.ticketNumber,
      ticketRevision: ticket.ticketRevision,
      barberId: chair.id,
      serviceId: service.serviceId,
      variantId: service.variantId,
    });
  }

  protected async send(request: WalkInCall, background = false): Promise<void> {
    if (this.busy() || this.location() !== request.locationId) return;
    const generation = ++this.generation;
    const stale = () =>
      this.destroy.destroyed ||
      generation !== this.generation ||
      this.location() !== request.locationId;
    if (!background) {
      this.busy.set(true);
      this.notice.set(null);
    }
    this.failure.set(false);
    this.retry.set(null);
    try {
      const result = await this.call(request);
      if (stale()) return;
      if (!result.ok || result.value.locationId !== request.locationId) {
        this.failure.set(true);
        this.available.set(null);
        if (
          !result.ok &&
          (result.error.errorCode === PipelineErrorCode.Unavailable ||
            result.error.errorCode === PipelineErrorCode.Unknown)
        )
          this.retry.set(request);
        return;
      }
      const board = result.value;
      this.board.set(board);
      if (background) {
        // A read has no affected ticket. Do not repeat a previous action's
        // announcement with an empty ticket number after a poll.
        this.notice.set(queueNotice[action.Read]);
      } else {
        if (request.queueAction === action.Check)
          this.available.set(board.available);
        else this.select(null);
        if (request.queueAction !== action.Check)
          this.notice.set(queueNotice[request.queueAction]);
      }
    } catch {
      if (!stale()) {
        this.failure.set(true);
        this.retry.set(request);
        this.available.set(null);
      }
    } finally {
      if (!stale()) this.busy.set(false);
    }
  }
}
