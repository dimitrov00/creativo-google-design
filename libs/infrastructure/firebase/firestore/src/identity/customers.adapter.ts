import {
  type Firestore,
  collection,
  doc,
  documentId,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from 'firebase/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type {
  CustomerListPorts,
  CustomerReadPorts,
  CustomerSearchPorts,
} from '@creativo/domains/identity/ports';
import { PagingSystem } from '@creativo/domains/foundation/systems';
import {
  admitted,
  keepAdmitted,
  ListAdmission,
  type ReadGuard,
  readDoc,
  readQuery,
  readRawQuery,
} from '../internal/observe';

/**
 * `customers/*`, read side (D29, flip 1, plan §3.4) — the client RECORD of
 * an account. The browser holds no hash to derive `CustomerId.forUser`, so
 * it asks by the link field instead: `userId ==`, `limit 1`, on the
 * automatic single-field index (flatten-spec §5.5). `null` while the
 * account has no record yet (the booking pipeline creates it on the first
 * booking, `FIRST_BOOKING`). The web never writes a customer in this flip.
 *
 * Built with a {@link ReadGuard} (the composition root's `guardedReads`),
 * the one row answers the SINGLE rule (edge hardening D-3): the query reads
 * raw (`readRawQuery`), and a malformed record answers
 * `REPOSITORY_MALFORMED` (reported) — never read as "no record yet", which
 * the client card would offer to create over it. The guard is REQUIRED
 * (OR-33, DEP-F24): a bare `customerPorts(db)` does not type-check.
 *
 * `loadCustomer` reads ONE record by its id (`customers/{id}`, the staff
 * read `worksTheBook()` admits) — the card of a walk-in with no account
 * (S-WS-F): the same guard, the same SINGLE rule (a malformed record
 * answers `REPOSITORY_MALFORMED`, reported), `null` when absent.
 */
export const customerPorts = (
  db: Firestore,
  guard: ReadGuard,
): CustomerReadPorts => ({
  loadCustomerForUser: async (userId) => {
    const found = await readRawQuery(
      query(
        collection(db, Collections.Customers),
        where('userId', '==', userId),
        limit(1),
      ),
      Collections.Customers,
    );
    return found.ok
      ? admitted<Customer>(found.value[0] ?? null, Collections.Customers, guard)
      : found;
  },
  loadCustomer: (customerId) =>
    readDoc<Customer>(doc(db, Collections.Customers, customerId), guard),
});

/**
 * The staff client search over the client RECORDS (OR-26) — `customers`
 * where `searchPrefixes array-contains prefix`, `orderBy searchName`, at
 * most `limit` (the composite index `customers (searchPrefixes CONTAINS,
 * searchName ASC)` in `firestore.indexes.json`, deployed before the web).
 * `prefix` is already normalised (`SearchFieldsSystem.normalizeQuery`), as
 * for the account search (`userSearchPorts`), whose answers the client book
 * merges these with — so a walk-in the desk entered, a record with no
 * account (`userId: null`), is found again.
 *
 * Built with a {@link ReadGuard} — REQUIRED (OR-33, DEP-F24) — the rows
 * answer the LIST rule (edge hardening D-3): a malformed record is dropped
 * and reported, the rest answered — one bad record never blanks a search.
 */
export const customerSearchPorts = (
  db: Firestore,
  guard: ReadGuard,
): CustomerSearchPorts => ({
  searchCustomers: (prefix, count) =>
    readQuery<Customer>(
      query(
        collection(db, Collections.Customers),
        where('searchPrefixes', 'array-contains', prefix),
        orderBy('searchName'),
        limit(count),
      ),
      Collections.Customers,
      guard,
    ),
});

/**
 * THE CLIENT LIST (owner ruling 2026-12-25) — `customers` where
 * `searchName > ''`, `orderBy searchName`, then the document id: one root
 * key and its own tie-break, so the automatic single-field index answers it.
 * The range is what leaves an erased record out (its `searchName` is empty)
 * and the document id is what parts two clients of one name at a page's end.
 * `firestore.rules` lets it through for whoever `CLIENT_SEARCH` is given.
 *
 * `size + 1` rows are read to know whether anyone is left. They are read RAW
 * and cut before the {@link ReadGuard} — REQUIRED (OR-33) — admits them, so
 * a malformed record shortens its page and never ends the list early. The
 * systemic rule judges the first page only: a later page that drops every
 * row answers an empty one, its cursor kept.
 */
export const customerListPorts = (
  db: Firestore,
  guard: ReadGuard,
): CustomerListPorts => ({
  pageCustomers: async (after, max) => {
    const size = PagingSystem.pageSizeOf(max);
    const read = await readRawQuery(
      query(
        collection(db, Collections.Customers),
        where('searchName', '>', ''),
        orderBy('searchName'),
        orderBy(documentId()),
        ...(after === null
          ? []
          : [startAfter(after.searchName, after.customerId)]),
        limit(size + 1),
      ),
      Collections.Customers,
    );
    if (!read.ok) return read;
    const rows = read.value.slice(0, size);
    const last = rows.at(-1) as Customer | undefined;
    const page = keepAdmitted<Customer>(
      rows,
      Collections.Customers,
      guard,
      null,
      after === null ? ListAdmission.DropMalformed : ListAdmission.DropOnly,
    );
    return page.ok
      ? Result.ok({
          customers: page.value,
          nextAfter:
            last !== undefined && read.value.length > size
              ? { searchName: last.searchName, customerId: last.id }
              : null,
        })
      : page;
  },
});
