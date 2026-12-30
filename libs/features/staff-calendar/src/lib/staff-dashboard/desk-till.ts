import { UiButton } from '@creativo/ui/menus-and-actions';
import { StaffVisitFaces, type StaffVisitFace } from './staff-visit-faces';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { TillAction, TillCall } from '@creativo/domains/booking/components';
import { TillSystem } from '@creativo/domains/booking/systems';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  type AppointmentId,
  type LocationId,
  type UserId,
  type SeatId,
  Currency,
  type PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatInstant,
} from '@creativo/ui/foundations/formatting';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiAlert } from '@creativo/ui/presentation';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { ShiftClose } from './shift-close';
import { RetailStock } from './retail-stock';
import { StaffDayStore } from '../staff-day.store';
import { AgendaRow, type AgendaGroupVm } from './staff-day.vm';

/** A desk cross-check over the visible book. Load marks only on demand.
 * Navigating to another date or narrowing the agenda drops the question. */
@Component({
  selector: 'lib-desk-till',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './desk-till.html',
  styleUrl: './desk-till.css',
  imports: [
    UiButton,
    StaffVisitFaces,
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiStack,
    UiDisclosureGroup,
    UiListGroup,
    UiListRow,
    UiAlert,
    ShiftClose,
    RetailStock,
  ],
})
export class DeskTill {
  readonly operator = input.required<UserId>();
  readonly reconcile = input.required<boolean>();
  readonly inventory = input.required<boolean>();
  readonly refunds = input.required<boolean>();
  readonly groups = input.required<readonly AgendaGroupVm[]>();
  private readonly store = inject(StaffDayStore);
  private readonly gateway = inject(GATEWAY_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly i18n = inject(TranslocoService);
  private readonly session = inject(READ_AS_SESSION_PORTS, { optional: true });
  private readonly readAs = this.session
    ? toSignal(this.session.observeReadAs())
    : null;
  private readonly catalog = inject(CatalogContentService);
  protected readonly wording = inject(CatalogWording);
  protected readonly shiftOpen = signal(false);
  protected readonly retailOpen = signal(false);
  private readonly drawerChanges = signal<ReadonlyMap<string, number>>(
    new Map(),
  );
  protected readonly locations = computed(() =>
    this.readAs?.() === null ? this.catalog.locations() : [],
  );
  protected readonly registers = computed(() => {
    const currencies = new Set([Currency.EUR]);
    for (const row of this.rows() ?? []) {
      if (row.bill) currencies.add(row.bill.currency);
    }
    return this.locations().flatMap((shop) =>
      [...currencies].map((currency) => ({
        shop,
        scope: { locationId: shop.id, currency },
        key:
          shop.id +
          '/' +
          currency +
          '/' +
          (this.drawerChanges().get(shop.id + '/' + currency) ?? 0),
      })),
    );
  });
  private readonly identity = computed(() => {
    const names = new Map<string, string>();
    const visible = new Map<string, Set<SeatId>>();
    const people = new Map<string, readonly StaffVisitFace[]>();
    const served = new Map<
      string,
      { start: string; clients: Map<string, StaffVisitFace> }
    >();
    for (const group of this.groups()) {
      for (const row of group.items) {
        if (row.agendaRow !== AgendaRow.Visit) continue;
        const id = row.appointmentId;
        if (!names.has(id)) names.set(id, row.startLabel);
        for (const leg of row.legs) {
          if (leg.workedClient === undefined) continue;
          if (!visible.has(id)) visible.set(id, new Set());
          visible.get(id)?.add(leg.seatId);
          let recipients = served.get(id);
          if (!recipients) {
            recipients = {
              start: row.startLabel,
              clients: new Map<string, StaffVisitFace>(),
            };
            served.set(id, recipients);
          }
          recipients.clients.set(leg.clientId ?? leg.seatId, {
            name: leg.workedClient,
            src:
              row.people.find((person) => person.id === leg.clientId)
                ?.avatarSrc ?? null,
          });
        }
      }
    }
    for (const [id, recipients] of served) {
      const faces = [...recipients.clients.values()];
      people.set(id, faces);
      names.set(
        id,
        recipients.start +
          ' · ' +
          faces.map((person) => person.name).join(' + '),
      );
    }
    return { names, visible, people };
  });
  private readonly visits = computed(() => {
    if (!this.reconcile() || this.readAs?.() !== null) return [];
    const { names } = this.identity();
    return TillSystem.visits(this.store.lanes()).filter((v) => names.has(v.id));
  });
  protected readonly retailVisits = computed(() => {
    const { names, visible, people } = this.identity();
    return this.visits().flatMap((visit) => {
      const bill = TillSystem.price(visit);
      if (
        !bill ||
        !TillSystem.coversWork(
          visit,
          visible.get(visit.id) ?? new Set<SeatId>(),
        )
      )
        return [];
      return [
        {
          ...bill,
          label: names.get(visit.id) ?? '',
          people: people.get(visit.id) ?? [],
        },
      ];
    });
  });
  protected invalidateDrawer(scope: {
    readonly locationId: LocationId;
    readonly currency: Currency;
  }): void {
    const key = scope.locationId + '/' + scope.currency;
    this.drawerChanges.update((previous) =>
      new Map(previous).set(key, (previous.get(key) ?? 0) + 1),
    );
  }
  private readonly scopeKey = computed(() =>
    JSON.stringify([
      this.store.dayKey(),
      ...this.visits().map((v) => [
        v.id,
        v.revision,
        v.writeOperationId,
        [...(this.identity().visible.get(v.id) ?? [])],
      ]),
    ]),
  );
  // An old answer belongs to its original inspection even after leaving and
  // returning to the same date, chair filter or visit set.
  private readonly scope = computed(() => ({ key: this.scopeKey() }));
  protected readonly comparing = linkedSignal({
    source: () => this.store.dayKey(),
    computation: () => false,
  });
  private readonly snapshot = signal<{
    scope: { key: string };
    entries: readonly TillCall.Entry[];
    credits: readonly TillCall.Credit[];
  } | null>(null);
  private attempted: { key: string } | null = null;
  constructor() {
    // A roster update can briefly remove all lanes. Keep the desk's
    // comparison open on this day, but re-read the new visible bills once.
    // Mark an inspection as attempted before I/O, so a failed read always
    // needs an explicit retry and a payment is never replayed.
    effect(() => {
      if (!this.comparing() || !this.available()) {
        this.attempted = null;
        return;
      }
      const scope = this.scope();
      // A roster refresh cannot acknowledge a possibly committed mark.
      // Keep the warning until the operator explicitly checks the drawer.
      if (this.pending() || this.failed() || this.attempted === scope) return;
      untracked(() => void this.refresh());
    });
    // Keep observing the scope even if a filter hides the disclosure and
    // nothing renders its rows. An in-flight answer belongs to that scope.
    effect(() => {
      const scope = this.scope();
      const checked = this.snapshot();
      if (checked && checked.scope !== scope) this.snapshot.set(null);
    });
  }
  protected readonly history = linkedSignal({
    source: this.snapshot,
    computation: (): {
      appointmentId: AppointmentId;
      entries: readonly TillCall.Entry[];
    } | null => null,
  });
  protected readonly available = computed(() => this.visits().length > 0);
  protected readonly pending = signal(false);
  protected readonly failed = linkedSignal({
    source: () => this.store.dayKey(),
    computation: () => false,
  });
  protected readonly rows = computed(() => {
    const checked = this.snapshot();
    if (!checked || checked.scope !== this.scope()) return null;
    const { names, visible, people } = this.identity();
    const partial = new Set(
      this.visits()
        .filter(
          (v) =>
            !TillSystem.coversWork(v, visible.get(v.id) ?? new Set<SeatId>()),
        )
        .map((v) => v.id),
    );
    return TillSystem.lines(
      this.visits(),
      checked.entries,
      checked.credits,
    ).map((line) => {
      const paid = TillSystem.paid(line.entry);
      const bill = paid ? line.entry : line.price;
      return {
        ...line,
        paid,
        client: partial.has(line.appointmentId)
          ? null
          : names.get(line.appointmentId),
        people: partial.has(line.appointmentId)
          ? []
          : (people.get(line.appointmentId) ?? []),
        partial: partial.has(line.appointmentId),
        bill,
        amount: bill
          ? this.money(TillSystem.amount(bill), bill.currency)
          : null,
        canAct:
          !partial.has(line.appointmentId) &&
          (paid ? this.refunds() : !!bill && TillSystem.amount(bill) > 0),
      };
    });
  });
  protected readonly totals = computed(() =>
    TillSystem.totals((this.rows() ?? []).filter((row) => !row.partial)),
  );
  // A clock tick can rebuild every display row without changing the
  // inspected bill. Keep the dialog tied to the visit within this one
  // snapshot. Any new inspection, tender or scope clears the selection.
  protected readonly selected = linkedSignal({
    source: () => [this.snapshot(), this.refunds()],
    computation: (): AppointmentId | null => null,
  });
  protected readonly question = computed(() => {
    const id = this.selected();
    return (
      id && this.rows()?.find((row) => row.appointmentId === id && row.canAct)
    );
  });
  protected readonly action = TillAction;
  protected readonly movement = TillSystem.movement;
  protected receiptTime(entry: TillCall.Entry): string {
    const location = this.locations().find(
      (shop) => shop.id === entry.locationId,
    );
    if (!location) return entry.localDate;
    return formatInstant(
      entry.utcEpochMs,
      location.timeZone,
      this.i18n.getActiveLang(),
      {
        dateStyle: 'medium',
        timeStyle: 'short',
      },
    );
  }
  protected readonly exporting = signal(false);
  protected readonly exportFailed = linkedSignal({
    source: this.history,
    computation: () => false,
  });
  protected async exportHistory(): Promise<void> {
    const trail = this.history();
    if (
      !trail?.entries.length ||
      this.exporting() ||
      this.pending() ||
      !this.rows()?.some(
        (row) => !row.partial && row.appointmentId === trail.appointmentId,
      )
    )
      return;
    this.exporting.set(true);
    this.exportFailed.set(false);
    try {
      const t = (key: string, values = {}): string =>
        this.i18n.translate('staff.day.till.' + key, values);
      const lines = [t('history'), t('internalOnly')];
      for (const event of trail.entries) {
        const shop = this.locations().find(
          (row) => row.id === event.locationId,
        );
        const money = (amount: PriceCents) =>
          this.money(amount, event.currency);
        lines.push(
          '',
          (shop ? this.wording.text(shop.name) : event.locationId) +
            ' · ' +
            event.localDate,
          this.receiptTime(event) +
            ' · ' +
            t(event.tillAction) +
            ' · ' +
            money(TillSystem.movement(event)),
          t('originalBill') +
            ' · ' +
            t('shift.breakdown', {
              tips: money(event.tipsCents),
              discounts: money(event.discountCents),
              vouchers: money(event.redeemedCents),
            }),
          t('deposit.receipt', { value: money(event.depositCents) }),
          t('shift.reference', { ref: event.operationId }),
        );
      }
      await shareOrDownloadFile(
        'creativo-payments.txt',
        new Blob([lines.join('\r\n') + '\r\n'], {
          type: 'text/plain;charset=utf-8',
        }),
      );
    } catch {
      if (this.history() === trail) this.exportFailed.set(true);
    } finally {
      this.exporting.set(false);
    }
  }
  protected async inspect(entry: TillCall.Entry): Promise<void> {
    if (this.pending()) return;
    if (this.history()?.appointmentId === entry.appointmentId) {
      this.history.set(null);
      return;
    }
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      this.failed.set(true);
      return;
    }
    const scope = this.scope();
    this.history.set(null);
    this.pending.set(true);
    this.failed.set(false);
    try {
      const read = await this.gateway.callableClient(Callables.ReviewTill)({
        operationId: operationId.value,
        tillAction: TillAction.History,
        appointmentId: entry.appointmentId,
      });
      if (scope !== this.scope()) return;
      if (
        !read.ok ||
        read.value.entries[0]?.operationId !== entry.operationId ||
        read.value.entries.some(
          (event) => event.appointmentId !== entry.appointmentId,
        )
      ) {
        this.snapshot.set(null);
        this.failed.set(true);
        return;
      }
      this.history.set({
        appointmentId: entry.appointmentId,
        entries: read.value.entries,
      });
    } finally {
      this.pending.set(false);
    }
  }
  protected money(cents: PriceCents, currency: Currency): string {
    return formatCents(cents, currency, this.i18n.getActiveLang());
  }

  protected async refresh(): Promise<void> {
    if (this.pending() || !this.available()) return;
    this.selected.set(null);
    this.pending.set(true);
    this.failed.set(false);
    this.snapshot.set(null);
    const scope = this.scope();
    this.attempted = scope;
    const entries: TillCall.Entry[] = [];
    const credits: TillCall.Credit[] = [];
    const ids = this.visits().map((v) => v.id);
    try {
      for (let i = 0; i < ids.length; i += TillCall.MAX) {
        const operationId = ClientOperationId.parse(this.ids.nextId());
        if (!operationId.ok || scope !== this.scope()) return;
        const result = await this.gateway.callableClient(Callables.ReviewTill)({
          tillAction: TillAction.Check,
          operationId: operationId.value,
          appointmentIds: ids.slice(i, i + TillCall.MAX),
        });
        if (
          !result.ok ||
          result.value.credits.length !==
            Math.min(ids.length - i, TillCall.MAX) ||
          result.value.credits.some(
            (credit, j) => credit.appointmentId !== ids.at(i + j),
          )
        )
          return;
        entries.push(...result.value.entries);
        credits.push(...result.value.credits);
      }
      if (scope === this.scope())
        this.snapshot.set({ scope, entries, credits });
    } finally {
      this.failed.set(scope === this.scope() && this.snapshot() === null);
      this.pending.set(false);
    }
  }

  protected async save(answer: string): Promise<void> {
    const row = this.question();
    this.selected.set(null);
    if (!row?.bill || !row.canAct || this.pending()) return;
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      this.failed.set(true);
      return;
    }
    if (!TillCall.action(answer)) return;
    if (row.paid === (answer === TillAction.Card || answer === TillAction.Cash))
      return;
    const bill = row.bill;
    this.failed.set(false);
    this.pending.set(true);
    const snapshot = this.snapshot();
    const day = this.store.dayKey();
    try {
      const result = await this.gateway.callableClient(Callables.ReviewTill)({
        tillAction: answer,
        appointmentId: row.appointmentId,
        visitRevision: bill.visitRevision,
        visitWriteOperationId: bill.visitWriteOperationId,
        operationId: operationId.value,
        previousId: row.entry?.operationId ?? null,
        locationId: bill.locationId,
        localDate: bill.localDate,
        currency: bill.currency,
        balanceDueCents: bill.balanceDueCents,
        depositCents: bill.depositCents,
        tipsCents: bill.tipsCents,
        discountCents: bill.discountCents,
        redeemedCents: bill.redeemedCents,
      });
      // Another register may still be open. Invalidate only the drawer
      // whose totals may have changed, even on a lost response.
      this.invalidateDrawer(bill);
      if (this.store.dayKey() !== day) return;
      const mark = result.ok ? result.value.entries[0] : null;
      const credit = result.ok ? result.value.credits[0] : null;
      if (
        !mark ||
        mark.operationId !== operationId.value ||
        mark.appointmentId !== row.appointmentId ||
        !credit ||
        credit.appointmentId !== row.appointmentId
      ) {
        this.snapshot.set(null);
        this.failed.set(true);
        return;
      }
      if (!snapshot || snapshot.scope !== this.scope()) return;
      this.snapshot.set({
        scope: snapshot.scope,
        entries: [
          ...snapshot.entries.filter(
            (e) => e.appointmentId !== row.appointmentId,
          ),
          mark,
        ],
        credits: [
          ...snapshot.credits.filter(
            (c) => c.appointmentId !== row.appointmentId,
          ),
          credit,
        ],
      });
    } finally {
      this.pending.set(false);
    }
  }
}
