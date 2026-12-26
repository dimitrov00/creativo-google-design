import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { E164 } from '@creativo/domains/foundation/components';
import type { Customer } from '@creativo/domains/customers/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import {
  DraftPersonKey,
  type Result,
} from '@creativo/domains/foundation/primitives';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import type { VisitEditorClientOption } from './staff-visit-editor';

/**
 * THE INDEX'S ANSWERS AS THE ADD-CLIENT PAGE'S PEOPLE (OR-26). Each key the
 * omnibox asks (`clientLookupKeys`) goes to two indexes at once: the
 * accounts (`users`, index #8) and the shop's client RECORDS (`customers`),
 * where a walk-in the desk entered lives with no account behind it. Both
 * answers become people the page ranks with everything else it holds —
 * the sections and the book — through the one ranking it already has
 * (`rankClients`, `ClientQuerySystem.rank`): no second ranking here, and no
 * order but the answers' own.
 *
 * ONE PERSON, ONE ROW. An account is keyed by its uid, so the record of an
 * account (`userId` set) is that account's row: the account's own answer
 * speaks first — the profile is the truth about a name, a number and a
 * mail — and a record speaks only for an account no account answer named.
 * A walk-in record (`userId` null) is keyed by its OWN id, never by its
 * name: two «Иван»s the desk entered are two people, each with their
 * number, and the row says it has no profile (`noAccount`, «Без профил»).
 */

/** What one key's two questions answered; `null` for a key nobody asked. */
export type ClientSearchAnswer = {
  readonly accounts: Result<readonly User[], RepositoryError>;
  readonly records: Result<readonly Customer[], RepositoryError>;
} | null;

/** An account's printed name: as written, else the index's own key. */
function accountLabel(user: User): string {
  const written = Profile.fullName(user);
  return written.length > 0 ? written : (user.searchName ?? '');
}

/** A number as the profile prints it — «+359 88 765 4321», not the E.164. */
function printed(phone: E164 | null): string | null {
  return phone === null ? null : PhoneSystem.formatInternational(phone);
}

/** A person the account index found — by their uid, read off the account. */
export function accountOption(user: User): VisitEditorClientOption {
  return {
    id: DraftPersonKey.account(user.id),
    label: accountLabel(user),
    phone: printed(user.phone),
    phoneHref: user.phone,
    meta: user.email,
    email: user.email,
  };
}

/**
 * A person the record index found: an account's record as that account
 * (the name and the contact the shop holds for it), a walk-in's as a guest
 * keyed by the record — `guest-<customerId>`, a key no typed label and no
 * minted person can spell — marked as having no profile. Picked, the
 * walk-in rides the save as a guest with this name, number and mail, and
 * the server finds the same record again by them (`CustomerId.forWalkIn`).
 * The record's id rides beside the key as its own field (`customerId`,
 * S-RU-15), an account's and a walk-in's alike — what their card reads the
 * record by (S-WS-F).
 */
export function recordOption(customer: Customer): VisitEditorClientOption {
  const facts = {
    label: customer.displayName,
    phone: printed(customer.phone),
    phoneHref: customer.phone,
    meta: customer.email,
    email: customer.email,
    customerId: customer.id,
  };
  return customer.userId === null
    ? {
        id: DraftPersonKey.guest(customer.id),
        ...facts,
        noAccount: true,
      }
    : {
        id: DraftPersonKey.account(customer.userId),
        ...facts,
      };
}

/**
 * Every key's answers as one list of people: the accounts of every key
 * first, then the records — each person once, the first answer that named
 * them kept, wearing the record's id once a record answered for them. A refused answer (the index unreachable, a chunk that did not
 * load) adds nobody; the other index's answer still stands.
 */
export function clientSearchOptions(
  answers: readonly ClientSearchAnswer[],
): readonly VisitEditorClientOption[] {
  const people = new Map<DraftPersonKey, VisitEditorClientOption>();
  const add = (option: VisitEditorClientOption): void => {
    const known = people.get(option.id);
    if (known === undefined) people.set(option.id, option);
    else if ((known.customerId ?? null) === null && option.customerId) {
      people.set(option.id, { ...known, customerId: option.customerId });
    }
  };
  for (const answer of answers) {
    if (answer === null || !answer.accounts.ok) continue;
    for (const user of answer.accounts.value) add(accountOption(user));
  }
  for (const answer of answers) {
    if (answer === null || !answer.records.ok) continue;
    for (const customer of answer.records.value) add(recordOption(customer));
  }
  return [...people.values()];
}
