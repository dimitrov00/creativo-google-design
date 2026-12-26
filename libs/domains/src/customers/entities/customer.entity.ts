import type {
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import type { Email, E164 } from '@creativo/domains/foundation/components';
import type { ErasureLifecycle } from '@creativo/domains/governance/components';
import type { WriteProvenance } from '@creativo/domains/contracts/components';
import type {
  CustomerId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * `customers/{customerId}` — the shop's record of a person it serves (D29,
 * flatten-spec §5): whether or not that person has an account. `CustomerId`
 * (this record) and `UserId` (the auth account) are never the same value
 * and never assignable to each other; a customer MAY reference an account
 * through the explicit nullable `userId`, written at the boundary — never a
 * value derived from the `CustomerId` text, never the other way round.
 *
 * An account holder's record has the deterministic id
 * `CustomerId.forUser(uid, hash)`; a walk-in's
 * `CustomerId.forWalkIn(contactKey, keyedHash)` (OR-26, under the server's
 * key — the contact is personal data). Contact
 * here is the SHOP's copy; the account's sign-in contact stays on
 * `users/{uid}` (OQ-5). The document body is this type
 * minus `id`.
 *
 * Created by `CustomerRecordSystem.createsFor` in exactly two
 * transactions — a first booking or edit seating the account
 * (`FIRST_BOOKING`, booking flip (1)) and `completeRegistration`
 * (`REGISTRATION`, identity flip (2)) — and by
 * `CustomerRecordSystem.walkInCreates` (`STAFF_WALK_IN`, OR-26) in the staff
 * commit and edit, each only when its read found the record absent; the dev
 * seed writes `SEED` records. An account's record follows the account:
 * `completeRegistration` and `updateProfile` replace its name and contact in
 * their own transaction (`CustomerRecordSystem.accountSync`, owner ruling
 * 2026-12-25 — it replaces OQ-5's «never synchronised»).
 *
 * The record's identity slice — every plain 1-to-1 field of the archetype
 * {@link Customer} but its write provenance.
 */
export type CustomerMeta = {
  readonly id: CustomerId;
  /** The account this person signs in with; `null` for a walk-in the shop entered. */
  readonly userId: UserId | null;
  /** The name the shop calls them — the account's full name, or what the desk typed for a walk-in. */
  readonly displayName: string;
  readonly phone: E164 | null;
  readonly email: Email | null;
  /** Lower-cased display name + prefixes, as on users (`SearchFieldsSystem`). */
  readonly searchName: string;
  readonly searchPrefixes: readonly string[];
  readonly createdAtUtcMs: UtcEpochMs;
  readonly customerOrigin: CustomerOrigin;
};

/**
 * The archetype (Law 6): the record's fields, the operation id of the last
 * booking-verb, registration or privacy callable that wrote it
 * (`WriteProvenance`, WS-4.3 — RU-29), where it stands with respect to
 * a data-subject erasure (`ErasureLifecycle` — `erasureStatus`, REQUIRED on
 * every body: every writer creates `NONE`, and every writer that would seat
 * or re-create the record reads it, audit-hardening Phase 3 WS-D, P3-L-18),
 * and whether the person lets the shop show photos of their visits
 * (`CustomerPhotoConsent` — `photoConsent`, REQUIRED on every body too:
 * every writer creates `NOT_GIVEN`; only `setPhotoConsent` changes it).
 * An erased record keeps its id, `userId`, `createdAtUtcMs` and
 * `customerOrigin` (visits and balances reference it); its name is the
 * language-neutral marker and its contact `null`. The document body is this
 * type minus `id`.
 */
export type Customer = CustomerMeta &
  WriteProvenance &
  ErasureLifecycle &
  CustomerPhotoConsent;
