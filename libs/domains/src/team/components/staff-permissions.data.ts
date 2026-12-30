import {
  AccessScope,
  CapabilityGroup,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StoredFields, Tag } from '@creativo/domains/foundation/primitives';
import { Role, Roles } from '@creativo/domains/identity/components';

/**
 * A staff level whose cells the owner edits (staff permissions P1): the
 * barbers, the front desk and the content editors. `admin` has everything,
 * always, and `sysadmin` — the vendor's support role — a fixed column, so
 * neither has a cell; `client` is a role and no level.
 */
export type StaffLevel =
  typeof Role.Barber | typeof Role.Receptionist | typeof Role.ContentManager;

/**
 * WHAT EACH STAFF LEVEL MAY DO, AS THE OWNER SET IT
 * (`docs/designs/staff-permissions.md`, P5) — the cells of
 * `settings/staffPermissions`: one root field per editable level and
 * capability, `<level><Capability>Scope`, holding how far that capability
 * reaches for the level, or `null` when the cell follows the code's
 * default ({@link StaffPermissions.DEFAULT}).
 *
 * A pattern and its departures (Law 5): the defaults are code, the
 * document holds only what the owner changed. Every name is fixed at
 * design time — no dynamic keys, no arrays. A capability enters with the
 * stage that enforces it (P13), which adds its three fields; a document
 * written before has no such field, and that reads as `null`.
 */
export type StaffPermissions = {
  readonly barberTimeOffScope: AccessScope | null;
  readonly barberHoursScope: AccessScope | null;
  readonly barberClientSearchScope: AccessScope | null;
  readonly barberAnalyticsScope: AccessScope | null;
  readonly barberTeamProfilesScope: AccessScope | null;
  readonly barberTeamOfferingsScope: AccessScope | null;
  readonly barberTeamManageScope: AccessScope | null;
  readonly barberAppointmentEditScope: AccessScope | null;
  readonly barberAppointmentCancelScope: AccessScope | null;
  readonly barberInventoryScope: AccessScope | null;
  readonly barberRefundsScope: AccessScope | null;
  readonly receptionistTimeOffScope: AccessScope | null;
  readonly receptionistHoursScope: AccessScope | null;
  readonly receptionistClientSearchScope: AccessScope | null;
  readonly receptionistAnalyticsScope: AccessScope | null;
  readonly receptionistTeamProfilesScope: AccessScope | null;
  readonly receptionistTeamOfferingsScope: AccessScope | null;
  readonly receptionistTeamManageScope: AccessScope | null;
  readonly receptionistAppointmentEditScope: AccessScope | null;
  readonly receptionistAppointmentCancelScope: AccessScope | null;
  readonly receptionistInventoryScope: AccessScope | null;
  readonly receptionistRefundsScope: AccessScope | null;
  readonly contentManagerTimeOffScope: AccessScope | null;
  readonly contentManagerHoursScope: AccessScope | null;
  readonly contentManagerClientSearchScope: AccessScope | null;
  readonly contentManagerAnalyticsScope: AccessScope | null;
  readonly contentManagerTeamProfilesScope: AccessScope | null;
  readonly contentManagerTeamOfferingsScope: AccessScope | null;
  readonly contentManagerTeamManageScope: AccessScope | null;
  readonly contentManagerAppointmentEditScope: AccessScope | null;
  readonly contentManagerAppointmentCancelScope: AccessScope | null;
  readonly contentManagerInventoryScope: AccessScope | null;
  readonly contentManagerRefundsScope: AccessScope | null;
};

/** One value per level and capability — a table total over both dictionaries. */
type CellTable<V> = {
  readonly [L in StaffLevel]: { readonly [C in StaffCapability]: V };
};

const { Barber, Receptionist, ContentManager } = Role;
const {
  TimeOff,
  Hours,
  ClientSearch,
  Analytics,
  TeamProfiles,
  TeamOfferings,
  TeamManage,
  AppointmentEdit,
  AppointmentCancel,
  Inventory,
  Refunds,
} = StaffCapability;
const { None, Own, All } = AccessScope;

/** The editable levels, in the editor's order. */
const LEVELS: readonly StaffLevel[] = [Barber, Receptionist, ContentManager];

/** THE FIELD NAMES, spelled once: which root field holds a level's cell for a capability. */
const FIELDS: CellTable<keyof StaffPermissions> = {
  [Barber]: {
    [TimeOff]: 'barberTimeOffScope',
    [Hours]: 'barberHoursScope',
    [ClientSearch]: 'barberClientSearchScope',
    [Analytics]: 'barberAnalyticsScope',
    [TeamProfiles]: 'barberTeamProfilesScope',
    [TeamOfferings]: 'barberTeamOfferingsScope',
    [TeamManage]: 'barberTeamManageScope',
    [AppointmentEdit]: 'barberAppointmentEditScope',
    [AppointmentCancel]: 'barberAppointmentCancelScope',
    [Inventory]: 'barberInventoryScope',
    [Refunds]: 'barberRefundsScope',
  },
  [Receptionist]: {
    [TimeOff]: 'receptionistTimeOffScope',
    [Hours]: 'receptionistHoursScope',
    [ClientSearch]: 'receptionistClientSearchScope',
    [Analytics]: 'receptionistAnalyticsScope',
    [TeamProfiles]: 'receptionistTeamProfilesScope',
    [TeamOfferings]: 'receptionistTeamOfferingsScope',
    [TeamManage]: 'receptionistTeamManageScope',
    [AppointmentEdit]: 'receptionistAppointmentEditScope',
    [AppointmentCancel]: 'receptionistAppointmentCancelScope',
    [Inventory]: 'receptionistInventoryScope',
    [Refunds]: 'receptionistRefundsScope',
  },
  [ContentManager]: {
    [TimeOff]: 'contentManagerTimeOffScope',
    [Hours]: 'contentManagerHoursScope',
    [ClientSearch]: 'contentManagerClientSearchScope',
    [Analytics]: 'contentManagerAnalyticsScope',
    [TeamProfiles]: 'contentManagerTeamProfilesScope',
    [TeamOfferings]: 'contentManagerTeamOfferingsScope',
    [TeamManage]: 'contentManagerTeamManageScope',
    [AppointmentEdit]: 'contentManagerAppointmentEditScope',
    [AppointmentCancel]: 'contentManagerAppointmentCancelScope',
    [Inventory]: 'contentManagerInventoryScope',
    [Refunds]: 'contentManagerRefundsScope',
  },
};

/**
 * THE DEFAULTS (P2) — what each level may do until the owner says
 * otherwise. They keep the behaviour the fixed role lists gave before the
 * cells existed (O1): a barber edits their own hours, days and profile and
 * reads their own numbers; the front desk edits anyone's hours and days;
 * the content editor edits anyone's profile; nobody but the owner sets
 * prices or manages the team. Whoever works the book sees the clientele
 * (owner ruling 2026-12-25: open to everyone, and the owner may close it).
 * `firestore.rules` repeats the `CLIENT_SEARCH` defaults in
 * `searchesClients()`; `role.rules-parity.spec.ts` holds the two equal.
 */
const DEFAULT: CellTable<AccessScope> = {
  [Barber]: {
    [TimeOff]: Own,
    [Hours]: Own,
    [ClientSearch]: All,
    [Analytics]: Own,
    [TeamProfiles]: Own,
    [TeamOfferings]: None,
    [TeamManage]: None,
    [AppointmentEdit]: Own,
    [AppointmentCancel]: Own,
    [Inventory]: All,
    [Refunds]: None,
  },
  [Receptionist]: {
    [TimeOff]: All,
    [Hours]: All,
    [ClientSearch]: All,
    [Analytics]: None,
    [TeamProfiles]: None,
    [TeamOfferings]: None,
    [TeamManage]: None,
    [AppointmentEdit]: All,
    [AppointmentCancel]: All,
    [Inventory]: All,
    [Refunds]: All,
  },
  [ContentManager]: {
    [TimeOff]: None,
    [Hours]: None,
    [ClientSearch]: None,
    [Analytics]: None,
    [TeamProfiles]: All,
    [TeamOfferings]: None,
    [TeamManage]: None,
    [AppointmentEdit]: None,
    [AppointmentCancel]: None,
    [Inventory]: None,
    [Refunds]: None,
  },
};

/**
 * The vendor's `sysadmin`, FIXED per capability and never editable (P1):
 * support may look up a client to start a reviewed session.
 * The staff editor cannot grant support any shop writes.
 */
const SYSADMIN: { readonly [C in StaffCapability]: AccessScope } = {
  [TimeOff]: None,
  [Hours]: None,
  [ClientSearch]: All,
  [Analytics]: None,
  [TeamProfiles]: None,
  [TeamOfferings]: None,
  [TeamManage]: None,
  [AppointmentEdit]: None,
  [AppointmentCancel]: None,
  [Inventory]: None,
  [Refunds]: None,
};

/**
 * Whether a capability can be held for one's own barber record only (P2,
 * "Values"): hours, days, numbers, a profile and a price list each belong
 * to a barber; the clientele is the shop's, and managing the team is a
 * plain switch.
 */
const OWNABLE: { readonly [C in StaffCapability]: boolean } = {
  [TimeOff]: true,
  [Hours]: true,
  [ClientSearch]: false,
  [Analytics]: true,
  [TeamProfiles]: true,
  [TeamOfferings]: true,
  [TeamManage]: false,
  [AppointmentEdit]: true,
  [AppointmentCancel]: true,
  [Inventory]: false,
  [Refunds]: false,
};

/**
 * Whether a capability needs working the book (P2, "Needs"): the clientele
 * is names, phones and mails, and a level that never sees a visit — the
 * content editors — has no business reading them (`Roles.BOOK`). The cell
 * of such a level offers nobody alone, so it can neither be saved nor
 * read wider, and the level's page has no row for it.
 */
const NEEDS_BOOK: { readonly [C in StaffCapability]: boolean } = {
  [TimeOff]: false,
  [Hours]: false,
  [ClientSearch]: true,
  [Analytics]: false,
  [TeamProfiles]: false,
  [TeamOfferings]: false,
  [TeamManage]: false,
  [AppointmentEdit]: true,
  [AppointmentCancel]: true,
  [Inventory]: true,
  [Refunds]: true,
};

/** Every cell, built from one answer per level and capability — the ONE place a whole struct is assembled. */
function cellsOf(
  cell: (level: StaffLevel, capability: StaffCapability) => AccessScope | null,
): StaffPermissions {
  return {
    barberTimeOffScope: cell(Barber, TimeOff),
    barberHoursScope: cell(Barber, Hours),
    barberClientSearchScope: cell(Barber, ClientSearch),
    barberAnalyticsScope: cell(Barber, Analytics),
    barberTeamProfilesScope: cell(Barber, TeamProfiles),
    barberTeamOfferingsScope: cell(Barber, TeamOfferings),
    barberTeamManageScope: cell(Barber, TeamManage),
    barberAppointmentEditScope: cell(Barber, AppointmentEdit),
    barberAppointmentCancelScope: cell(Barber, AppointmentCancel),
    barberInventoryScope: cell(Barber, Inventory),
    barberRefundsScope: cell(Barber, Refunds),
    receptionistTimeOffScope: cell(Receptionist, TimeOff),
    receptionistHoursScope: cell(Receptionist, Hours),
    receptionistClientSearchScope: cell(Receptionist, ClientSearch),
    receptionistAnalyticsScope: cell(Receptionist, Analytics),
    receptionistTeamProfilesScope: cell(Receptionist, TeamProfiles),
    receptionistTeamOfferingsScope: cell(Receptionist, TeamOfferings),
    receptionistTeamManageScope: cell(Receptionist, TeamManage),
    receptionistAppointmentEditScope: cell(Receptionist, AppointmentEdit),
    receptionistAppointmentCancelScope: cell(Receptionist, AppointmentCancel),
    receptionistInventoryScope: cell(Receptionist, Inventory),
    receptionistRefundsScope: cell(Receptionist, Refunds),
    contentManagerTimeOffScope: cell(ContentManager, TimeOff),
    contentManagerHoursScope: cell(ContentManager, Hours),
    contentManagerClientSearchScope: cell(ContentManager, ClientSearch),
    contentManagerAnalyticsScope: cell(ContentManager, Analytics),
    contentManagerTeamProfilesScope: cell(ContentManager, TeamProfiles),
    contentManagerTeamOfferingsScope: cell(ContentManager, TeamOfferings),
    contentManagerTeamManageScope: cell(ContentManager, TeamManage),
    contentManagerAppointmentEditScope: cell(ContentManager, AppointmentEdit),
    contentManagerAppointmentCancelScope: cell(
      ContentManager,
      AppointmentCancel,
    ),
    contentManagerInventoryScope: cell(ContentManager, Inventory),
    contentManagerRefundsScope: cell(ContentManager, Refunds),
  };
}

/** Every cell following its default — what no document reads as. */
const UNSET: StaffPermissions = cellsOf(() => null);

/** The scopes in the order an editor offers them: nobody, own, everyone. */
const SCOPES: readonly AccessScope[] = [None, Own, All];

/** One group of a level's page: its tag and its capabilities, in the page's order. */
type CapabilityGroupRows = {
  readonly capabilityGroup: CapabilityGroup;
  readonly staffCapabilities: readonly StaffCapability[];
};

/** P2's groups — every capability stands in exactly one (a spec holds it). */
const GROUPS: readonly CapabilityGroupRows[] = [
  {
    capabilityGroup: CapabilityGroup.Schedule,
    staffCapabilities: [TimeOff, Hours],
  },
  {
    capabilityGroup: CapabilityGroup.Clients,
    staffCapabilities: [ClientSearch],
  },
  {
    capabilityGroup: CapabilityGroup.Analytics,
    staffCapabilities: [Analytics],
  },
  {
    capabilityGroup: CapabilityGroup.Team,
    staffCapabilities: [TeamProfiles, TeamOfferings, TeamManage],
  },
  {
    capabilityGroup: CapabilityGroup.Appointments,
    staffCapabilities: [AppointmentEdit, AppointmentCancel],
  },
  {
    capabilityGroup: CapabilityGroup.Counter,
    staffCapabilities: [Inventory, Refunds],
  },
];

/**
 * Whether a cell offers a scope: nobody always; everyone unless the
 * capability needs working the book and the level does not; "own" on the
 * barber level, for a capability a barber can own.
 */
function offers(
  level: StaffLevel,
  capability: StaffCapability,
  accessScope: AccessScope,
): boolean {
  if (accessScope === None) return true;
  // Returns and payment corrections require access to the register.
  if (capability === Refunds && !Roles.mayReconcile([level])) return false;
  if (NEEDS_BOOK[capability] && !Roles.mayBook([level])) return false;
  return accessScope === All || (level === Barber && OWNABLE[capability]);
}

export const StaffPermissions = {
  /** The editable levels, in the editor's order. */
  LEVELS,
  /** Every capability, dictionary order — derived, never a second source. */
  CAPABILITIES: Tag.values(StaffCapability),
  DEFAULT,
  SYSADMIN,
  /** Every cell following its default — no document, or one the owner never changed. */
  UNSET,
  /** The groups (P2, P10): every capability once. */
  GROUPS,

  /**
   * A level's page, group by group: the capabilities whose cell leaves the
   * owner a choice, and no group left without one.
   */
  groupsOf(level: StaffLevel): readonly CapabilityGroupRows[] {
    const out: CapabilityGroupRows[] = [];
    for (const { capabilityGroup, staffCapabilities } of GROUPS) {
      const settable = staffCapabilities.filter((capability) =>
        offers(level, capability, All),
      );
      if (settable.length > 0) {
        out.push({ capabilityGroup, staffCapabilities: settable });
      }
    }
    return out;
  },

  /** What a cell grants when the owner has changed nothing. */
  standardOf(level: StaffLevel, capability: StaffCapability): AccessScope {
    return DEFAULT[level][capability];
  },

  /**
   * The scopes a cell offers, in the editor's order — nobody, own, everyone.
   * Two of them make a switch; three make a choice; nobody alone is a cell
   * the level's page has no row for ({@link StaffPermissions.groupsOf}).
   */
  offered(
    level: StaffLevel,
    capability: StaffCapability,
  ): readonly AccessScope[] {
    return SCOPES.filter((scope) => offers(level, capability, scope));
  },

  /**
   * The capabilities on which a level departs from the standard, in
   * dictionary order — what «Права» counts as a level's changes.
   */
  departuresOf(
    permissions: StaffPermissions,
    level: StaffLevel,
  ): readonly StaffCapability[] {
    return Tag.values(StaffCapability).filter(
      (capability) =>
        (permissions[FIELDS[level][capability]] ??
          DEFAULT[level][capability]) !== DEFAULT[level][capability],
    );
  },

  /** The edge guard for an untrusted level — a wire scalar, a stored role. */
  isLevel(value: unknown): value is StaffLevel {
    return (
      value === Barber || value === Receptionist || value === ContentManager
    );
  },

  /** The root field that holds a level's cell for a capability. */
  fieldOf(
    level: StaffLevel,
    capability: StaffCapability,
  ): keyof StaffPermissions {
    return FIELDS[level][capability];
  },

  offers,

  /**
   * THE READING GUARD (P5) — a stored `settings/staffPermissions` body as
   * cells. It never fails, and `firestore.rules` gives the same answers:
   *
   * - no document, no such field, or `null` → `null`: the cell follows the
   *   default;
   * - a scope the cell offers → that scope;
   * - anything else — an unknown string, a number, a list, "own" where it
   *   is not offered — → `NONE`. A value the system cannot read grants
   *   nothing (O11); falling back to the default would quietly hand back
   *   what an owner had taken away. Only a hand edit can produce one.
   */
  read(raw: unknown): StaffPermissions {
    return cellsOf((level, capability) => {
      const stored = StoredFields.field(raw, FIELDS[level][capability]);
      if (stored === undefined || stored === null) return null;
      return Tag.has(AccessScope, stored) && offers(level, capability, stored)
        ? stored
        : None;
    });
  },

  /** Overlay a private set of cells for this account before evaluating its live roles. */
  forMember(base: StaffPermissions, member: unknown): StaffPermissions {
    if (member === null || member === undefined) return base;
    const cells = StaffPermissions.read(member);
    return cellsOf((level, capability) => {
      const field = FIELDS[level][capability];
      return cells[field] ?? base[field];
    });
  },

  /** How far a capability reaches for one level: the owner's cell, or the default it follows. */
  scopeOf(
    permissions: StaffPermissions,
    level: StaffLevel,
    capability: StaffCapability,
  ): AccessScope {
    return permissions[FIELDS[level][capability]] ?? DEFAULT[level][capability];
  },

  /**
   * The cells after a save: each cell `wanted` names takes its scope and
   * every other stays as it was — and any cell that then equals its
   * default is stored as `null`, so the document holds only what departs
   * from the code (P5), a hand-written redundant value included.
   */
  saved(
    permissions: StaffPermissions,
    wanted: ReadonlyMap<keyof StaffPermissions, AccessScope>,
  ): StaffPermissions {
    return cellsOf((level, capability) => {
      const field = FIELDS[level][capability];
      const scope = wanted.get(field) ?? permissions[field];
      return scope === DEFAULT[level][capability] ? null : scope;
    });
  },
} as const;
