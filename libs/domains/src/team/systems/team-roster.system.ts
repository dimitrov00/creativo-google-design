import {
  AccountStanding,
  BarberLifecycle,
  BarberStatus,
  RecordClaim,
  type StaffLevel,
  type TeamMember,
  TeamMemberNote,
  TeamMemberStatus,
} from '@creativo/domains/team/components';
import { Role, Roles } from '@creativo/domains/identity/components';
import {
  type BarberId,
  LocalDate,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import type { Barber } from '@creativo/domains/team/entities';
import type { BarberSchedule } from '@creativo/domains/scheduling/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import { EmploymentReminderSystem } from './employment-reminder.system';
import { StaffSetupSystem } from './staff-setup.system';

/** Who is looking at a record's page, as their stored account says. */
export type RecordViewer = {
  readonly userId: UserId | null;
  /** The barber record the viewer's own account is linked to. */
  readonly linkedBarberId: BarberId | null;
  /** The viewer's stored roles let them change roles and links (`Roles.assignsRoles`). */
  readonly assignsRoles: boolean;
};

/** The Team page's runs (`TeamRosterSystem.sectionsOf`). */
export type TeamSections = {
  /** Barber records that are setting up or working, in team order. */
  readonly working: readonly TeamMember.OfBarber[];
  /** Staff accounts linked to no record, by name. */
  readonly others: readonly TeamMember.RoleOnly[];
  /** Barber records that have left, in team order. */
  readonly departed: readonly TeamMember.OfBarber[];
};

/** What the Team page's read found: every record and every staff account. */
export type TeamRosterFacts = {
  /** Every barber record, whatever its lifecycle. */
  readonly barbers: readonly Barber[];
  /**
   * Every account that holds a staff role — `null` when the reader may
   * not see accounts (staff permissions P6: an editor of every barber's
   * page lists the records, never who holds which role), so they were not
   * read at all.
   */
  readonly accounts: readonly User[] | null;
  /** Every service — the offerings say who performs what. */
  readonly services: readonly Service[];
  /** Every roster — its id is its barber's. */
  readonly schedules: readonly BarberSchedule[];
};

/** Team order: `sortOrder`, a tie by id. */
function byTeamOrder(a: Barber, b: Barber): number {
  return a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Role-only accounts by name, a tie by id. */
function byAccountName(a: TeamMember.RoleOnly, b: TeamMember.RoleOnly): number {
  if (a.memberAccountName !== b.memberAccountName) {
    return a.memberAccountName < b.memberAccountName ? -1 : 1;
  }
  return a.memberUserId < b.memberUserId
    ? -1
    : a.memberUserId > b.memberUserId
      ? 1
      : 0;
}

/** {@link TeamRosterSystem.accountStandingOf}, on the viewer's two facts. */
function standingFor(
  member: TeamMember.RoleOnly,
  viewerUserId: UserId | null,
  assignsRoles: boolean,
): AccountStanding {
  if (viewerUserId !== null && member.memberUserId === viewerUserId) {
    return AccountStanding.Own;
  }
  if (member.memberRoles.includes(Role.Sysadmin)) return AccountStanding.Vendor;
  if (viewerUserId === null || !assignsRoles) return AccountStanding.ReadOnly;
  return member.memberAccountName.length === 0
    ? AccountStanding.Unregistered
    : AccountStanding.Editable;
}

/** A barber record somebody signs in as: its account is there, with its name. */
function isLinked(member: TeamMember.OfBarber): member is TeamMember.Linked {
  return member.memberUserId !== null && member.memberAccountName !== null;
}

/**
 * The first note that applies to a barber's row (team onboarding D8): the
 * sessions a leaver's account still owes, then the roles a leaver's account
 * kept (`keptOf`), then a last working day still ahead of a barber who has
 * not left, then no linked account. The two
 * about accounts are said only when the accounts were read
 * (`accountsRead`): to a reader who may not see accounts, "no account"
 * would be a guess, and whose access is not stopped is not theirs to know.
 */
function noteOf(
  barber: Barber,
  account: User | null,
  kept: User | null,
  accountsRead: boolean,
): TeamMemberNote | null {
  if (accountsRead && BarberLifecycle.awaitsRevoke(barber)) {
    return TeamMemberNote.SessionsOwed;
  }
  if (kept !== null) return TeamMemberNote.AccessKept;
  if (
    barber.barberStatus !== BarberStatus.Departed &&
    barber.barberLastWorkingLocalDate !== null
  ) {
    return TeamMemberNote.LastDaySet;
  }
  return accountsRead && account === null ? TeamMemberNote.NoAccount : null;
}

/**
 * The account a record that has left signed in with and that KEPT its roles
 * at the close (`barberKeptAccessUserId`, an admin), found among the staff
 * accounts read — while it still holds the barber role. `null` for any
 * other record, once «Бръснар» is off it, and when the accounts were not
 * read.
 */
function keptOf(barber: Barber, accounts: readonly User[]): User | null {
  if (
    barber.barberStatus !== BarberStatus.Departed ||
    barber.barberKeptAccessUserId === null
  ) {
    return null;
  }
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i] as User;
    if (account.id === barber.barberKeptAccessUserId) {
      return account.roles.includes(Role.Barber) ? account : null;
    }
  }
  return null;
}

/**
 * TeamRosterSystem — the Team page's rows (team onboarding D8,
 * `docs/designs/team-onboarding.md`). Pure: the list pipeline reads the
 * records and the staff accounts and asks. Nothing about a member is
 * stored for the page: each row is derived from the barber record, the
 * account linked to it, the services and the roster, so the page, the
 * member's own setup card and the go-live step read one truth
 * (`StaffSetupSystem.checklistOf`).
 */
export const TeamRosterSystem = {
  /**
   * Every member, in the page's order:
   *
   * 1. the barber records in team order, each with the account linked to it
   *    (`User.linkedBarberId`; the first by the read's order when a
   *    corrupted store links two), that account's name and stored roles,
   *    its one note and its setup progress over the items bookings need;
   * 2. then the staff accounts linked to no record that exists (`ROLE_ONLY`
   *    — the front desk, a content editor, an admin, a barber not linked
   *    yet), by name.
   *
   * With no accounts read (`accounts: null`) the rows are the barber
   * records alone: no account, name or role beside any of them, no
   * "no account" note and no role-only row.
   */
  membersOf(facts: TeamRosterFacts): readonly TeamMember[] {
    const { services, schedules } = facts;
    const accountsRead = facts.accounts !== null;
    const accounts = facts.accounts ?? [];
    const barbers = [...facts.barbers].sort(byTeamOrder);
    const linked = new Set<User>();
    const members: TeamMember[] = [];
    for (let i = 0; i < barbers.length; i++) {
      const barber = barbers[i] as Barber;
      let account: User | null = null;
      for (let j = 0; j < accounts.length; j++) {
        const candidate = accounts[j] as User;
        if (candidate.linkedBarberId !== barber.id) continue;
        linked.add(candidate);
        if (account === null) account = candidate;
      }
      let schedule: BarberSchedule | null = null;
      for (let j = 0; j < schedules.length; j++) {
        if ((schedules[j] as BarberSchedule).id === barber.id) {
          schedule = schedules[j] as BarberSchedule;
          break;
        }
      }
      const kept = keptOf(barber, accounts);
      const checklist = StaffSetupSystem.checklistOf(
        barber,
        services,
        schedule,
      );
      members.push({
        teamMemberStatus: barber.barberStatus,
        barberId: barber.id,
        memberName: barber.name,
        memberUserId: account === null ? null : account.id,
        memberAccountName: account === null ? null : Profile.fullName(account),
        memberRoles: account === null ? [] : account.roles,
        teamMemberNote: noteOf(barber, account, kept, accountsRead),
        memberKeptUserId: kept === null ? null : kept.id,
        barberStartsLocalDate: barber.barberStartsLocalDate,
        barberLastWorkingLocalDate: barber.barberLastWorkingLocalDate,
        setupDoneCount: StaffSetupSystem.doneCountOf(checklist),
        setupNeededCount: checklist.needed.length,
        staffSetupItem: checklist.firstMissing,
      });
    }
    const roleOnly: TeamMember.RoleOnly[] = [];
    for (let i = 0; i < accounts.length; i++) {
      const account = accounts[i] as User;
      if (linked.has(account)) continue;
      roleOnly.push({
        teamMemberStatus: TeamMemberStatus.RoleOnly,
        memberUserId: account.id,
        memberAccountName: Profile.fullName(account),
        memberRoles: account.roles,
      });
    }
    return [...members, ...roleOnly.sort(byAccountName)];
  },

  /**
   * The page's three runs, each in the members' own order: the barbers who
   * are setting up or working, the staff accounts with no record, and the
   * barbers who have left — set apart, because a leaver is history, not
   * someone to open today.
   */
  sectionsOf(members: readonly TeamMember[]): TeamSections {
    const working: TeamMember.OfBarber[] = [];
    const others: TeamMember.RoleOnly[] = [];
    const departed: TeamMember.OfBarber[] = [];
    for (const member of members) {
      if (member.teamMemberStatus === TeamMemberStatus.RoleOnly) {
        others.push(member);
      } else if (member.teamMemberStatus === TeamMemberStatus.Departed) {
        departed.push(member);
      } else {
        working.push(member);
      }
    }
    return { working, others, departed };
  },

  /**
   * The members whose last working day is close (team onboarding D10,
   * the reminder cards): a barber who works, whose last day is today or
   * within `EmploymentReminderSystem.REMINDER_DAYS` of it, on a period longer than
   * that (`EmploymentReminderSystem.isReminded`) — soonest first, then in the
   * members' order. Someone has to decide before the
   * day: extend the period, or let it end. Derived from the rows and the
   * shop's today; nothing is stored and nothing is sent.
   */
  remindersOf(
    members: readonly TeamMember[],
    today: LocalDate,
  ): readonly TeamMember.OfBarber[] {
    const due: TeamMember.OfBarber[] = [];
    for (const member of members) {
      if (
        (member.teamMemberStatus === TeamMemberStatus.StaffOnly ||
          member.teamMemberStatus === TeamMemberStatus.Public) &&
        EmploymentReminderSystem.isReminded(
          member.barberStartsLocalDate,
          member.barberLastWorkingLocalDate,
          today,
        )
      ) {
        due.push(member);
      }
    }
    // Stable: members on one day keep the order they were given in.
    return due.sort((a, b) => {
      if (
        a.barberLastWorkingLocalDate === null ||
        b.barberLastWorkingLocalDate === null
      ) {
        return 0;
      }
      return LocalDate.compare(
        a.barberLastWorkingLocalDate,
        b.barberLastWorkingLocalDate,
      );
    });
  },

  /**
   * The leavers whose account still has its sessions (`SESSIONS_OWED`), in
   * the members' order: the ones the page asks to try again for.
   */
  owingOf(members: readonly TeamMember[]): readonly TeamMember.OfBarber[] {
    const owing: TeamMember.OfBarber[] = [];
    for (const member of members) {
      if (
        member.teamMemberStatus === TeamMemberStatus.Departed &&
        member.teamMemberNote === TeamMemberNote.SessionsOwed
      ) {
        owing.push(member);
      }
    }
    return owing;
  },

  /**
   * The leavers whose account kept its roles at the close and still holds
   * the barber role (`ACCESS_KEPT`), in the members' order: the ones the
   * page asks to take «Бръснар» off in «Роли».
   */
  keptOf(members: readonly TeamMember[]): readonly TeamMember.OfBarber[] {
    const kept: TeamMember.OfBarber[] = [];
    for (const member of members) {
      if (
        member.teamMemberStatus === TeamMemberStatus.Departed &&
        member.teamMemberNote === TeamMemberNote.AccessKept
      ) {
        kept.push(member);
      }
    }
    return kept;
  },

  /**
   * Who holds a staff level, in the members' order: every member whose
   * stored roles name it. A leaver is none of them — their roles went with
   * them — and a barber record with no account holds no level yet.
   */
  holdersOf(
    members: readonly TeamMember[],
    level: StaffLevel,
  ): readonly TeamMember[] {
    return members.filter(
      (member) =>
        member.teamMemberStatus !== TeamMemberStatus.Departed &&
        member.memberRoles.includes(level),
    );
  },

  /** Fixed accounts stay visible, even where nobody has been given a level.
   * Linking a chair is a separate choice from appointing or dismissing a person. */
  membershipOf(
    team: readonly TeamMember[],
    level: StaffLevel | null,
    viewer: UserId | null,
  ) {
    const holders = level ? TeamRosterSystem.holdersOf(team, level) : [];
    const fixed = team.filter(
      (member) =>
        member.memberUserId !== null &&
        (member.memberUserId === viewer ||
          Roles.assignsRoles(member.memberRoles)) &&
        (level === null ||
          (member.memberUserId === viewer && !holders.includes(member))),
    );
    const available =
      level === Role.Barber
        ? team.filter(
            (member): member is TeamMember.OfBarber =>
              member.teamMemberStatus !== TeamMemberStatus.RoleOnly &&
              member.teamMemberStatus !== TeamMemberStatus.Departed &&
              member.memberUserId === null,
          )
        : [];
    return { holders, fixed, available };
  },

  /** The row of the barber record `barberId`, or `null` when the answer holds none. */
  recordOf(
    members: readonly TeamMember[],
    barberId: BarberId,
  ): TeamMember.OfBarber | null {
    for (const member of members) {
      if (
        member.teamMemberStatus !== TeamMemberStatus.RoleOnly &&
        member.barberId === barberId
      ) {
        return member;
      }
    }
    return null;
  },

  /**
   * What a barber record is to the person looking at its page (staff
   * permissions P9): `MINE` when the viewer's own stored link names it;
   * `OPEN` when nobody is linked to it, it has not left, and the viewer
   * assigns roles and is linked to no record themself; else `NONE`. The
   * viewer's link is the stored account's, so the answer follows a link
   * the moment it is written; the record's is the Team list's row.
   */
  claimOf(member: TeamMember.OfBarber, viewer: RecordViewer): RecordClaim {
    if (viewer.userId === null || !viewer.assignsRoles) return RecordClaim.None;
    if (viewer.linkedBarberId === member.barberId) return RecordClaim.Mine;
    return member.teamMemberStatus !== TeamMemberStatus.Departed &&
      member.memberUserId === null &&
      viewer.linkedBarberId === null
      ? RecordClaim.Open
      : RecordClaim.None;
  },

  /**
   * May the person looking link someone's account to the record («Свържи
   * профил», team onboarding D8): they assign roles, the record has not
   * left, and nobody is linked to it.
   */
  linksAccount(member: TeamMember.OfBarber, viewer: RecordViewer): boolean {
    return (
      viewer.userId !== null &&
      viewer.assignsRoles &&
      member.teamMemberStatus !== TeamMemberStatus.Departed &&
      member.memberUserId === null
    );
  },

  /**
   * May they release the account linked to it («Откачи профила»): they
   * assign roles, the record has not left, and the account linked is
   * someone else's — their own leaves through «Не съм аз», which signs
   * nobody out.
   */
  releasesAccount(member: TeamMember.OfBarber, viewer: RecordViewer): boolean {
    return (
      viewer.userId !== null &&
      viewer.assignsRoles &&
      member.teamMemberStatus !== TeamMemberStatus.Departed &&
      member.memberUserId !== null &&
      member.memberUserId !== viewer.userId
    );
  },

  /**
   * The staff accounts a record may be linked to without a lookup, in the
   * members' order («Свържи профил»): the ones linked to no record
   * (`ROLE_ONLY`) whose roles someone who assigns roles could change —
   * registered, no `sysadmin`, and not the viewer's own, whose door is
   * «Това съм аз». The rows themselves, never copies.
   */
  unlinkedOf(
    members: readonly TeamMember[],
    viewerUserId: UserId | null,
  ): readonly TeamMember.RoleOnly[] {
    const unlinked: TeamMember.RoleOnly[] = [];
    for (const member of members) {
      if (
        member.teamMemberStatus === TeamMemberStatus.RoleOnly &&
        standingFor(member, viewerUserId, true) === AccountStanding.Editable
      ) {
        unlinked.push(member);
      }
    }
    return unlinked;
  },

  /**
   * The members of the team `role` may be given to without a lookup, in
   * the members' order («Добави в екипа»): the ones with an account whose
   * roles someone who assigns roles could change — registered, no
   * `sysadmin`, not the viewer's own — that does not hold the role yet
   * and assigns no roles itself (`Roles.assignsRoles`): an admin already
   * does everything a role gives. A barber somebody signs in as is one of
   * them, unless the record has left; a staff account with no record is
   * another. The rows themselves, never copies. Which roles the ＋ gives at
   * all is `RoleAssignmentSystem.TEAM_ADDITIONS`' to say.
   */
  additionCandidatesOf(
    members: readonly TeamMember[],
    role: Role,
    viewerUserId: UserId | null,
  ): readonly TeamMember.WithAccount[] {
    const candidates: TeamMember.WithAccount[] = [];
    if (viewerUserId === null) return candidates;
    for (const member of members) {
      if (
        member.memberRoles.includes(role) ||
        Roles.assignsRoles(member.memberRoles)
      ) {
        continue;
      }
      if (member.teamMemberStatus === TeamMemberStatus.RoleOnly) {
        if (
          standingFor(member, viewerUserId, true) === AccountStanding.Editable
        ) {
          candidates.push(member);
        }
        continue;
      }
      if (
        member.teamMemberStatus !== TeamMemberStatus.Departed &&
        isLinked(member) &&
        member.memberUserId !== viewerUserId &&
        member.memberAccountName.length > 0 &&
        !member.memberRoles.includes(Role.Sysadmin)
      ) {
        candidates.push(member);
      }
    }
    return candidates;
  },

  /** The row of the staff account `userId`, or `null` when the answer holds none. */
  accountOf(
    members: readonly TeamMember[],
    userId: UserId,
  ): TeamMember.RoleOnly | null {
    for (const member of members) {
      if (
        member.teamMemberStatus === TeamMemberStatus.RoleOnly &&
        member.memberUserId === userId
      ) {
        return member;
      }
    }
    return null;
  },

  /**
   * What a staff account's page is to the person looking (team onboarding
   * D8), the first that applies: their `OWN` account (its roles are not
   * changed from the page — an owner's door to a chair is «Това съм аз»);
   * the `VENDOR`'s (`sysadmin`, which `setRoles` never touches);
   * `READ_ONLY` to someone who assigns no roles; `UNREGISTERED` for a
   * person who has not finished registering (no name — `setRoles` takes no
   * such account); else `EDITABLE`. The server stays the authority.
   */
  accountStandingOf(
    member: TeamMember.RoleOnly,
    viewer: RecordViewer,
  ): AccountStanding {
    return standingFor(member, viewer.userId, viewer.assignsRoles);
  },
} as const;
