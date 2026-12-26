import { Principal, Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import type { User } from '@creativo/domains/identity/entities';
import { AccessScope } from '@creativo/domains/team/primitives';
import { UserId } from '@creativo/domains/foundation/primitives';
import { ANALYTICS_FIXTURE_USERS } from '@creativo/domains/analytics/testing';
import {
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { PermissionPreset, Persona } from './frame-settings';
import { onShowcaseDay } from './showcase-clock';

/**
 * THE PEOPLE OF THE SHOP — one per persona the screens can be seen as. The
 * staff are the analytics fixture month's own (Ivan the barber, the owner),
 * so the schedule, the figures and the team all agree about who works here;
 * the client is Petar, one of that month's clients, with a cut behind him
 * and a follow-up booked. Their accounts' dates are on the showcase's day,
 * as the shop's are (`showcase-clock.ts`).
 */
export type ShopPerson = {
  /** Who the session says is signed in. */
  readonly principal: Principal;
  /** The person's stored account; `null` for the visitor. */
  readonly user: User | null;
};

const CLIENT_ID = UserId.of('u-petar');
const ONBOARDING_ID = UserId.of('u-new');
const DESK_ID = UserId.of('u-desk');
const EDITOR_ID = UserId.of('u-editor');
const SUPPORT_ID = UserId.of('u-support');

const staffUser = (id: UserId, first: string, last: string, roles: Role[]) =>
  registeredUserFixture({ id, firstName: first, lastName: last, roles });

const OWNER = {
  ...ANALYTICS_FIXTURE_USERS.admin,
  firstName: 'Dimitar',
  lastName: 'Georgiev',
};
const BARBER = {
  ...ANALYTICS_FIXTURE_USERS.ivan,
  firstName: 'Ivan',
  lastName: 'Petrov',
};

export const PEOPLE = onShowcaseDay<Readonly<Record<Persona, ShopPerson>>>({
  [Persona.Visitor]: {
    principal: principalFixture.anonymous(),
    user: null,
  },
  [Persona.Onboarding]: {
    principal: principalFixture.onboarding(ONBOARDING_ID),
    user: null,
  },
  [Persona.Client]: {
    principal: principalFixture.client(CLIENT_ID),
    user: registeredUserFixture({
      id: CLIENT_ID,
      firstName: 'Petar',
      lastName: 'Ivanov',
    }),
  },
  [Persona.Barber]: {
    principal: principalFixture.staff(BARBER.id, [Role.Barber]),
    user: BARBER,
  },
  [Persona.Receptionist]: {
    principal: principalFixture.staff(DESK_ID, [Role.Receptionist]),
    user: staffUser(DESK_ID, 'Elena', 'Koleva', [Role.Receptionist]),
  },
  [Persona.ContentManager]: {
    principal: principalFixture.staff(EDITOR_ID, [Role.ContentManager]),
    user: staffUser(EDITOR_ID, 'Nina', 'Stoyanova', [Role.ContentManager]),
  },
  [Persona.Owner]: {
    principal: principalFixture.staff(OWNER.id, [Role.Admin]),
    user: OWNER,
  },
  [Persona.Support]: {
    principal: principalFixture.staff(SUPPORT_ID, [Role.Sysadmin]),
    user: staffUser(SUPPORT_ID, 'Support', 'Creativo', [Role.Sysadmin]),
  },
});

/** Every stored account the shop holds: the people above who have one. */
export function storedUsers(): readonly User[] {
  return Object.values(PEOPLE).flatMap((person) =>
    person.user === null ? [] : [person.user],
  );
}

/** The owner's cells for each preset: unset, every cell at its widest, every cell refused. */
export function permissionsOf(preset: PermissionPreset): StaffPermissions {
  if (preset === PermissionPreset.Default) return StaffPermissions.UNSET;
  const cells: Record<string, AccessScope | null> = {
    ...StaffPermissions.UNSET,
  };
  for (const level of StaffPermissions.LEVELS) {
    for (const capability of StaffPermissions.CAPABILITIES) {
      const offered = StaffPermissions.offered(level, capability);
      cells[StaffPermissions.fieldOf(level, capability)] =
        preset === PermissionPreset.Withheld
          ? AccessScope.None
          : (offered[offered.length - 1] ?? AccessScope.None);
    }
  }
  return cells as StaffPermissions;
}
