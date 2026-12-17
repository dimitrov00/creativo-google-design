import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiLabelStyleDirective,
  UiTintDirective,
} from '@creativo/ui/environment';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { map, of, switchMap } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  CLOCK_PORTS,
  ShopZoneService,
  distinctLocationIds,
  nowOfZones,
  sameLocationIds,
} from '@creativo/infrastructure/port-tokens';
import { intlLocaleOf } from '@creativo/infrastructure/i18n';
import { InboxStore } from '@creativo/features/client/notifications/inbox';
import { Principal } from '@core/components';
import type { Appointment } from '@core/entities';
import type { LocationId } from '@core/primitives';
import { VisitListSystem } from '@core/systems';
import { UiBadge, UiButton, UiProgressView } from '@creativo/ui/button';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiSheetBehavior, UiSpacer, UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiInteractiveDirective,
  UiRadiusDirective,
  UiRevealDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';
import { formatInstant } from '@creativo/ui/wall-clock';
import { OnboardingPhase } from '../identity/onboarding-link';
import { SessionIdentityService } from '../identity/session-identity.service';
import { LocaleThemeToggleComponent } from '../prefs/locale-theme-toggle';
import { menuRowsVm } from './menu-rows.presenter';
import { MENU_ROWS } from './menu-rows.vm';
import { SiteSectionsService } from '../site-sections/site-sections.service';

/**
 * The full-screen guest navigation overlay — v2 `nav-menu.tsx` +
 * `nav-overlay.tsx` in their signed-out projection: preferences lead
 * (locale · theme), the standalone "Book now" prominent list row, the
 * guest-locked account rows (bookings, rewards → /auth), then the site
 * anchor rows (work · team · services · visit · careers). The signed-in
 * identity/account rows arrive with the account slices (06.3+).
 *
 * The modal contract (body scroll lock + scrollbar compensation, Escape,
 * Tab trap, focus capture/restore, background `inert`) comes from
 * UiSheetBehavior — dismissal is only *requested*; the header owns the
 * open state and flips it on `closed`.
 */
@Component({
  selector: 'cr-site-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiButtonStyleDirective,
    UiControlSizeDirective,
    UiLabelStyleDirective,
    LocaleThemeToggleComponent,
    RouterLink,
    TranslocoDirective,
    UiAvatar,
    UiBadge,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiProgressView,
    UiRadiusDirective,
    UiRevealDirective,
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiTintDirective,
  ],
  hostDirectives: [UiSheetBehavior],
  templateUrl: './site-menu.html',
  styleUrl: './site-menu.css',
})
export class SiteMenuComponent {
  readonly open = input.required<boolean>();
  readonly isAuthed = input(false);
  /** A staff-tier session — shows the day-sheet entry. UI-only: the /staff
   *  route guard and firestore.rules re-check for themselves. */
  readonly isStaffMember = input(false);
  /** One of the admin pair (`admin | sysadmin`) — shows the «Лоялност»
   *  entry, the ONE way to the admin page `/admin/loyalty/rhythm`
   *  (client-card revision 3 §3.17). UI-only, like `isStaffMember`: the
   *  route's `rolesGuard` and firestore.rules' `isAdmin()` are the locks. */
  readonly isAdmin = input(false);
  /** A reader of «Анализи» (the `ANALYTICS` capability: a barber and the
   *  admin on the standard, whoever the owner has given it since) — the
   *  menu's analytics row under «График». UI-only, like the others: the
   *  route's capability gate and the callable are the locks. */
  readonly readsAnalytics = input(false);
  /** Whoever the Team page opens for (`RouteCapabilities.Team`) — the
   *  menu's «Екип» row, first in the group of what one manages. UI-only:
   *  the route's capability gate and the callable are the locks. */
  readonly opensTeam = input(false);
  /** A linked barber whose own page opens (`SessionAccessSystem.opensOwnProfile`)
   *  — the menu's «Моят профил» row under «График», the way back to
   *  `/staff/profile` once the welcome and the setup card have gone.
   *  UI-only: the route's capability gate and the callables are the locks. */
  readonly opensOwnProfile = input(false);
  /** Works the book (`Roles.BOOK`) — the menu's «График» row. Narrower
   *  than `isStaffMember`: the rules refuse a content manager the day's
   *  reads. UI-only: the route's guard and the rules are the locks. */
  readonly worksTheBook = input(false);
  /** Manages the programs (`Roles.CATALOG`) — the menu's «Програми» row,
   *  the one way to `/admin/programs`. UI-only, like the others. */
  readonly managesCatalog = input(false);
  /**
   * The menu on a page with no site header (the schedule): it draws its own
   * ✕ in the lead row, and it rises in the TOP LAYER as a manual popover —
   * the way `ui-sheet` stacks itself — because it is declared inside that
   * page's sticky toolbar, whose stacking context and z-index would
   * otherwise paint the page's bars over it. Off, the site header's trigger
   * is the ✕ and the header stays above the menu.
   */
  readonly closeButton = input(false);
  /** The vendor's support account (`Roles.SUPPORT`) — the menu's
   *  «Поддръжка» row, the one way to the read-as page (OR-24). UI-only:
   *  the route's guard and the callables are the locks. */
  readonly runsReadAs = input(false);
  readonly closed = output();

  /** The overlay's own box, present while open — lifted into the top
   *  layer when {@link closeButton} is on. */
  private readonly surface = viewChild<ElementRef<HTMLElement>>('surface');

  /** The onboarding link's `?phase=` word, for the template (D-8.2). */
  protected readonly OnboardingPhase = OnboardingPhase;

  protected readonly behavior = inject(UiSheetBehavior);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly session = inject(AUTH_SESSION_PORTS);
  /** The injected clock — the schedule row's date reads it on every open. */
  private readonly clock = inject(CLOCK_PORTS);

  /**
   * The session's shop zones (Law 7.2, F-4: no zone constant) — read once
   * per location through the root `ShopZoneService` memo.
   */
  private readonly shopZones = inject(ShopZoneService);

  /**
   * The default location's zone — the schedule row's date. Asked here, at
   * construction, because the header mounts this menu with the shell: the
   * read starts at shell mount, long before the menu opens.
   */
  private readonly shopZone = this.shopZones.defaultZone();

  /**
   * Which landing sections are drawn — the «Site» rows link only to those
   * (`SiteSectionsService`, read from shell mount like the zone above).
   */
  protected readonly sections = inject(SiteSectionsService).sections();

  /** The rows shared with the phone's Profile tab, for this session. */
  protected readonly rows = computed(() =>
    menuRowsVm({
      readsAnalytics: this.readsAnalytics(),
      opensOwnProfile: this.opensOwnProfile(),
      opensTeam: this.opensTeam(),
      isAdmin: this.isAdmin(),
      managesCatalog: this.managesCatalog(),
      runsReadAs: this.runsReadAs(),
      sections: this.sections(),
      tabs: [],
    }),
  );
  /** A row's id, to hang the surface's own count on (`MENU_ROWS`). */
  protected readonly MENU_ROWS = MENU_ROWS;

  /** Name + photo for the identity portrait — the same shell-level read
   *  model backing the header's trigger circle. */
  protected readonly identity = inject(SessionIdentityService);

  /**
   * The account's live bookings (`observeUpcoming`: live statuses, any
   * date) — what the bookings row counts. Empty for a guest and on a
   * failed read.
   */
  private readonly appointments = inject(APPOINTMENT_READ_PORTS);

  private readonly liveVisits = toSignal(
    toObservable(this.identity.principal).pipe(
      switchMap((principal) => {
        if (!Principal.isActive(principal)) {
          return of<readonly Appointment[]>([]);
        }
        return this.appointments
          .observeUpcoming(principal.userId)
          .pipe(map((result) => (result.ok ? result.value : [])));
      }),
    ),
    { initialValue: [] as readonly Appointment[] },
  );

  /**
   * The shops those visits are at, each once in code-unit order — the zone
   * read's one input. Equal by value: a snapshot at shops already read
   * reads nothing.
   */
  private readonly visitShops = computed<readonly LocationId[]>(
    () => distinctLocationIds(this.liveVisits()),
    { equal: sameLocationIds },
  );

  /**
   * Those shops' zones, by shop, through the session's memo (`zonesOf`) —
   * asked once the menu has been opened, not at shell mount: the count
   * only shows inside the open menu, and a menu mounted for the whole
   * session asks nothing to decorate a row nobody has looked at (the
   * schedule row's rule, below). A shop already read costs no read.
   */
  private readonly visitZones = resource({
    params: () => {
      const shops = this.visitShops();
      return !this.everOpened() || shops.length === 0 ? undefined : shops;
    },
    loader: ({ params }) => this.shopZones.zonesOf(params),
  });

  /**
   * Upcoming-visit count for the bookings row's trailing accessory — the
   * iOS badge grammar: a row states what is waiting behind it. Lives here
   * rather than in `SessionIdentityService` because it is not identity;
   * the menu is its only consumer today.
   *
   * "Upcoming" is the rule `/account` and `/account/appointments` use
   * (OR-8, `VisitListSystem.countUpcoming`): each visit judged on its OWN
   * shop's wall clock at the instant the menu was last opened, so a visit
   * that has begun there is no longer counted (DEP-F7); a shop whose zone
   * is not known (yet) counts nothing.
   *
   * Rendered only when non-zero — a "0" badge is noise, and its absence
   * already says "nothing upcoming".
   */
  protected readonly upcomingCount = computed(() => {
    const zones = this.visitZones.hasValue()
      ? this.visitZones.value()
      : undefined;
    if (zones === undefined) return 0;
    return VisitListSystem.countUpcoming(
      this.liveVisits(),
      nowOfZones(zones, this.openedAt()),
    );
  });

  /**
   * Unread notifications — the row's indicator, on the SAME rule as the
   * bookings count: absent at zero, because a "0" badge is noise and its
   * absence already says the inbox is clear.
   *
   * Read off the root `InboxStore` (OR-19) — the ONE inbox listener the
   * `/account/notifications` page reads too, so the badge can never
   * disagree with the list it stands for, and the page's receipt clears it.
   */
  protected readonly unreadNotifications = inject(InboxStore).unreadCount;

  /**
   * "ср, 6 август" — the day the schedule opens on, as its own subtitle.
   *
   * The weekday SHORT (owner, 2026-09-17): «четвъртък, 17 септември» — the
   * longest weekday and month Bulgarian has — outgrew the room the row
   * leaves beside its mark on a 330px phone and wrapped to two lines,
   * dropping the chevron under the date and growing the row. The short
   * weekday reads as a date at a glance, can never wrap at any phone
   * width, and is the weekday the staff day pill already uses.
   *
   * Deliberately a CLOCK READ, not a query. The obvious richer subtitle is
   * a live count ("4 visits today"), but the shop's day is N per-barber
   * listeners (see `StaffDayStore`, which is page-scoped for exactly that
   * reason) and this menu is mounted for the whole session — permanent
   * listeners to decorate a row nobody has tapped yet. The date carries
   * most of the value for none of the cost.
   *
   * Zone-pinned to the shop, like every other date in the product: a
   * barber checking the schedule from a phone set to another timezone must
   * still see the shop's own calendar day. The zone is the default
   * location's; until that one read resolves (or when it fails) there is
   * no date to name, and the subtitle is absent (Phase 4a 4A-2 (f)).
   */
  protected readonly todayLabel = computed(() => {
    const zone = this.shopZone();
    if (zone === null) return null;
    return formatInstant(this.openedAt(), zone, intlLocaleOf(this.lang()), {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
  });

  /**
   * The active language as a SIGNAL.
   *
   * `getActiveLang()` is a plain method call — reading it inside a
   * `computed` captures no dependency, so the date kept rendering in the
   * previous locale after the toggle while the title beside it switched.
   * `langChanges$` is the reactive half of the same API.
   */
  private readonly lang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  /**
   * Recomputed on every open, so a menu left mounted across midnight does
   * not keep naming yesterday. `computed` needs a signal to depend on, and
   * the clock's reading is not one — this is that dependency.
   */
  private readonly openedAt = signal(this.clock.nowUtcMs());

  /** Has the menu been opened in this session — the bookings count's zone read waits for it. */
  private readonly everOpened = signal(false);

  /** The portrait's headline: the name, or — for a session with no name
   *  stamped — the identifier itself rather than an empty line. */
  protected readonly identityTitle = computed(
    () => this.identity.displayName() || this.identity.identifierLabel(),
  );

  /** The quiet second line, suppressed when the identifier already IS the headline. */
  protected readonly identitySubtitle = computed(() =>
    this.identity.displayName() ? this.identity.identifierLabel() : '',
  );

  constructor() {
    this.behavior.connect({
      open: this.open,
      dialogSelector: '.cr-menu',
      scrollerSelector: '.cr-menu__body',
      // The dialog container itself takes focus (tabindex="-1") — keyboard
      // users are inside the overlay without a visible ring on the first
      // link (owner call 2026-07-23: no control autofocus).
      initialFocusSelector: '.cr-menu',
      // Background chrome frozen while the overlay is up; the header stays
      // live — its trigger is the menu's ✕. One generic selector instead
      // of a per-page list: every page's root wrapper carries
      // `data-page-shell` (home.page.html, and now every other page that
      // renders this menu), so this works unmodified on any route.
      inertSelectors: ['[data-page-shell]'],
      // The header stays LIVE while the menu is up: it reads as part of
      // the open-menu chrome (logo, Вход pill) and its trigger doubles as
      // the menu's ✕ — freezing it left the close control unclickable.
      inertExemptSelectors: ['[data-testid="site-header"]'],
    });
    this.behavior.uiSheetDismissed.subscribe(() => this.closed.emit());

    // Into the top layer once the surface is drawn; leaving the DOM when
    // the menu closes takes it out again, so there is no hide to call.
    afterRenderEffect(() => {
      const surface = this.surface()?.nativeElement;
      if (!this.closeButton() || surface === undefined) return;
      if (typeof surface.showPopover !== 'function') return;
      if (!surface.matches(':popover-open')) surface.showPopover();
    });

    // Every open re-checks storage for the portrait — a photo added
    // earlier in this same session (onboarding's avatar step) would
    // otherwise stay invisible behind the monogram until a reload.
    effect(() => {
      if (!this.open()) return;
      this.identity.refreshAvatar();
      // …and re-reads the clock, so the schedule row's date is right on a
      // menu opened after midnight in a session left running overnight.
      this.openedAt.set(this.clock.nowUtcMs());
      // …and, the first time, lets the bookings count read its shops' zones.
      this.everOpened.set(true);
    });
  }

  protected close(): void {
    this.closed.emit();
  }

  /**
   * The menu's own session exit — signs out, closes the overlay and lands
   * on neutral ground regardless of the result (a failed sign-out must
   * never strand the user inside a stale-session menu; same posture as
   * onboarding's escape hatch).
   */
  protected async signOut(): Promise<void> {
    await this.session.signOut();
    this.close();
    await this.router.navigateByUrl('/');
  }
}
