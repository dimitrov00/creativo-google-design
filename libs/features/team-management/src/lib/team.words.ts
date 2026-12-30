import { BarberStatus } from '@creativo/domains/team/components';
import { Role } from '@creativo/domains/identity/components';
import {
  AccessScope,
  CapabilityGroup,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { Tag } from '@creativo/domains/foundation/primitives';

/** `translate(key, params)` in the language the catalogue has loaded. */
export type Translate = (
  key: string,
  params?: Readonly<Record<string, unknown>>,
) => string;

/**
 * Every word the Team screens print (`admin.team.*`, `admin.permissions.*`)
 * beside the words they share with the rest of the app: a role's name is
 * the client card's (`clientCard.roles.role.*`), a capability's row label
 * and its group are the staff vocabulary's (`staff.permissions.*`).
 */
export type TeamWords = {
  readonly ledeAll: string;
  readonly ledeRecords: string;
  readonly groupBarbers: string;
  readonly groupOthers: string;
  readonly groupDeparted: string;
  /** How a barber record stands, by its lifecycle tag. */
  readonly standing: ReadonlyMap<BarberStatus, string>;
  /** «Напусна на 31 дек.» */
  readonly departedOn: (date: string) => string;
  /** «3 от 5» — a record's progress through what it needs. */
  readonly setup: (done: number, needed: number) => string;
  /** «Последен ден: 31 дек.» */
  readonly lastDay: (date: string) => string;
  readonly noAccount: string;
  /** «Достъпът не е спрян» — a leaver's row whose account still has its sessions. */
  readonly sessionsOwed: string;
  /** «Още е администратор» — a leaver's row whose account kept its roles. */
  readonly accessKept: string;
  /** «Профилът на Георги запази достъпа си» */
  readonly keptTitle: (name: string) => string;
  readonly keptBody: string;
  /** «Роли» */
  readonly keptAction: string;
  /** «Последният ден на Георги е пт, 20.11» — a reminder's title. */
  readonly reminderTitle: (name: string, date: string) => string;
  /** «Днес е последният ден на Георги» */
  readonly reminderToday: (name: string) => string;
  readonly reminderBody: string;
  /** «Удължи» */
  readonly reminderExtend: string;
  /** «Достъпът на Георги не е спрян» */
  readonly owingTitle: (name: string) => string;
  readonly owingBody: string;
  /** «Опитай пак» */
  readonly owingRetry: string;
  /** A role's name; a role with no word here is not printed. */
  readonly roles: ReadonlyMap<Role, string>;

  readonly standard: string;
  /** «1 промяна · 3 промени» */
  readonly changes: (count: number) => string;
  /** «4 души» — for nobody, one person, several. */
  readonly applies: (count: number) => string;
  readonly adminTitle: string;
  readonly adminLine: string;
  readonly scopes: ReadonlyMap<AccessScope, string>;
  readonly policyYes: string;
  readonly policyUnchanged: string;
  readonly policyMixed: string;
  readonly policyDefaultValue: string;
  readonly policyFixed: string;
  readonly policyFollow: string;
  readonly policyPin: string;
  readonly policyMissing: string;
  readonly switchOn: string;
  readonly switchOff: string;
  /** «Стандартно: Само своите» */
  readonly standardWas: (scope: string) => string;
  readonly capabilities: ReadonlyMap<StaffCapability, string>;
  readonly capabilityGroups: ReadonlyMap<CapabilityGroup, string>;
};

/** The roles a Team row may name, in the order it names them. */
const NAMED_ROLES: readonly Role[] = [
  Role.Admin,
  Role.Barber,
  Role.Receptionist,
  Role.ContentManager,
  Role.Sysadmin,
];

/** The Team screens' words in one language. */
export function teamWordsOf(translate: Translate): TeamWords {
  return {
    ledeAll: translate('admin.team.ledeAll'),
    ledeRecords: translate('admin.team.ledeRecords'),
    groupBarbers: translate('admin.team.groups.barbers'),
    groupOthers: translate('admin.team.groups.others'),
    groupDeparted: translate('admin.team.groups.departed'),
    standing: new Map(
      Tag.values(BarberStatus).map((barberStatus) => [
        barberStatus,
        translate(`admin.team.status.${barberStatus}`),
      ]),
    ),
    departedOn: (date) => translate('admin.team.status.departedOn', { date }),
    setup: (done, needed) => translate('admin.team.setup', { done, needed }),
    lastDay: (date) => translate('admin.team.note.LAST_DAY_SET', { date }),
    noAccount: translate('admin.team.note.NO_ACCOUNT'),
    sessionsOwed: translate('admin.team.note.SESSIONS_OWED'),
    accessKept: translate('admin.team.note.ACCESS_KEPT'),
    keptTitle: (name) => translate('admin.team.kept.title', { name }),
    keptBody: translate('admin.team.kept.body'),
    keptAction: translate('admin.team.kept.action'),
    reminderTitle: (name, date) =>
      translate('admin.team.reminder.title', { name, date }),
    reminderToday: (name) => translate('admin.team.reminder.today', { name }),
    reminderBody: translate('admin.team.reminder.body'),
    reminderExtend: translate('admin.team.reminder.extend'),
    owingTitle: (name) => translate('admin.team.owing.title', { name }),
    owingBody: translate('admin.team.owing.body'),
    owingRetry: translate('admin.team.owing.retry'),
    roles: new Map(
      NAMED_ROLES.map((role) => [
        role,
        role === Role.Sysadmin
          ? translate('admin.team.roles.sysadmin')
          : translate(`clientCard.roles.role.${role}`),
      ]),
    ),

    standard: translate('admin.permissions.standard'),
    changes: (count) =>
      count === 1
        ? translate('admin.permissions.changesOne')
        : translate('admin.permissions.changesMany', { count }),
    applies: (count) =>
      count === 0
        ? translate('admin.permissions.appliesNone')
        : count === 1
          ? translate('admin.permissions.appliesOne')
          : translate('admin.permissions.appliesMany', { count }),
    adminTitle: translate('admin.permissions.adminTitle'),
    adminLine: translate('admin.permissions.adminLine'),
    scopes: new Map(
      Tag.values(AccessScope).map((scope) => [
        scope,
        translate(`admin.permissions.scope.${scope}`),
      ]),
    ),
    policyYes: translate('admin.policy.yes'),
    policyUnchanged: translate('admin.policy.unchanged'),
    policyMixed: translate('admin.policy.mixed'),
    policyDefaultValue: translate('admin.policy.defaultValue'),
    policyFixed: translate('admin.policy.fixed'),
    policyFollow: translate('admin.policy.follow'),
    policyPin: translate('admin.policy.pin'),
    policyMissing: translate('admin.policy.missing'),
    switchOn: translate('admin.permissions.switchOn'),
    switchOff: translate('admin.permissions.switchOff'),
    standardWas: (scope) =>
      translate('admin.permissions.standardWas', { scope }),
    capabilities: new Map(
      Tag.values(StaffCapability).map((capability) => [
        capability,
        translate(`staff.permissions.capabilities.${capability}`),
      ]),
    ),
    capabilityGroups: new Map(
      Tag.values(CapabilityGroup).map((group) => [
        group,
        translate(`staff.permissions.groups.${group}`),
      ]),
    ),
  };
}
