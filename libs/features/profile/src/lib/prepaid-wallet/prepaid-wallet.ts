import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  PrepaidAction,
  type PrepaidCall,
} from '@creativo/domains/booking/components';
import type { Service } from '@creativo/domains/catalog/entities';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  Currency,
  type PriceCents,
} from '@creativo/domains/foundation/primitives';
import { Principal } from '@creativo/domains/identity/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { AccountStateService } from '@creativo/features/session';
import {
  CATALOG_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { formatCents } from '@creativo/ui/foundations/formatting';
import { UiCard, UiLabel, UiStack } from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiEmptyState } from '@creativo/ui/patterns';
import {
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

/** A private page. Leaving, hiding or changing accounts discards codes and pending replies. */
@Component({
  selector: 'lib-prepaid-wallet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './prepaid-wallet.html',
  styleUrl: './prepaid-wallet.css',
  host: { '(document:visibilitychange)': 'visibilityChanged()' },
  imports: [
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiCard,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiLabel,
    UiNotice,
    UiPaddingDirective,
    UiSheetHeader,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
  ],
})
export class PrepaidWallet {
  private readonly calls = inject(GATEWAY_PORTS);
  private readonly catalog = inject(CATALOG_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly i18n = inject(TranslocoService);
  private readonly principal = inject(AccountStateService).principal;
  protected readonly readingAs = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  protected readonly viewer = computed(() => {
    const principal = this.principal();
    return this.readingAs() === null && Principal.isActive(principal)
      ? principal.userId
      : null;
  });
  protected readonly panel = signal<PrepaidCall.Answer | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  private readonly shops = signal<readonly ShopLocation[]>([]);
  private readonly services = signal<readonly Service[]>([]);
  private turn = 0;

  constructor() {
    effect((cleanup) => {
      const owner = this.viewer();
      cleanup(() => this.clear());
      if (owner && !document.hidden) untracked(() => void this.load());
    });
  }

  protected serviceName(row: PrepaidCall.Item) {
    return this.services().find((s) => s.id === row.prepaidServiceId)?.name[
      this.i18n.getActiveLang() === 'bg' ? 'bg' : 'en'
    ];
  }

  protected locationName(row: PrepaidCall.Item) {
    return this.shops().find((s) => s.id === row.prepaidLocationId)?.name[
      this.i18n.getActiveLang() === 'bg' ? 'bg' : 'en'
    ];
  }

  protected money(value: PriceCents) {
    return formatCents(value, Currency.EUR, this.i18n.getActiveLang());
  }

  protected visibilityChanged(): void {
    if (document.hidden) this.clear();
  }

  private clear(): void {
    this.turn++;
    this.panel.set(null);
    this.busy.set(false);
    this.failed.set(false);
  }

  protected async load(next = false): Promise<void> {
    const owner = this.viewer();
    if (!owner || document.hidden || this.busy()) return;
    const turn = ++this.turn;
    const current = () =>
      turn === this.turn && this.viewer() === owner && !document.hidden;
    const last = next ? this.panel()?.items.at(-1) : null;
    this.panel.set(null);
    this.busy.set(true);
    this.failed.set(false);
    const op = ClientOperationId.parse(this.ids.nextId());
    if (!op.ok) {
      this.failed.set(true);
      this.busy.set(false);
      return;
    }
    try {
      const answer = await this.calls.callableClient(Callables.ManagePrepaid)({
        prepaidAction: PrepaidAction.Wallet,
        customerId: null,
        afterId: last?.id ?? null,
        afterStamp: last?.issuedAtUtcMs ?? null,
        operationId: op.value,
      });
      if (!current()) return;
      if (!answer.ok) {
        this.failed.set(true);
        return;
      }
      if (answer.value.items.some((item) => item.prepaidServiceId)) {
        const [services, shops] = await Promise.all([
          firstValueFrom(this.catalog.observeServices()),
          firstValueFrom(this.catalog.observeLocations()),
        ]);
        if (!current()) return;
        if (services.ok) this.services.set(services.value);
        if (shops.ok) this.shops.set(shops.value);
      }
      this.panel.set(answer.value);
    } catch {
      if (current()) this.failed.set(true);
    } finally {
      if (turn === this.turn) this.busy.set(false);
    }
  }
}
