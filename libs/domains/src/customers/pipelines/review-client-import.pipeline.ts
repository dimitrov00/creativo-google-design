import {
  CustomerPhotoConsent,
  type ClientImportCall,
} from '@creativo/domains/customers/components';
import type { Customer } from '@creativo/domains/customers/entities';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import {
  ClientImportSystem,
  type ImportContact,
} from '@creativo/domains/customers/systems';
import type { CustomerSearchPorts } from '@creativo/domains/identity/ports';
import type { ClientStatsListPorts } from '@creativo/domains/scheduling/ports';

type ReviewPorts = CustomerSearchPorts & ClientStatsListPorts;

// Two bounded lookups keep the combined history read within one page.
const LOOKUP_LIMIT = 15;

/**
 * Read-only review on the same staff directory permissions as manual search.
 * Null means the comparison could not be completed. No account lookup,
 * unverified candidate or partial answer can enable an approval.
 */
export const reviewClientImport =
  (ports: ReviewPorts) =>
  async (contact: ImportContact, outcome: ClientImportCall.Outcome) => {
    if (!ClientImportSystem.reviewable(outcome)) return null;
    const queries = [];
    for (const value of [contact.phone, contact.email]) {
      if (value)
        queries.push(
          ports.searchCustomers(
            SearchFieldsSystem.normalizeQuery(value),
            LOOKUP_LIMIT + 1,
          ),
        );
    }
    const found: Customer[] = [];
    for (const reply of await Promise.all(queries)) {
      if (!reply.ok || reply.value.length > LOOKUP_LIMIT) return null;
      found.push(...reply.value);
    }
    const match = ClientImportSystem.review(contact, outcome, found);
    if (!match) return null;
    const ids = match.customers.map((customer) => customer.id);
    const figures = ids.length ? await ports.listClientStats(ids) : null;
    if (figures && !figures.ok) return null;
    const stats = new Map(figures?.value.map((record) => [record.id, record]));
    return {
      canAddEmail: match.canAddEmail,
      records: match.customers.map((customer) => {
        const history = stats.get(customer.id);
        return {
          name: customer.displayName,
          linked: customer.userId !== null,
          phone: customer.phone,
          email: customer.email,
          consent: CustomerPhotoConsent.stanceOf(customer),
          visits: history?.lifetimeVisitsCompleted ?? 0,
          lastVisit: history?.lastVisitLocalDate ?? null,
        };
      }),
    };
  };

export type ClientImportReview = NonNullable<
  Awaited<ReturnType<ReturnType<typeof reviewClientImport>>>
>;
