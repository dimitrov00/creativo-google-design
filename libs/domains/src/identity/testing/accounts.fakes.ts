import type { Role } from '@creativo/domains/identity/components';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  CallerRolesPorts,
  CustomerListPorts,
  CustomerSearchPorts,
  ProfileLoadPorts,
  ProfilePorts,
  UserSearchPorts,
} from '@creativo/domains/identity/ports';
import { PagingSystem } from '@creativo/domains/foundation/systems';
import { byString, stream } from '@creativo/domains/contracts/testing';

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

/**
 * The client list (`CUSTOMER_LIST_PORTS`): the records with a name to be
 * filed under, by `searchName` then id, a page at a time — the adapter's
 * query. An erased record's `searchName` is empty, so it is not listed.
 */
export function memoryCustomerListPorts(
  customers: readonly Customer[],
): CustomerListPorts {
  return {
    pageCustomers: async (after, limit) => {
      const size = PagingSystem.pageSizeOf(limit);
      const read = customers
        .filter((entry) => entry.searchName > '')
        .sort(
          (a, b) =>
            byString(a.searchName, b.searchName) || byString(a.id, b.id),
        )
        .filter(
          (entry) =>
            after === null ||
            entry.searchName > after.searchName ||
            (entry.searchName === after.searchName &&
              entry.id > after.customerId),
        );
      const page = read.slice(0, size);
      const last = page.at(-1);
      return Result.ok({
        customers: page,
        nextAfter:
          last !== undefined && read.length > size
            ? { searchName: last.searchName, customerId: last.id }
            : null,
      });
    },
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
