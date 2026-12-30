import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Role, Roles } from '@creativo/domains/identity/components';
import type {
  StaffLevel,
  StaffPolicy,
  TeamMember,
} from '@creativo/domains/team/components';
import type { Barber } from '@creativo/domains/team/entities';
import type { UserId } from '@creativo/domains/foundation/primitives';
import {
  RoleAssignmentSystem,
  TeamRosterSystem,
} from '@creativo/domains/team/systems';
import { TeamCatalogService } from '@creativo/features/catalog-browser';
import { AccountStateService } from '@creativo/features/session';
import { UiAvatar } from '@creativo/ui/content';
import { UiIcon } from '@creativo/ui/foundations';
import {
  UiLabel,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiAlert, UiNotice } from '@creativo/ui/presentation';
import { injectTeamPortraits } from '../admin-permissions/team-portraits';
import { MemberLinkSheet } from '../member-link-sheet/member-link-sheet';
import { TeamRoleSheet } from '../team-role-sheet/team-role-sheet';
import { TeamRolesStore } from '../team-roles.store';
import { TeamStore } from '../team.store';
import { TeamWording } from '../team-wording.service';
import { memberFaceVm } from '../team.presenter';
import { PermissionsStore } from '../permissions.store';

/** Membership changes sign someone out. Keep them separate from a draft
 * of level defaults and from personal permission changes, which do not. */
@Component({
  selector: 'lib-level-members',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiAvatar,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiSectionHeader,
    UiSectionFooter,
    UiButton,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiAlert,
    UiNotice,
    MemberLinkSheet,
    TeamRoleSheet,
  ],
  providers: [TeamRolesStore],
  templateUrl: './level-members.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelMembers {
  readonly level = input.required<StaffLevel>();
  readonly directory = input<StaffPolicy | null>(null);
  readonly personal = output<UserId>();
  protected readonly team = inject(TeamStore);
  protected readonly roles = inject(TeamRolesStore);
  protected readonly settings = inject(PermissionsStore);
  private readonly account = inject(AccountStateService);
  private readonly catalog = inject(TeamCatalogService);
  private readonly portraits = injectTeamPortraits();
  private readonly wording = inject(TeamWording);
  protected readonly barber = Role.Barber;
  protected readonly menu = signal<UserId | null>(null);
  protected readonly adding = signal(false);
  protected readonly linking = signal<Barber | null>(null);
  protected readonly closing = signal(false);
  protected readonly asked = signal<TeamMember | null>(null);
  protected readonly locked = computed(
    () =>
      this.settings.dirty() ||
      this.settings.saving() ||
      this.team.loading() ||
      this.roles.pending() ||
      this.roles.sessionsPending() ||
      !!this.team.refusal(),
  );
  protected readonly refusal = computed(() => {
    const error = this.roles.refusal();
    return error ? this.wording.refusalOf(error) : null;
  });

  protected readonly rows = computed(() => {
    const level = this.level();
    const viewer = this.account.userId();
    const roster = TeamRosterSystem.membershipOf(
      this.team.members() ?? [],
      level,
      viewer,
    );
    const face = (member: TeamMember) =>
      memberFaceVm(member, this.wording.locale(), this.portraits());
    const entries = this.directory()?.policies ?? [];
    const barbers = this.catalog.teamBarbers();
    return {
      fixed: roster.fixed.map(face),
      holders: roster.holders.map((member) => {
        const change = RoleAssignmentSystem.removalOf(member, level, viewer);
        return {
          member,
          face: face(member),
          change,
          own: member.memberUserId === viewer,
          admin: Roles.assignsRoles(member.memberRoles),
          last: !!change && !Roles.isStaff(change.roles),
          groups: change
            ? entries.flatMap((entry) =>
                entry.groupName &&
                entry.memberUserIds.includes(change.targetUserId)
                  ? [entry.groupName]
                  : [],
              )
            : [],
          override:
            !!change &&
            entries.some(
              (entry) =>
                entry.groupName === null &&
                entry.memberUserIds.includes(change.targetUserId),
            ),
        };
      }),
      available: roster.available.map((member) => ({
        face: face(member),
        barber: barbers.find((item) => item.id === member.barberId),
      })),
    };
  });

  protected readonly question = computed(
    () =>
      this.rows().holders.find(
        (row) => row.member === this.asked() && row.change,
      ) ?? null,
  );

  protected confirm(answer: string): void {
    const change = this.question()?.change;
    this.asked.set(null);
    if (answer !== 'remove' || !change || this.locked()) return;
    void this.roles.send(change);
  }

  protected start(barber?: Barber): void {
    if (this.locked()) return;
    this.roles.clearRefusal();
    if (barber) this.linking.set(barber);
    else if (this.level() !== Role.Barber) this.adding.set(true);
  }

  protected closed(): void {
    this.adding.set(false);
    this.linking.set(null);
    this.closing.set(false);
    this.roles.clearRefusal();
  }
}
