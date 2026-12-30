import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import {
  Principal,
  Roles,
  RouteCapabilities,
} from '@creativo/domains/identity/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  DirectoryBooking,
  StaffAccessService,
} from '@creativo/features/session';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CatalogContentService,
  CatalogWording,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import {
  ClientCardSheet,
  clientCardSubjectOf,
  clientCardWithoutVisit,
} from '@creativo/features/customer-record';
import { clientCardCatalogOf } from '@creativo/features/customer-record/catalog';
import {
  AUTH_SESSION_PORTS,
  CATALOG_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { ClientListStore } from '../client-list.store';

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
      [uiCanBook]="canBook()"
      (book)="book()"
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
  private readonly booking = inject(DirectoryBooking);
  private readonly list = inject(ClientListStore);
  private readonly location = inject(Location);
  private readonly access = inject(StaffAccessService);
  private readonly readAs = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  private readonly team = inject(TeamCatalogService);
  private readonly content = inject(CatalogWording);
  private readonly categories = toSignal(
    inject(CATALOG_PORTS).observeCategories(),
    { initialValue: null },
  );
  private readonly principal = toSignal(
    inject(AUTH_SESSION_PORTS).observePrincipal(),
    { initialValue: Principal.anonymous() },
  );
  private readonly locationCount = computed(
    () => this.catalog.locations().length,
  );

  private readonly viewer = computed(() => {
    const principal = this.principal();
    return Principal.isActive(principal)
      ? { userId: principal.userId, roles: [...principal.roles] }
      : null;
  });

  protected readonly canBook = computed(
    () =>
      !this.uiClosing() &&
      this.readAs() === null &&
      Principal.hasAnyRole(this.principal(), Roles.BOOK) &&
      this.uiCustomer().erasureStatus === ErasureStatus.None &&
      this.access.opens(RouteCapabilities.Clients),
  );

  protected book(): void {
    const viewer = this.viewer();
    if (!this.canBook() || viewer === null) return;
    const state = this.location.getState() as {
      clientOpenedHere?: boolean;
    } | null;
    void this.booking.begin(
      { customerId: this.uiCustomer().id, viewer: viewer.userId },
      this.list.query(),
      state?.clientOpenedHere === true,
    );
  }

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
