import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import {
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import type { CustomerListCursor } from '@creativo/domains/identity/ports';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { recordingTelemetry } from '@creativo/domains/contracts/testing';
import {
  createEmulatorTestEnv,
  modularFirestore,
} from '../testing/emulator-test-env';
import { customerListPorts } from './customers.adapter';
import { guardedReads } from '../internal/observe';

/** A stored record under a name, its search keys as the server writes them. */
const body = (name: string) => ({
  userId: null,
  displayName: name,
  phone: null,
  email: null,
  ...SearchFieldsSystem.searchFields(name, null, null, null),
  createdAtUtcMs: 1_790_575_200_000,
  customerOrigin: CustomerOrigin.StaffWalkIn,
  ...WriteProvenance.NONE,
  ...ErasureLifecycle.none(),
  ...CustomerPhotoConsent.NONE,
});

describe('customerListPorts (emulator)', () => {
  let testEnv: RulesTestEnvironment;

  const as = (roles: readonly string[]) =>
    customerListPorts(
      modularFirestore(
        testEnv.authenticatedContext('someone', { roles: [...roles] }),
      ),
      guardedReads(recordingTelemetry()),
    );

  beforeAll(async () => {
    testEnv = await createEmulatorTestEnv('demo-firestore-customers');
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = modularFirestore(ctx);
      const stored = {
        cus_4: body('Яна Колева'),
        cus_3: body('Мария Иванова'),
        cus_2: body('Мария Иванова'),
        cus_1: body('Мария Иванова'),
        cus_5: body('Борис'),
        cus_erased: body(''),
      };
      for (const [id, record] of Object.entries(stored)) {
        await setDoc(doc(db, 'customers', id), record);
      }
    });
  });

  it('walks the clients by name, three of one name parted by a page’s end among them, and never an erased one', async () => {
    const pages: string[][] = [];
    let after: CustomerListCursor | null = null;
    do {
      const page = await as(['barber']).pageCustomers(after, 2);
      if (!page.ok) throw new Error(page.error.errorCode);
      pages.push(page.value.customers.map((customer) => customer.id));
      after = page.value.nextAfter;
    } while (after !== null && pages.length < 10);

    expect(pages).toEqual([['cus_5', 'cus_1'], ['cus_2', 'cus_3'], ['cus_4']]);
  });

  it('is refused to a client and to a content manager', async () => {
    const client = await as(['client']).pageCustomers(null, 5);
    const copy = await as(['content_manager']).pageCustomers(null, 5);

    expect([client.ok, copy.ok]).toEqual([false, false]);
  });
});
