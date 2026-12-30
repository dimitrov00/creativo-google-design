import { describe, expect, it, vi } from 'vitest';
import {
  ClientImportCall,
  CustomerOrigin,
  CustomerPhotoConsent,
  PhotoConsentStance,
} from '@creativo/domains/customers/components';
import { ClientImportSystem } from '@creativo/domains/customers/systems';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { CustomerId } from '@creativo/domains/foundation/primitives';
import {
  customerFixture,
  memoryCustomerSearchPorts,
} from '@creativo/domains/identity/testing';
import { memoryClientStatsReadPorts } from '@creativo/domains/scheduling/testing';
import { reviewClientImport } from './review-client-import.pipeline';

const O = ClientImportCall.outcome;
function fixture(count: number) {
  const contact = ClientImportSystem.rowsOf(
    'Ana,+359888000001,ana@example.test',
  ).at(0)?.contact;
  if (!contact) throw new Error('Bad import fixture');
  const records = Array.from({ length: count }, (_, index) =>
    customerFixture({
      id: CustomerId.of('person-' + index),
      userId: null,
      customerOrigin: CustomerOrigin.StaffWalkIn,
      displayName: 'Ana',
      phone: contact.phone,
      email: null,
      ...CustomerPhotoConsent.NONE,
      ...SearchFieldsSystem.searchFields('Ana', null, contact.phone, null),
    }),
  );
  const searchCustomers = vi.fn(
    memoryCustomerSearchPorts(records).searchCustomers,
  );
  const listClientStats = vi.fn(memoryClientStatsReadPorts().listClientStats);
  const read = reviewClientImport({ searchCustomers, listClientStats });
  return { contact, searchCustomers, listClientStats, read };
}

describe('reviewClientImport', () => {
  it('only reads listed exact matches and returns neither account ids nor raw documents', async () => {
    const { read, contact, listClientStats } = fixture(1);
    expect(await read(contact, O.AddEmail)).toEqual({
      canAddEmail: true,
      records: [
        {
          name: 'Ana',
          linked: false,
          phone: contact.phone,
          email: null,
          visits: 0,
          lastVisit: null,
          consent: PhotoConsentStance.NotAsked,
        },
      ],
    });
    expect(listClientStats).toHaveBeenCalledWith(['person-0']);
  });
  it('does not request protected rows, guess absent matches or accept truncated answers', async () => {
    const { read, contact, searchCustomers, listClientStats } = fixture(16);
    expect(await read(contact, O.Erased)).toBeNull();
    expect(searchCustomers).not.toHaveBeenCalled();
    expect(await read(contact, O.Ambiguous)).toBeNull();
    expect(listClientStats).not.toHaveBeenCalled();
    const empty = fixture(0);
    expect(await empty.read(contact, O.Account)).toEqual({
      canAddEmail: false,
      records: [],
    });
    expect(empty.listClientStats).not.toHaveBeenCalled();
  });
});
