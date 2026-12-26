import type { Customer } from '@creativo/domains/customers/entities';
import { DraftPersonKey } from '@creativo/domains/foundation/primitives';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import type {
  ClientCardCatalog,
  ClientCardContext,
  ClientCardSubject,
  ClientCardViewer,
} from './client-card.contracts';

/**
 * A client RECORD as the card's person: an account's under its uid, a
 * walk-in's under the record's own id — the keys the visit's client search
 * gives them (`recordOption`), so one person is one card wherever it opens.
 */
export function clientCardSubjectOf(customer: Customer): ClientCardSubject {
  return {
    id:
      customer.userId === null
        ? DraftPersonKey.guest(customer.id)
        : DraftPersonKey.account(customer.userId),
    userId: customer.userId,
    customerId: customer.id,
    label: customer.displayName,
    phone:
      customer.phone === null
        ? null
        : PhoneSystem.formatInternational(customer.phone),
    phoneHref: customer.phone,
    email: customer.email,
    avatarSrc: null,
  };
}

/**
 * The card with NO VISIT behind it: opened from the client list. Nothing on
 * it can be written to a visit, which is what `gone` says — no «Повтори»,
 * no reward to use, nothing counted «с това посещение» — and there is no
 * visit to take the person off, which is what `pinned` says.
 */
export function clientCardWithoutVisit(
  viewer: ClientCardViewer | null,
  catalog: ClientCardCatalog,
): ClientCardContext {
  return {
    appointmentId: null,
    viewer,
    isOwner: false,
    settled: true,
    gone: true,
    pinned: true,
    partyOfOne: true,
    start: null,
    legs: [],
    locationId: null,
    grants: [],
    grantsOnBill: [],
    catalog,
  };
}
