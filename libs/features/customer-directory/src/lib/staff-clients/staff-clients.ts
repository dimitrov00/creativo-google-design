import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FlagName } from '@creativo/domains/contracts/components';
import { Principal, Roles } from '@creativo/domains/identity/components';
import { DirectoryBooking } from '@creativo/features/session';
import type { Customer } from '@creativo/domains/customers/entities';
import { intlLocaleOf } from '@creativo/infrastructure/i18n';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import {
  AUTH_SESSION_PORTS,
  FLAGS_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { LoadSlice, LoadState, PagingState } from '@creativo/shared/view-state';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiAvatar, UiMarkedText } from '@creativo/ui/content';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import { UiSkeleton } from '@creativo/ui/status';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiMultilineTextAlignmentDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import { UiEmptyState } from '@creativo/ui/patterns';
import {
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { clientListRows } from '../client-list.presenter';
import { ClientListStore } from '../client-list.store';
import type { ClientListRowVm } from '../client-list.vm';
import { clientListWordsOf } from '../client-list.words';
import { ClientOnList } from '../client-on-list/client-on-list';
import { ClientImportSheet } from './client-import-sheet';

/** What a row leaves on the history entry it opens: the list stands behind it. */
const OPENED_HERE = { clientOpenedHere: true } as const;

/** A query parameter as the router binds it: absent, once, or repeated (which names no one client). */
function oneOrNone(raw: unknown): string | null {
  return typeof raw === 'string' ? raw : null;
}

/**
 * «КЛИЕНТИ» (`/staff/clients`, owner ruling 2026-12-25): everyone with a
 * record in the shop, by name — the number they are reached on and what
 * their visits come to — and the search over all of them at the thumb.
 *
 * A row opens the client's card in a sheet over the list, and the client
 * stands in the address (`?client=`): Back closes the card, a reload brings
 * it again, and the list is where it was. With the card's flag off
 * (`client.profile`) a row says what it says and opens nothing.
 */
@Component({
  selector: 'lib-staff-clients',
  imports: [
    ClientOnList,
    ClientImportSheet,
    RouterLink,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMarkedText,
    UiMultilineTextAlignmentDirective,
    UiNotice,
    UiPaddingDirective,
    UiToolbar,
    UiSearchField,
    UiSheetHeader,
    UiSheetHeadline,
    UiSkeleton,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  providers: [ClientListStore],
  templateUrl: './staff-clients.html',
  styleUrl: './staff-clients.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffClients {
  /** `?client=` — the record whose card is open over the list. */
  readonly client = input(null, { transform: oneOrNone });

  protected readonly store = inject(ClientListStore);
  protected readonly importOpen = signal(false);
  private readonly readAs = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  private readonly principal = toSignal(
    inject(AUTH_SESSION_PORTS).observePrincipal(),
    {
      initialValue: Principal.anonymous(),
    },
  );
  protected readonly mayImport = computed(
    () =>
      this.readAs() === null &&
      Principal.hasAnyRole(this.principal(), Roles.PRIVACY),
  );

  protected refreshAfterImport(): void {
    this.store.search(this.store.query());
    void this.store.load();
  }
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly transloco = inject(TranslocoService);
  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  protected readonly LoadState = LoadState;
  protected readonly PagingState = PagingState;
  protected readonly OPENED_HERE = OPENED_HERE;

  /** The client card (`client.profile`): without it a row opens nothing. */
  protected readonly cardOn = inject(FLAGS_PORTS).flagOn(
    FlagName.ClientProfile,
  );

  private readonly words = computed(() => {
    const lang = this.loadedLang();
    return lang === null
      ? null
      : clientListWordsOf(
          (key, params) => this.transloco.translate(key, { ...params }, lang),
          lang,
        );
  });

  /** The clients on screen, worded; `null` until the words are loaded. */
  protected readonly rows = computed<readonly ClientListRowVm[] | null>(() => {
    const words = this.words();
    return words === null
      ? null
      : clientListRows({
          customers: this.store.customers(),
          stats: this.store.stats(),
          parsed: this.store.parsed(),
          callingCode: this.store.callingCode,
          now: this.store.now(),
          locale: intlLocaleOf(this.loadedLang() ?? ''),
          words,
        });
  });

  /** How many the search found, for whoever hears the page and does not see it. */
  protected readonly foundLine = computed(() => {
    const words = this.words();
    return words === null || !this.store.searched() || this.store.searching()
      ? ''
      : words.found(this.store.customers().length);
  });

  /** The client in the sheet — kept through its exit, so it does not empty as it leaves. */
  protected readonly presented = signal<Customer | null>(null);
  protected readonly closing = signal(false);
  protected readonly openState = computed(
    () => this.store.opened()?.loadState ?? null,
  );

  constructor() {
    const query = inject(DirectoryBooking).resumeSearch();
    if (query) this.store.search(query);
    effect(() => {
      const client = this.cardOn ? this.client() : null;
      untracked(() => void this.store.open(client));
    });
    effect(() => {
      const opened = LoadSlice.dataOf(this.store.opened());
      untracked(() => {
        if (opened !== null) {
          this.presented.set(opened);
          this.closing.set(false);
        } else if (this.presented() !== null) {
          this.closing.set(true);
        }
      });
    });
  }

  /**
   * The card is dismissed: the address loses the client, and the sheet
   * leaves with it. A card opened from its row goes back to the list's own
   * entry; one the address brought has none behind it.
   */
  protected closeClient(): void {
    const state = this.location.getState() as Partial<
      typeof OPENED_HERE
    > | null;
    if (state?.clientOpenedHere === true) {
      this.location.back();
      return;
    }
    void this.router.navigate([], {
      queryParams: { client: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected finishClose(): void {
    const left = this.presented();
    if (!this.closing() || left === null) return;
    this.closing.set(false);
    this.presented.set(null);
    void this.store.recheck(left.id);
  }

  protected retryOpen(): void {
    void this.store.open(this.client());
  }
}
