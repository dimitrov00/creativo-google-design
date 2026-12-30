import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CATALOG_PORTS,
  CLOCK_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  MEDIA_RESOLVE_PORTS,
} from '@creativo/infrastructure/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { StoredMediaSystem } from '@creativo/domains/contracts/systems';
import { Principal } from '@creativo/domains/identity/components';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { LoyaltyCatalogSystem } from '@creativo/domains/loyalty/systems';
import type {
  BadgeSeriesId,
  BarberId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { LoadSlice, LoadState } from '@creativo/shared/view-state';
import { AccountStateService } from '@creativo/features/session';
import { ShopZoneService } from '@creativo/features/shop-time';
import { LanguageService } from '@creativo/features/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiMetric, UiSkeleton } from '@creativo/ui/status';
import {
  SHEET_STAGED,
  climbStages,
  UiLabel,
  UiGrid,
  UiListGroup,
  UiListRow,
  UiStack,
  UiCard,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiEmptyState } from '@creativo/ui/patterns';
import { UiMedal } from '@creativo/ui/loyalty';
import {
  UI_SHEET_HEADLINE,
  UiModalSheet,
  UiSheetGrabber,
  UiNotice,
  UiSheetHeader,
} from '@creativo/ui/presentation';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiIcon,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  barberMonogram,
  clientMedalDetailVm,
  clientMedalVm,
} from './client-achievements.presenter';

// One desktop row or two phone rows. Never split the data read or reorder medals.
const MEDALS_PER_PAINT = 4;

type AchievementsSnapshot = ReturnType<
  typeof LoyaltyCatalogSystem.clientAchievements
>;

/**
 * `/account/achievements` — pushed client sub-page showing earned and
 * in-progress medals. Only a successful read can report unstarted progress.
 */
@Component({
  selector: 'lib-client-achievements',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiCard,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiGrid,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMedal,
    UiMetric,
    UiModalSheet,
    UiSheetGrabber,
    UiNotice,
    UiPaddingDirective,
    UiSectionHeader,
    UiSheetHeader,
    UI_SHEET_HEADLINE,
    UiSkeleton,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './client-achievements.html',
  styleUrl: './client-achievements.css',
  host: {
    'data-testid': 'client-achievements-page',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAchievements {
  private readonly origin = (inject(Router).currentNavigation()?.extras.state ??
    inject(Location).getState()) as { from?: string; viaHome?: boolean } | null;
  protected readonly backTo =
    this.origin?.from === '/account/loyalty' || this.origin?.from === '/account'
      ? this.origin.from
      : '/account/profile';
  protected readonly backState =
    this.backTo === '/account/loyalty' && this.origin?.viaHome === true
      ? { from: '/account' }
      : undefined;
  private readonly accountState = inject(AccountStateService);
  private readonly clock = inject(CLOCK_PORTS);
  private readonly zones = inject(ShopZoneService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly customerReads = inject(CUSTOMER_PORTS, { optional: true });
  private readonly loyaltyReads = inject(LOYALTY_ACCOUNT_READ_PORTS, {
    optional: true,
  });
  private readonly catalogReads = inject(LOYALTY_CATALOG_READ_PORTS, {
    optional: true,
  });

  private readonly loyaltyShown = inject(FLAGS_PORTS).flagOn(
    FlagName.LoyaltySelfView,
  );

  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  private readonly snapshot = resource<
    LoadSlice.WithEmpty<AchievementsSnapshot>,
    UserId | undefined
  >({
    params: () => {
      if (!this.loyaltyShown) return undefined;
      const principal = this.accountState.principal();
      return Principal.isActive(principal) ? principal.userId : undefined;
    },
    loader: async ({ params }) => {
      if (
        this.catalogReads === null ||
        this.customerReads === null ||
        this.loyaltyReads === null
      ) {
        return LoadSlice.failed;
      }
      const [catalog, zone] = await Promise.all([
        this.catalogReads.loadLoyaltyCatalog(),
        this.zones.zoneOf(null),
      ]);
      if (!catalog.ok || !zone.ok) return LoadSlice.failed;
      if (catalog.value.series.length === 0) return LoadSlice.empty;
      const customer = await this.customerReads.loadCustomerForUser(params);
      if (!customer.ok) return LoadSlice.failed;
      const progress =
        customer.value === null
          ? null
          : await this.loyaltyReads.listBadgeProgress(customer.value.id);
      if (progress && !progress.ok) return LoadSlice.failed;
      const today = ZonedTimeSystem.shopNow(
        this.clock.nowUtcMs(),
        zone.value,
      ).localDate;
      const shelves = LoyaltyCatalogSystem.clientAchievements(
        catalog.value,
        progress?.value ?? [],
        today,
      );
      return shelves.earned.length ||
        shelves.inProgress.length ||
        shelves.archived.length
        ? LoadSlice.ready(shelves)
        : LoadSlice.empty;
    },
  });

  // Keep the existing loading view through the navigation frame. Start
  // drawing the grid when the data arrives, including after a slow read.
  // A new account or a retry sees its own complete snapshot once mounted.
  private readonly stage = signal(inject(SHEET_STAGED) ? 0 : Infinity);
  private readonly lastStage = signal(0);

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const shelves = this.shelves();
      if (!shelves || this.lastStage() || this.stage() !== 0) return;
      const count =
        shelves.earned.length +
        shelves.inProgress.length +
        shelves.archived.length;
      const last = Math.ceil(count / MEDALS_PER_PAINT);
      this.lastStage.set(last);
      climbStages(this.stage, last, injector);
    });
  }

  protected readonly loading = computed(
    () =>
      this.accountState.accountLoading() ||
      this.snapshot.isLoading() ||
      (this.stage() === 0 && this.shelves() !== null),
  );

  protected readonly failed = computed(
    () =>
      this.snapshot.hasValue() &&
      this.snapshot.value().loadState === LoadState.Failed,
  );

  protected retry(): void {
    this.snapshot.reload();
  }

  private readonly words = (key: string, values?: Record<string, string>) =>
    this.transloco.translate<string>(`account.achievements.${key}`, values);

  private readonly shelves = computed(() =>
    this.loadedLang() !== null && this.snapshot.hasValue()
      ? LoadSlice.dataOf(this.snapshot.value())
      : null,
  );

  private readonly allShelves = computed(() => {
    const shelves = this.shelves();
    if (!shelves) return null;
    const lang = this.language.activeLang();
    return [
      { id: 'earned', title: this.words('earned'), entries: shelves.earned },
      {
        id: 'in-progress',
        title: this.words('toEarn'),
        entries: shelves.inProgress,
      },
      {
        id: 'archived',
        title: this.words('archived'),
        entries: shelves.archived,
      },
    ].map(({ id, title, entries }) => ({
      id,
      title,
      medals: entries.map((entry) => clientMedalVm(entry, lang, this.words)),
    }));
  });

  protected readonly drawing = computed(() => this.stage() < this.lastStage());

  protected readonly vm = computed(() => {
    const stage = this.stage();
    if (stage === 0) return null;
    const shelves = this.allShelves();
    if (!shelves || !this.drawing()) return shelves;
    let remaining = stage * MEDALS_PER_PAINT;
    return shelves.map((shelf) => {
      const medals = shelf.medals.slice(0, remaining);
      remaining -= medals.length;
      return { ...shelf, medals };
    });
  });

  /** One shared medal sheet. Keep its subject through the exit, never across accounts. */
  private readonly selected = linkedSignal<
    AchievementsSnapshot | null,
    BadgeSeriesId | null
  >({
    source: this.shelves,
    computation: () => null,
  });
  protected readonly closing = signal(false);
  protected readonly detail = computed(() => {
    const id = this.selected();
    const shelves = this.shelves();
    if (!id || !shelves) return null;
    for (const shelf of Object.values(shelves)) {
      const entry = shelf.find((item) => item.series.id === id);
      if (entry)
        return clientMedalDetailVm(
          entry,
          this.language.activeLang(),
          this.words,
        );
    }
    return null;
  });

  protected open(id: BadgeSeriesId): void {
    this.closing.set(false);
    this.selected.set(id);
  }

  protected finishClose(): void {
    if (!this.closing()) return;
    this.selected.set(null);
    this.closing.set(false);
  }

  /** A barber's public portrait is the artwork inside the medal, never a second face. */
  private readonly catalog = inject(CATALOG_PORTS, { optional: true });
  private readonly media = inject(MEDIA_RESOLVE_PORTS, { optional: true });
  private readonly roster =
    this.loyaltyShown && this.catalog
      ? toSignal(this.catalog.observeBarbers())
      : null;
  private readonly barbers = computed(() => {
    const roster = this.roster?.();
    const shelves = this.shelves();
    if (!roster?.ok || !shelves) return [];
    const ids = new Set<BarberId>();
    for (const shelf of Object.values(shelves)) {
      for (const { series } of shelf) {
        if ('subjectBarberId' in series) ids.add(series.subjectBarberId);
      }
    }
    return roster.value.filter((person) => ids.has(person.id));
  });
  private readonly portraits = resource({
    params: () => (this.barbers().length ? this.barbers() : undefined),
    loader: async ({ params }) => {
      const result = new Map<BarberId, string>();
      await Promise.all(
        params.map(async (person) => {
          const ref = StoredMediaSystem.avatarRefOf(person);
          if (!ref) return;
          const photo = await this.media?.resolveMedia(ref);
          const url = photo?.ok ? photo.value[0]?.url : undefined;
          if (url) result.set(person.id, url);
        }),
      );
      return result;
    },
  });
  protected readonly faces = computed(() => {
    const photos = this.portraits.hasValue() ? this.portraits.value() : null;
    return new Map(
      this.barbers().map((person) => [
        person.id,
        {
          src: photos?.get(person.id) ?? null,
          monogram: barberMonogram(person.name, this.language.activeLang()),
        },
      ]),
    );
  });
}
