import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  PrepaidAction as A,
  PrepaidCall,
  PrepaidProduct as P,
  TillAction,
} from '@creativo/domains/booking/components';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  Currency,
  type CustomerId,
  LocalDate,
  PrepaidReceiptId,
  PriceCents,
  type LocationId,
  type ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import {
  UiTextDirective,
  UiForegroundStyleDirective,
} from '@creativo/ui/foundations';
import { formatCents } from '@creativo/ui/foundations/formatting';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  UiTextField,
  parseAmountFigure,
} from '@creativo/ui/selection-and-input';

@Component({
  selector: 'lib-prepaid-desk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './prepaid.html',
  imports: [
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiStack,
    UiListGroup,
    UiListRow,
    UiDisclosureGroup,
    UiButton,
    UiTextField,
    UiChoiceMenu,
  ],
})
export class PrepaidDesk {
  readonly customer = input.required<CustomerId>();
  readonly admin = input.required<boolean>();
  private readonly calls = inject(GATEWAY_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly words = inject(CatalogWording);
  private readonly catalog = inject(CatalogContentService);
  private readonly i18n = inject(TranslocoService);
  protected readonly action = A;
  protected readonly product = P;
  protected readonly till = TillAction;
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly recorded = signal(false);
  protected readonly panel = signal<PrepaidCall.Answer | null>(null);
  protected readonly chosen = signal<P | null>(null);
  protected readonly refund = signal<PrepaidCall.Item | null>(null);
  protected readonly review = signal<
    PrepaidCall.Sell | PrepaidCall.Refund | null
  >(null);
  protected readonly location = signal<LocationId | null>(null);
  protected readonly service = signal<ServiceId | null>(null);
  protected readonly tender = signal<PrepaidCall.Tender | null>(null);
  protected readonly amount = signal('');
  protected readonly units = signal('');
  protected readonly receipt = signal('');
  protected readonly reverse = signal('');
  protected readonly expiry = signal('');
  protected readonly never = signal<boolean | null>(null);
  protected readonly menu = signal<string | null>(null);
  protected readonly shops = computed(() =>
    this.catalog.locations().map((shop) => ({
      id: shop.id,
      label: this.words.text(shop.name),
      testId: 'prepaid-shop-' + shop.id,
    })),
  );
  protected readonly services = computed(() =>
    this.catalog
      .services()
      .filter(
        (s) =>
          !s.upsellOnly &&
          (!s.locationIds.length ||
            s.locationIds.some((id) => id === this.location())),
      )
      .map((s) => ({
        id: s.id,
        label: this.words.text(s.name),
        testId: 'prepaid-service-' + s.id,
      })),
  );
  protected readonly rows = computed(
    () =>
      this.panel()?.items.map((item) => ({
        ...item,
        service: this.serviceName(item.prepaidServiceId),
      })) ?? [],
  );
  protected serviceName(id: ServiceId | null) {
    const service = id ? this.catalog.findAnyService(id) : null;
    return service ? this.words.text(service.name) : null;
  }
  protected shopName(id: LocationId) {
    return this.shops().find((shop) => shop.id === id)?.label;
  }
  protected chooseLocation(raw: string): void {
    if (raw === this.location()) return;
    this.location.set(this.shops().find((s) => s.id === raw)?.id ?? null);
    this.service.set(null);
  }
  protected chooseService(raw: string): void {
    this.service.set(this.services().find((s) => s.id === raw)?.id ?? null);
  }
  protected chooseTender(id: string): void {
    if (id === TillAction.Cash || id === TillAction.Card) this.tender.set(id);
  }
  protected read(event: Event): string {
    return event.target instanceof HTMLInputElement ? event.target.value : '';
  }
  protected money(value: PriceCents) {
    return formatCents(value, Currency.EUR, this.i18n.getActiveLang());
  }
  protected toggle(show: boolean): void {
    if (this.busy()) return;
    this.open.set(show);
    this.panel.set(null);
    this.begin(null);
    if (show) void this.load();
  }
  protected begin(
    product: P | null,
    refund: PrepaidCall.Item | null = null,
  ): void {
    this.chosen.set(product);
    this.refund.set(refund);
    this.receipt.set('');
    this.reverse.set('');
    this.amount.set('');
    this.tender.set(null);
    this.location.set(null);
    this.service.set(null);
    this.expiry.set('');
    this.never.set(null);
    this.units.set('');
    this.review.set(null);
    this.recorded.set(false);
    this.failed.set(false);
    this.menu.set(null);
  }
  protected async load(next = false): Promise<void> {
    if (this.busy()) return;
    const last = next ? this.panel()?.items.at(-1) : null;
    const operation = ClientOperationId.parse(this.ids.nextId());
    if (!operation.ok) {
      this.failed.set(true);
      return;
    }
    await this.run({
      prepaidAction: A.Wallet,
      operationId: operation.value,
      customerId: this.customer(),
      afterId: last?.id ?? null,
      afterStamp: last?.issuedAtUtcMs ?? null,
    });
  }
  protected prepare(): void {
    const customerId = this.customer();
    const receipt = PrepaidReceiptId.parse(this.receipt());
    const operation = ClientOperationId.parse(this.ids.nextId());
    const voucher = this.refund();
    this.failed.set(true);
    if (!receipt.ok || !operation.ok) return;
    const base = {
      customerId,
      operationId: operation.value,
      receipt: receipt.value,
      recordedExternally: true,
    } as const;
    if (voucher) {
      const reverse = PrepaidReceiptId.parse(this.reverse());
      if (!reverse.ok || reverse.value === receipt.value || !this.admin())
        return;
      this.review.set({
        ...base,
        prepaidAction: A.Refund,
        refundReceipt: reverse.value,
        voucherId: voucher.id,
      });
    } else {
      const prepaidProduct = this.chosen(),
        prepaidLocationId = this.location(),
        prepaidTender = this.tender();
      const amount = parseAmountFigure(this.amount().trim()),
        expires = LocalDate.parse(this.expiry().trim());
      if (
        !prepaidProduct ||
        !prepaidLocationId ||
        !prepaidTender ||
        amount === null ||
        this.never() === null ||
        (!this.never() && !expires.ok)
      )
        return;
      const priced = PriceCents.of(amount);
      if (
        !priced.ok ||
        (prepaidProduct === P.Package && !/^\d+$/.test(this.units()))
      )
        return;
      const sale: PrepaidCall.Sell = {
        ...base,
        prepaidAction: A.Sell,
        prepaidProduct,
        prepaidTender,
        prepaidLocationId,
        expiresLocalDate: this.never() || !expires.ok ? null : expires.value,
        currency: Currency.EUR,
        initialValueCents: priced.value,
        prepaidUnits: prepaidProduct === P.Gift ? null : Number(this.units()),
        prepaidServiceId: prepaidProduct === P.Gift ? null : this.service(),
      };
      if (!PrepaidCall.accepts(sale)) return;
      this.review.set(sale);
    }
    this.failed.set(false);
  }
  protected async run(cmd: PrepaidCall): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const answer = await this.calls.callableClient(Callables.ManagePrepaid)(
        cmd,
      );
      if (!answer.ok) {
        this.failed.set(true);
        return;
      }
      if (cmd.prepaidAction !== A.Wallet) {
        this.begin(null);
        this.recorded.set(true);
      }
      this.panel.set(answer.value);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
