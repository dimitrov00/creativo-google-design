import type { Role } from '@core/components';
import { Result, type UserId } from '@core/primitives';
import type { Customer, User } from '@core/entities';
import type {
  CallerRolesPorts,
  CustomerSearchPorts,
  ProfileLoadPorts,
  ProfilePorts,
  UserSearchPorts,
} from '@core/ports';
import { byString, stream } from './fake-helpers';

/**
 * `PROFILE_PORTS` — `users/{uid}` in `users`. `observeProfile`/`loadProfile`
 * answer the entry AS STORED — a `PROVISIONED` stub included, as the
 * adapter does (the consumer judges), `null` only when absent. Profile
 * writes are the `updateProfile` callable's (Phase 4a 4A-3 (2)).
 */
export function memoryProfilePorts(users: Map<UserId, User>): ProfilePorts {
  return {
    observeProfile: (userId) => stream(() => users.get(userId) ?? null),
    loadProfile: async (userId) => Result.ok(users.get(userId) ?? null),
  };
}

/** `ProfileLoadPorts` — `users/{uid}` as stored, `null` when absent. */
export function memoryProfileLoadPorts(
  users: readonly User[],
): ProfileLoadPorts {
  return {
    loadProfile: async (userId: UserId) =>
      Result.ok(users.find((user) => user.id === userId) ?? null),
  };
}

/**
 * `USER_SEARCH_PORTS` — the staff client search over `users`: every user
 * whose `searchPrefixes` contains the (already normalised) prefix, by
 * `searchName` (ties by id), at most `limit` — index #8's query.
 */
export function memoryUserSearchPorts(users: readonly User[]): UserSearchPorts {
  return {
    searchUsers: async (prefix, limit) =>
      Result.ok(
        users
          .filter((entry) => entry.searchPrefixes.includes(prefix))
          .sort(
            (a, b) =>
              byString(a.searchName ?? '', b.searchName ?? '') ||
              byString(a.id, b.id),
          )
          .slice(0, limit),
      ),
  };
}

/**
 * The staff client search over the client records (OR-26): every customer
 * whose `searchPrefixes` contains the (already normalised) prefix, by
 * `searchName` (ties by id), at most `limit` — the adapter's query.
 */
export function memoryCustomerSearchPorts(
  customers: readonly Customer[],
): CustomerSearchPorts {
  return {
    searchCustomers: async (prefix, limit) =>
      Result.ok(
        customers
          .filter((entry) => entry.searchPrefixes.includes(prefix))
          .sort(
            (a, b) =>
              byString(a.searchName, b.searchName) || byString(a.id, b.id),
          )
          .slice(0, limit),
      ),
  };
}

/** `CallerRolesPorts` — each uid's STORED roles; `[]` for an unknown uid, as the port says. */
export function memoryCallerRolesPorts(
  roles: ReadonlyMap<UserId, readonly Role[]>,
): CallerRolesPorts {
  return {
    loadCallerRoles: async (userId) => Result.ok(roles.get(userId) ?? []),
  };
}
