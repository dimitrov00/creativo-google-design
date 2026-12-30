import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  untracked,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import type { BarberId } from '@creativo/domains/foundation/primitives';
import {
  RoleAssignmentSystem,
  TeamRosterSystem,
} from '@creativo/domains/team/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { StaffAccessService } from '@creativo/features/session';
import {
  CatalogContentService,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import {
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneSystem } from '@creativo/domains/scheduling/systems';
import { ShopZoneService } from '@creativo/features/shop-time';
import { LoadState } from '@creativo/shared/view-state';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiToolbar,
} from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import { UiSkeleton } from '@creativo/ui/status';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import {
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

import { LocationHoursSheet } from './location-hours-sheet';
import { BookingPolicySheet } from './booking-policy-sheet';
import { StaffInviteSheet } from './staff-invite-sheet';
import { TeamAddSheet } from '../team-add-sheet/team-add-sheet';
import {
  type BarberAccountPick,
  TeamBarberAccountSheet,
} from '../team-barber-account-sheet/team-barber-account-sheet';
import {
  type TeamRoleAdded,
  TeamRoleSheet,
} from '../team-role-sheet/team-role-sheet';
import { TeamRolesStore } from '../team-roles.store';
import { TeamWording } from '../team-wording.service';
import { teamAddMenuVm, teamPageVm } from '../team.presenter';
import { TeamStore } from '../team.store';
import type { TeamAddOptionVm, TeamPageVm } from '../team.vm';

/**
 * «ЕКИП» — the Team page (team onboarding D8; staff permissions P10): one
 * list of everyone who works here, as `listTeam` answered it for the person
 * looking. Whoever manages the team sees the records and the accounts;
 * whoever edits every barber's profile or prices sees the records alone.
 * The owner also finds the way to «Права» here.
 *
 * A row leads to the person's page: a barber record's, or a staff
 * account's. The bar's ＋ adds someone: a barber record for whoever manages
 * the team, and a role for a registered account — the front desk, a
 * content editor, an admin — for the owner. With more than one thing to
 * add it is a menu; with one, the press is the act.
 */
@Component({
  selector: 'lib-admin-team',
  imports: [
    UiSheetHeadline,
    RouterLink,
    TeamAddSheet,
    TeamBarberAccountSheet,
    TeamRoleSheet,
    BookingPolicySheet,
    LocationHoursSheet,
    StaffInviteSheet,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiNotice,
    UiPaddingDirective,
    UiToolbar,
    UiSectionHeader,
    UiSheetHeader,
    UiSkeleton,
    UiStack,
    UiTextDirective,
  ],
  // A role given from the ＋ is this page's one roles call at a time.
  providers: [TeamRolesStore],
  templateUrl: './admin-team.html',
  styleUrl: '../team-pages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Every selector in the stylesheet is `team-page`-prefixed.
  encapsulation: ViewEncapsulation.None,
})
export class AdminTeam {
  protected readonly store = inject(TeamStore);
  protected readonly roles = inject(TeamRolesStore);
  private readonly access = inject(StaffAccessService);
  private readonly wording = inject(TeamWording);
  private readonly catalog = inject(TeamCatalogService);
  private readonly clock = inject(CLOCK_PORTS);
  /** The default shop's zone — a date's year is said only outside its today's. */
  private readonly zones = inject(ShopZoneService);
  private readonly shops = inject(CatalogContentService);
  private readonly defaultId = inject(DEFAULT_LOCATION_PORTS).defaultLocationId;
  private readonly defaultZone = this.zones.defaultZone();
  private readonly zoneFailed = this.zones.defaultZoneFailed();
  // A transient single-document read can fail while the live catalogue
  // is healthy. Only the same shop may supply the missing clock.
  private readonly zone = computed(
    () =>
      this.defaultZone() ??
      ShopZoneSystem.zoneOr(
        this.shops.locations().find((shop) => shop.id === this.defaultId) ??
          null,
        null,
      ),
  );
  protected readonly missingClock = computed(
    () => this.zone() === null && this.zoneFailed(),
  );
  /** The instant the page opened: "today" is read once from it. */
  private readonly openedAtUtcMs = this.clock.nowUtcMs();

  /** Where the read stands, for the template's switch. */
  protected readonly LoadState = LoadState;

  private readonly router = inject(Router);

  /** The owner alone edits «Права»: the row is theirs. */
  protected readonly hoursOpen = signal(false);
  protected readonly policyOpen = signal(false);
  protected readonly inviteOpen = signal(false);
  protected readonly editsPermissions = this.access.editsPermissions;
  private readonly readAs = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  protected readonly editsHours = computed(
    () => this.editsPermissions() && this.readAs() === null,
  );

  /** Whoever manages the team adds to it: the bar's ＋ is theirs. */
  protected readonly managesTeam = computed(
    () => this.access.scopeOf(StaffCapability.TeamManage) !== AccessScope.None,
  );

  /** What the ＋ adds for the person looking, as the menu prints it; nothing hides the ＋. */
  protected readonly addOptions = computed<readonly TeamAddOptionVm[]>(() => {
    const words = this.wording.words();
    return words === null
      ? []
      : teamAddMenuVm(
          RoleAssignmentSystem.teamAddOffersOf({
            addsRecords: this.managesTeam(),
            assignsRoles: this.access.editsPermissions(),
          }),
          words,
        );
  });
  /** The one thing the ＋ adds, when it adds only one: the press is the act. */
  protected readonly soleAdd = computed<TeamAddOptionVm | null>(() => {
    const options = this.addOptions();
    return options.length === 1 ? (options.at(0) ?? null) : null;
  });
  /** The ＋'s menu is up. */
  protected readonly addMenuOpen = signal(false);

  /** The role being given to an account: its sheet is up. */
  protected readonly roleAdd = signal<Role | null>(null);
  /** That sheet is leaving: its close animation runs. */
  protected readonly roleClosing = signal(false);
  /** Whose roles the sheet changed: their page opens once the sheet has left. */
  private roleAdded: TeamRoleAdded | null = null;

  /** «Нов бръснар»'s account step is up (account first, A2). */
  protected readonly accountStepOpen = signal(false);
  /** That step is leaving: its close animation runs. */
  protected readonly accountStepClosing = signal(false);
  /** The account the step chose — `null` for none — held until the add sheet opens. */
  private accountChosen: BarberAccountPick | null | undefined = undefined;
  /** The account the add sheet makes the barber from; `null` for none. */
  protected readonly addAccount = signal<BarberAccountPick | null>(null);

  /** The add sheet is up. */
  protected readonly addOpen = signal(false);
  /** The add sheet is leaving: its close animation runs. */
  protected readonly addClosing = signal(false);
  /** The record the add sheet created: the page opens it once the sheet has left. */
  private addedId: BarberId | null = null;

  protected readonly today = computed(() => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this.openedAtUtcMs, zone).localDate;
  });

  /** Each record's portrait, from the staff's catalogue of the whole team. */
  private readonly avatars = computed(
    () =>
      new Map<BarberId, string | null>(
        this.catalog
          .teamBarberVms()
          .map((barber) => [barber.id, barber.avatarSrc]),
      ),
  );

  /**
   * The last days close enough to decide on (`TeamRosterSystem.remindersOf`)
   * — only for someone who manages the team: «Удължи» is theirs. None until
   * the shop's today is known.
   */
  private readonly reminders = computed(() => {
    const today = this.today();
    const members = this.store.members();
    return today === null || members === null || !this.managesTeam()
      ? []
      : TeamRosterSystem.remindersOf(members, today);
  });

  protected readonly vm = computed<TeamPageVm | null>(() => {
    const words = this.wording.words();
    return words === null
      ? null
      : teamPageVm({
          sections: this.store.sections(),
          managesTeam: this.managesTeam(),
          avatars: this.avatars(),
          words,
          locale: this.wording.locale(),
          today: this.today(),
          reminders: this.reminders(),
          owing: TeamRosterSystem.owingOf(this.store.members() ?? []),
          kept: TeamRosterSystem.keptOf(this.store.members() ?? []),
        });
  });

  /** «Опитай пак» refused for a leaver: why, in the catalogue's words, beside their notice. */
  protected readonly endRefusal = computed(() => {
    const refused = this.store.endRefusal();
    return refused === null
      ? null
      : {
          barberId: refused.barberId,
          line: this.wording.refusalOf(refused.error),
        };
  });

  /** «Стандартни» · «3 промени» — how far the shop's permissions are from the standard. */
  protected readonly permissionsValue = computed(() => {
    const words = this.wording.words();
    if (words === null) return '';
    const cells = this.access.permissions();
    let departures = 0;
    for (const level of StaffPermissions.LEVELS) {
      departures += StaffPermissions.departuresOf(cells, level).length;
    }
    return departures === 0 ? words.standard : words.changes(departures);
  });

  /** Why the read failed, in the catalogue's words. */
  protected readonly refusal = computed(() => {
    const error = this.store.refusal();
    return error === null ? null : this.wording.loadFailureOf(error);
  });

  constructor() {
    this.catalog.watchTeam();
    void this.store.load();
    const route = inject(ActivatedRoute);
    if (route.snapshot.queryParamMap.get('add') === Role.Barber) {
      // The signed session resolves asynchronously on a direct link.
      const request = effect(() => {
        if (!this.editsHours() || !this.managesTeam() || !this.store.members())
          return;
        request.destroy();
        untracked(() => {
          void this.router.navigate([], {
            relativeTo: route,
            queryParamsHandling: 'merge',
            queryParams: { add: null },
            replaceUrl: true,
          });
          this.openAccountStep();
        });
      });
    }
  }

  protected retry(): void {
    void this.store.load();
  }

  /** One of the ＋'s options: a barber is a new record, any other role is given to an account. */
  protected startAdd(option: TeamAddOptionVm): void {
    this.addMenuOpen.set(false);
    if (option.role === Role.Barber) {
      this.openAccountStep();
      return;
    }
    this.roleAdded = null;
    this.roleClosing.set(false);
    this.roleAdd.set(option.role);
  }

  /** «Бръснар»: the account first — the add sheet follows it. */
  protected openAccountStep(): void {
    this.accountChosen = undefined;
    this.accountStepClosing.set(false);
    this.accountStepOpen.set(true);
  }

  /** The account step answered — an account, or none: it leaves, then the add sheet opens. */
  protected onAccountChosen(account: BarberAccountPick | null): void {
    this.accountChosen = account;
    this.accountStepClosing.set(true);
  }

  /** ✕, Escape, the scrim: the account step leaves, and nothing follows it. */
  protected closeAccountStep(): void {
    if (this.accountStepOpen()) this.accountStepClosing.set(true);
  }

  protected finishAccountStep(): void {
    if (!this.accountStepClosing()) return;
    this.accountStepOpen.set(false);
    this.accountStepClosing.set(false);
    const chosen = this.accountChosen;
    this.accountChosen = undefined;
    if (chosen !== undefined) this.openAdd(chosen);
  }

  protected retryClock(): void {
    this.zones.retryDefaultZone();
    if (this.shops.locationsFailed()) this.shops.retryLocations();
  }

  protected openAdd(account: BarberAccountPick | null = null): void {
    if (this.missingClock()) this.retryClock();
    this.addedId = null;
    this.addAccount.set(account);
    this.addClosing.set(false);
    this.addOpen.set(true);
  }

  /** ✕, Escape, the scrim: the role sheet leaves. */
  protected closeRole(): void {
    if (this.roleAdd() !== null) this.roleClosing.set(true);
  }

  /**
   * The role was given: the sheet leaves, then the person's page opens —
   * unless their sessions were not ended, which this page says and retries.
   */
  protected onRoleAdded(added: TeamRoleAdded): void {
    this.roleAdded = this.roles.sessionsPending() ? null : added;
    this.closeRole();
  }

  protected finishRole(): void {
    if (!this.roleClosing()) return;
    this.roleAdd.set(null);
    this.roleClosing.set(false);
    const added = this.roleAdded;
    this.roleAdded = null;
    if (added === null) return;
    void this.router.navigate(
      added.barberId === null
        ? ['/admin/team/account', added.userId]
        : ['/admin/team/member', added.barberId],
    );
  }

  /** «Опитай пак» after a role that landed without ending that person's sessions. */
  protected endSessions(): void {
    void this.roles.endSessions();
  }

  /** «Удължи»: the record's page, its working period open. */
  protected extend(barberId: BarberId): void {
    void this.router.navigate(['/admin/team/member', barberId], {
      queryParams: { edit: 'period' },
    });
  }

  /** «Опитай пак» on a leaver whose sessions are still owed. */
  protected endOwedSessions(barberId: BarberId): void {
    void this.store.endSessions(barberId);
  }

  /** ✕, Escape, the scrim: the sheet leaves. */
  protected closeAdd(): void {
    if (this.addOpen()) this.addClosing.set(true);
  }

  /** The record was added: the sheet leaves, then its page opens. */
  protected onAdded(barberId: BarberId): void {
    this.addedId = barberId;
    this.closeAdd();
  }

  protected finishAdd(): void {
    if (!this.addClosing()) return;
    this.addOpen.set(false);
    this.addClosing.set(false);
    const barberId = this.addedId;
    this.addedId = null;
    if (barberId !== null) {
      void this.router.navigate(['/admin/team/member', barberId]);
    }
  }
}
