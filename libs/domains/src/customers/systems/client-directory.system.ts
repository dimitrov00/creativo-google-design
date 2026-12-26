import type { NextVisit } from '@creativo/domains/customers/components';
import {
  type ShopNow,
  WallTime,
} from '@creativo/domains/foundation/components';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  ClientQuerySystem,
  type ParsedClientQuery,
  type RankableClient,
} from './client-query.system';
import { VisitListSystem } from './visit-list.system';

/** The next visit's own start, as the projection stored it. */
type NextVisitStart = Pick<
  NextVisit,
  'nextVisitLocalDate' | 'nextVisitStartMinutes'
>;

/**
 * THE CLIENT LIST (owner ruling 2026-12-25): what the page of all clients
 * decides about its rows. Who is on it and in which order is the read's
 * (`PageCustomers`: everyone with a record and a name, by name).
 */
export const ClientDirectorySystem = {
  /**
   * The record is on the list: it has a name to be filed under. An erased
   * record's is empty (`ClientPrivacySystem`), so an address that still
   * names one opens nobody.
   */
  isListed(customer: Pick<Customer, 'searchName'>): boolean {
    return customer.searchName.length > 0;
  },

  /**
   * The records a search answers, best first: the index matches ONE word or
   * number (`ClientQuerySystem.lookupKeys`), so the rest of what was typed
   * is matched here, by the ranking the add-client page uses. A record
   * answered twice — a number has more than one lookup form — is listed
   * once, where it was first seen.
   */
  matches(
    found: readonly Customer[],
    parsed: ParsedClientQuery,
    callingCode: string,
  ): readonly Customer[] {
    const seen = new Set<string>();
    const pool: Customer[] = [];
    const rankable: RankableClient[] = [];
    for (let i = 0; i < found.length; i++) {
      const customer = found[i] as Customer;
      if (seen.has(customer.id)) continue;
      seen.add(customer.id);
      pool.push(customer);
      rankable.push({
        label: customer.displayName,
        phone: customer.phone,
        email: customer.email,
      });
    }
    const hits = ClientQuerySystem.rank(rankable, parsed, callingCode);
    const out: Customer[] = [];
    for (let i = 0; i < hits.length; i++) {
      out.push(pool[(hits[i] as { readonly index: number }).index] as Customer);
    }
    return out;
  },

  /**
   * The next visit's start, or `null` when there is none ahead. The stored
   * figures are as old as their last projection, so a visit that has begun
   * since (`VisitListSystem.hasStarted`) is no longer the next one.
   */
  nextVisitAhead(stats: NextVisitStart, now: ShopNow): WallTime | null {
    const { nextVisitLocalDate, nextVisitStartMinutes } = stats;
    if (nextVisitLocalDate === null || nextVisitStartMinutes === null) {
      return null;
    }
    const start = WallTime.of(nextVisitLocalDate, nextVisitStartMinutes);
    return VisitListSystem.hasStarted(start, now) ? null : start;
  },
} as const;
