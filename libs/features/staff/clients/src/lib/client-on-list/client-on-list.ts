import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Principal } from '@creativo/domains/identity/components';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CatalogContentService,
  CatalogWording,
  TeamCatalogService,
} from '@creativo/features/shared/catalog';
import {
  ClientCardSheet,
  clientCardSubjectOf,
  clientCardWithoutVisit,
} from '@creativo/features/staff/client-card';
import { clientCardCatalogOf } from '@creativo/features/staff/client-card/catalog';
import {
  AUTH_SESSION_PORTS,
  CATALOG_PORTS,
} from '@creativo/infrastructure/port-tokens';

/**
 * A client of the list, opened: their card in its own sheet, with no visit
 * behind it. It holds what the card is handed from outside — the shop's
 * catalogue and who is looking — so the list itself loads none of it: the
 * page defers this whole piece.
 */
@Component({
  selector: 'lib-client-on-list',
  imports: [ClientCardSheet],
  template: `
    <lib-client-card-sheet
      [uiSubject]="subject()"
      [uiContext]="context()"
      [uiClosing]="uiClosing()"
      (dismissed)="dismissed.emit()"
      (closeFinished)="closeFinished.emit()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientOnList {
  readonly uiCustomer = input.required<Customer>();
  readonly uiClosing = input(false);
  readonly dismissed = output<void>();
  readonly closeFinished = output<void>();

  private readonly catalog = inject(CatalogContentService);
  private readonly team = inject(TeamCatalogService);
  private readonly content = inject(CatalogWording);
  private readonly categories = toSignal(
    inject(CATALOG_PORTS).observeCategories(),
    { initialValue: null },
  );
  private readonly principal = toSignal(
    inject(AUTH_SESSION_PORTS).observePrincipal(),
    { initialValue: null },
  );
  private readonly locationCount = computed(
    () => this.catalog.locations().length,
  );

  private readonly viewer = computed(() => {
    const principal = this.principal();
    return principal !== null && Principal.isActive(principal)
      ? { userId: principal.userId, roles: [...principal.roles] }
      : null;
  });

  protected readonly subject = computed(() =>
    clientCardSubjectOf(this.uiCustomer()),
  );
  protected readonly context = computed(() =>
    clientCardWithoutVisit(
      this.viewer(),
      clientCardCatalogOf({
        catalog: this.catalog,
        team: this.team,
        content: this.content,
        categories: this.categories,
        locationCount: this.locationCount(),
      }),
    ),
  );
}
