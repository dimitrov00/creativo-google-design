import type { Observable } from 'rxjs';
import type {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Role } from '@creativo/domains/identity/components';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';

/**
 * The accounts context's ports (blueprint §4.1, §4.2) over `users/{uid}` —
 * the flat `User` straight from `snap.data()` (§9 D19), no mapper and
 * no search-result view model. The reads answer the STORED body, a
 * `PROVISIONED` stub included: whether a stub counts as "no profile" is the
 * consumer's call (`Registration.isRegistered`), never the adapter's.
 * Beside the account search sits the search over the client records
 * (`customers`, OR-26), answered as stored too.
 *
 * Profile WRITES are the server's alone (Phase 4a 4A-3 (2)): the
 * `updateProfile` callable runs `ProfileEditSystem.decide` inside its own
 * transaction, and `users/{uid}` refuses every client update. Changing an
 * email requires a separate two-inbox proof in the local emulator.
 */

/**
 * The staff client search — `searchPrefixes array-contains prefix`,
 * `orderBy searchName`, at most `limit` (index #8). `prefix` is already
 * normalised by the caller (`SearchFieldsSystem.normalizeQuery`: a
 * lower-cased name token, or phone digits).
 */
export type SearchUsers = (
  prefix: string,
  limit: number,
) => Promise<Result<readonly User[], RepositoryError>>;

/**
 * The staff client search over the shop's client RECORDS (OR-26) —
 * `customers` where `searchPrefixes array-contains prefix`, `orderBy
 * searchName`, at most `limit` (its composite index declared with the
 * adapter). The same normalised `prefix` as {@link SearchUsers}: the client
 * book merges both answers through `ClientQuerySystem`'s ranking, so a
 * walk-in the desk entered — a record with no account — is found again.
 */
export type SearchCustomers = (
  prefix: string,
  limit: number,
) => Promise<Result<readonly Customer[], RepositoryError>>;

/** Where a page of the client list ended: the next one reads strictly after it. */
export type CustomerListCursor = {
  readonly searchName: string;
  /** Two clients may share a name: the record's id settles which came first. */
  readonly customerId: CustomerId;
};

/** One page of the client list, by name, and where the next starts. */
export type CustomerListPage = {
  readonly customers: readonly Customer[];
  /** `null` when nobody is left. A page may come out short and still have a next one. */
  readonly nextAfter: CustomerListCursor | null;
};

/**
 * The shop's clients in name order (the client list, owner ruling
 * 2026-12-25) — `customers` where `searchName > ''`, `orderBy searchName`,
 * then the document id, a page at a time. An erased record's `searchName`
 * is empty, so the query itself leaves it out. The list is what
 * `CLIENT_SEARCH` opens: the rules refuse it to whoever is without.
 */
export type PageCustomers = (
  after: CustomerListCursor | null,
  limit: number,
) => Promise<Result<CustomerListPage, RepositoryError>>;

/**
 * `users/{uid}`, live — `null` while the document is absent (before the
 * account's first sign-in creates the stub); the stub itself as stored.
 */
export type ObserveProfile = (
  userId: UserId,
) => Observable<Result<User | null, RepositoryError>>;

/**
 * `users/{uid}`, one read — `null` only when absent; a `PROVISIONED` stub
 * answers as stored (the consumer maps `!Registration.isRegistered(user)`
 * to "no profile" at its call site).
 */
export type LoadProfile = (
  userId: UserId,
) => Promise<Result<User | null, RepositoryError>>;

/**
 * The STORED roles of `users/{uid}` — the server's second check behind a
 * token claim (`run-backfill.ts:715-728` re-reads them for `sysadmin`), and
 * the `loadCallerRoles` read of `transitionAppointment`, `updateProfile`
 * and the impersonation pipelines (§4.1). `[]` for an unknown uid.
 */
export type LoadCallerRoles = (
  userId: UserId,
) => Promise<Result<readonly Role[], RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** An account's own profile, live (web). */
export type ProfileStreamPorts = {
  readonly observeProfile: ObserveProfile;
};

/**
 * One account's stored profile, read once — the web's half of
 * `PROFILE_PORTS` and the functions' `firestoreUserPorts` (the staff
 * analytics caller read).
 */
export type ProfileLoadPorts = {
  readonly loadProfile: LoadProfile;
};

/** An account's own profile — live and once (web, `PROFILE_PORTS`). */
export type ProfilePorts = ProfileStreamPorts & ProfileLoadPorts;

/** The staff client search (web, `USER_SEARCH_PORTS`). */
export type UserSearchPorts = {
  readonly searchUsers: SearchUsers;
};

/** The staff client search over the client records (web, its own token). */
export type CustomerSearchPorts = {
  readonly searchCustomers: SearchCustomers;
};

/** The client list, a page at a time (web, `CUSTOMER_LIST_PORTS`). */
export type CustomerListPorts = {
  readonly pageCustomers: PageCustomers;
};

/** The stored roles behind a token claim (server). */
export type CallerRolesPorts = {
  readonly loadCallerRoles: LoadCallerRoles;
};

/** The accounts context's whole port suite — an intersection of its bundles. */
export type AccountsPorts = ProfilePorts &
  UserSearchPorts &
  CustomerSearchPorts &
  CustomerListPorts &
  CallerRolesPorts;
