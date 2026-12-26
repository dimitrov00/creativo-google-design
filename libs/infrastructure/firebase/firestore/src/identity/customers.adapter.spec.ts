import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import {
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import { E164 } from '@creativo/domains/foundation/components';
import {
  ErasureLifecycle,
  ErasureStatus,
} from '@creativo/domains/governance/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import type { Customer } from '@creativo/domains/customers/entities';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { recordingTelemetry, utcMs } from '@creativo/domains/contracts/testing';
import { FakeFirestore } from '../testing/fake-firestore';
import { UNGUARDED } from '../testing/unguarded';

vi.mock('firebase/firestore', async () =>
  (await import('../testing/fake-firestore')).fakeFirestoreModule(),
);

const { customerListPorts, customerPorts, customerSearchPorts } =
  await import('./customers.adapter');
const { guardedReads } = await import('../internal/observe');

const asDb = (fake: FakeFirestore) => fake as unknown as Firestore;

describe('customerPorts.loadCustomerForUser — the client record of an account', () => {
  const georgi = {
    userId: 'u-georgi',
    displayName: 'Георги Петров',
    phone: '+359888000001',
    email: null,
    searchName: 'георги петров',
    searchPrefixes: ['ге', 'гео'],
    createdAtUtcMs: 1,
    customerOrigin: 'FIRST_BOOKING',
    erasureStatus: ErasureStatus.None,
  };

  it('asks by the link field, one document, and answers the record', async () => {
    const fake = new FakeFirestore({
      'customers/cus_georgi': georgi,
      'customers/cus_martin': { ...georgi, userId: 'u-martin' },
    });

    const found = await customerPorts(
      asDb(fake),
      UNGUARDED,
    ).loadCustomerForUser(UserId.of('u-georgi'));

    expect(found).toEqual(Result.ok({ id: 'cus_georgi', ...georgi }));
    expect(fake.reads).toEqual([
      {
        kind: 'query',
        path: 'customers',
        constraints: ['userId == "u-georgi"', 'limit 1'],
      },
    ]);
  });

  it('answers null for an account with no record yet', async () => {
    const found = await customerPorts(
      asDb(new FakeFirestore()),
      UNGUARDED,
    ).loadCustomerForUser(UserId.of('u-new'));

    expect(found).toEqual(Result.ok(null));
  });

  it('turns a refused read into a failed Result', async () => {
    const fake = new FakeFirestore().failWith({ code: 'permission-denied' });

    const found = await customerPorts(
      asDb(fake),
      UNGUARDED,
    ).loadCustomerForUser(UserId.of('u-georgi'));

    expect(found).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'customers',
        reason: 'permission-denied',
      }),
    );
  });
});

describe('customerPorts.loadCustomerForUser, guarded — the SINGLE rule (edge hardening D-3)', () => {
  const record = {
    userId: 'u-georgi',
    displayName: 'Георги Петров',
    phone: '+359888000001',
    email: null,
    searchName: 'георги петров',
    searchPrefixes: ['ге', 'гео'],
    createdAtUtcMs: 1_790_575_200_000,
    customerOrigin: 'FIRST_BOOKING',
    erasureStatus: ErasureStatus.None,
    ...CustomerPhotoConsent.NONE,
  };

  it('answers a malformed record as REPOSITORY_MALFORMED — never ok(null), never “no record yet”', async () => {
    const telemetry = recordingTelemetry();
    const fake = new FakeFirestore({
      'customers/cus_georgi': { ...record, customerOrigin: 'WALK_IN' },
    });

    const found = await customerPorts(
      asDb(fake),
      guardedReads(telemetry),
    ).loadCustomerForUser(UserId.of('u-georgi'));

    expect(found).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.Malformed,
        path: 'customers/cus_georgi',
        reason: 'customerOrigin',
      }),
    );
    expect(telemetry.lines.map((line) => line.fields)).toEqual([
      { path: 'customers/cus_georgi', field: 'customerOrigin' },
    ]);
  });

  it('answers a well-formed record — and no record — exactly as before', async () => {
    const telemetry = recordingTelemetry();
    const fake = new FakeFirestore({ 'customers/cus_georgi': record });
    const ports = customerPorts(asDb(fake), guardedReads(telemetry));

    expect(await ports.loadCustomerForUser(UserId.of('u-georgi'))).toEqual(
      Result.ok({ id: 'cus_georgi', ...record }),
    );
    expect(await ports.loadCustomerForUser(UserId.of('u-new'))).toEqual(
      Result.ok(null),
    );
    expect(telemetry.lines).toEqual([]);
  });
});

describe('customerPorts.loadCustomer — one client record by its id, the walk-in’s card (S-WS-F)', () => {
  const walkIn = {
    userId: null,
    displayName: 'Мария Иванова',
    phone: '+359888000003',
    email: null,
    searchName: 'мария иванова',
    searchPrefixes: ['ма', 'мар'],
    createdAtUtcMs: 1_790_575_200_000,
    customerOrigin: CustomerOrigin.StaffWalkIn,
    erasureStatus: ErasureStatus.None,
    ...CustomerPhotoConsent.NONE,
  };

  it('reads customers/{id} — one document, no query — and answers the record', async () => {
    const telemetry = recordingTelemetry();
    const fake = new FakeFirestore({
      'customers/cus_maria': walkIn,
      'customers/cus_other': { ...walkIn, displayName: 'Друг' },
    });

    const found = await customerPorts(
      asDb(fake),
      guardedReads(telemetry),
    ).loadCustomer(CustomerId.of('cus_maria'));

    expect(found).toEqual(Result.ok({ id: 'cus_maria', ...walkIn }));
    expect(fake.reads).toEqual([
      { kind: 'document', path: 'customers/cus_maria', constraints: [] },
    ]);
    expect(telemetry.lines).toEqual([]);
  });

  it('answers null for an id with no record', async () => {
    const found = await customerPorts(
      asDb(new FakeFirestore()),
      guardedReads(recordingTelemetry()),
    ).loadCustomer(CustomerId.of('cus_gone'));

    expect(found).toEqual(Result.ok(null));
  });

  it('guarded, answers a malformed record as REPOSITORY_MALFORMED and reports it — never ok(null)', async () => {
    const telemetry = recordingTelemetry();
    const fake = new FakeFirestore({
      'customers/cus_maria': { ...walkIn, customerOrigin: 'WALK_IN' },
    });

    const found = await customerPorts(
      asDb(fake),
      guardedReads(telemetry),
    ).loadCustomer(CustomerId.of('cus_maria'));

    expect(found).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.Malformed,
        path: 'customers/cus_maria',
        reason: 'customerOrigin',
      }),
    );
    expect(telemetry.lines.map((line) => line.fields)).toEqual([
      { path: 'customers/cus_maria', field: 'customerOrigin' },
    ]);
  });

  it('turns a refused read into a failed Result naming the document and Firestore’s code', async () => {
    const fake = new FakeFirestore().failWith({ code: 'permission-denied' });

    const found = await customerPorts(
      asDb(fake),
      guardedReads(recordingTelemetry()),
    ).loadCustomer(CustomerId.of('cus_maria'));

    expect(found).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'customers/cus_maria',
        reason: 'permission-denied',
      }),
    );
  });
});

describe('customerSearchPorts.searchCustomers — the client records the desk can find again (OR-26)', () => {
  /** A record whose search keys are computed as the server writes them. */
  function record(
    id: string,
    name: string,
    rawPhone: string,
    userId: string | null,
  ): Customer {
    const phone = E164.of(rawPhone);
    return {
      id: CustomerId.of(id),
      userId: userId === null ? null : UserId.of(userId),
      displayName: name,
      phone,
      email: null,
      ...SearchFieldsSystem.searchFields(name, null, phone, null),
      createdAtUtcMs: utcMs('2026-09-28T09:00:00.000+03:00'),
      customerOrigin:
        userId === null ? CustomerOrigin.StaffWalkIn : CustomerOrigin.Seed,
      ...WriteProvenance.NONE,
      ...ErasureLifecycle.none(),
      ...CustomerPhotoConsent.NONE,
    };
  }
  const MARIA = record('cus_maria', 'Мария', '+359888123456', null);
  const MARTIN = record('cus_martin', 'Мартин Илиев', '+359887654321', 'u-m');
  const IVAN = record('cus_ivan', 'Иван Маринов', '+359888000002', null);

  function storeOf(...records: readonly Customer[]): FakeFirestore {
    return new FakeFirestore(
      new Map(
        records.map(({ id, ...body }) => [`customers/${id}`, body] as const),
      ),
    );
  }
  const bySearchName = (a: Customer, b: Customer): number =>
    a.searchName < b.searchName ? -1 : a.searchName > b.searchName ? 1 : 0;

  it('asks searchPrefixes array-contains, orderBy searchName, limit — and answers the stored records, a walk-in with no account included', async () => {
    const fake = storeOf(MARTIN, MARIA, IVAN);

    const found = await customerSearchPorts(
      asDb(fake),
      UNGUARDED,
    ).searchCustomers('мар', 20);

    expect(found).toEqual(Result.ok([MARIA, MARTIN, IVAN].sort(bySearchName)));
    expect(fake.reads).toEqual([
      {
        kind: 'query',
        path: 'customers',
        constraints: [
          'searchPrefixes array-contains "мар"',
          'orderBy searchName asc',
          'limit 20',
        ],
      },
    ]);
  });

  it('finds a walk-in by the digits the desk types', async () => {
    const found = await customerSearchPorts(
      asDb(storeOf(MARIA, MARTIN)),
      UNGUARDED,
    ).searchCustomers(SearchFieldsSystem.normalizeQuery('0888 123'), 20);

    expect(found.ok && found.value.map((row) => row.id)).toEqual(['cus_maria']);
  });

  it('cuts at the caller’s limit', async () => {
    const found = await customerSearchPorts(
      asDb(storeOf(MARTIN, MARIA, IVAN)),
      UNGUARDED,
    ).searchCustomers('мар', 2);

    expect(found.ok && found.value).toHaveLength(2);
  });

  it('answers a refused query as the port’s RepositoryError', async () => {
    const fake = new FakeFirestore().failWith({ code: 'permission-denied' });

    const found = await customerSearchPorts(
      asDb(fake),
      UNGUARDED,
    ).searchCustomers('мар', 20);

    expect(found).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'customers',
        reason: 'permission-denied',
      }),
    );
  });

  it('guarded, drops a malformed record and reports it — one bad record never blanks a search', async () => {
    const telemetry = recordingTelemetry();
    const { id: _id, ...body } = MARIA;
    const fake = new FakeFirestore(
      new Map<string, Record<string, unknown>>([
        ['customers/cus_maria', body],
        ['customers/cus_broken', { ...body, customerOrigin: 'WALK_IN' }],
      ]),
    );

    const found = await customerSearchPorts(
      asDb(fake),
      guardedReads(telemetry),
    ).searchCustomers('мар', 20);

    expect(found.ok && found.value.map((row) => row.id)).toEqual(['cus_maria']);
    expect(telemetry.lines.map((line) => line.fields)).toEqual([
      { path: 'customers/cus_broken', field: 'customerOrigin' },
    ]);
  });
});

describe('customerListPorts.pageCustomers — the shop’s clients by name (owner ruling 2026-12-25)', () => {
  const body = (name: string, more: Record<string, unknown> = {}) => ({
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
    ...more,
  });
  const ERASED = body('', { erasureStatus: 'ERASED', erasedAtUtcMs: 1 });

  function portsOf(
    docs: Readonly<Record<string, Record<string, unknown>>>,
    telemetry = recordingTelemetry(),
  ) {
    const fake = new FakeFirestore(new Map(Object.entries(docs)));
    return {
      fake,
      telemetry,
      ports: customerListPorts(asDb(fake), guardedReads(telemetry)),
    };
  }

  it('reads one row past the page, by name then id, and resumes strictly after the page’s last', async () => {
    const { fake, ports } = portsOf({
      'customers/cus_z': body('Яна'),
      'customers/cus_b': body('Ана'),
      'customers/cus_a': body('Ана'),
      'customers/cus_erased': ERASED,
    });

    const first = await ports.pageCustomers(null, 1);
    expect(first.ok && first.value.customers.map((row) => row.id)).toEqual([
      'cus_a',
    ]);
    const next = first.ok ? first.value.nextAfter : null;
    expect(next).toEqual({ searchName: 'ана', customerId: 'cus_a' });

    const rest = await ports.pageCustomers(next, 5);
    expect(rest.ok && rest.value).toMatchObject({
      customers: [{ id: 'cus_b' }, { id: 'cus_z' }],
      nextAfter: null,
    });
    expect(fake.reads.map((read) => read.constraints)).toEqual([
      [
        'searchName > ""',
        'orderBy searchName asc',
        'orderBy __name__ asc',
        'limit 2',
      ],
      [
        'searchName > ""',
        'orderBy searchName asc',
        'orderBy __name__ asc',
        'startAfter "ана" "cus_a"',
        'limit 6',
      ],
    ]);
  });

  it('drops a malformed record from its page, reports it, and still goes on past it', async () => {
    const { ports, telemetry } = portsOf({
      'customers/cus_1': body('Ана'),
      'customers/cus_2': body('Борис', { customerOrigin: 'WALK_IN' }),
      'customers/cus_3': body('Вера'),
    });

    const page = await ports.pageCustomers(null, 2);

    expect(page.ok && page.value.customers.map((row) => row.id)).toEqual([
      'cus_1',
    ]);
    expect(page.ok && page.value.nextAfter?.customerId).toBe('cus_2');
    expect(telemetry.lines.map((line) => line.fields)).toEqual([
      { path: 'customers/cus_2', field: 'customerOrigin' },
    ]);
  });

  it('refuses a first page nothing of which could be read, never an empty shop; a later one is only empty', async () => {
    const { ports } = portsOf({
      'customers/cus_1': body('Ана', { customerOrigin: 'WALK_IN' }),
    });

    expect((await ports.pageCustomers(null, 5)).ok).toBe(false);
    expect(
      await ports.pageCustomers(
        { searchName: 'а', customerId: CustomerId.of('cus_0') },
        5,
      ),
    ).toEqual(Result.ok({ customers: [], nextAfter: null }));
  });

  it('answers a refused query — a barber without «all clients» — as the port’s RepositoryError', async () => {
    const fake = new FakeFirestore().failWith({ code: 'permission-denied' });

    expect(
      await customerListPorts(asDb(fake), UNGUARDED).pageCustomers(null, 30),
    ).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'customers',
        reason: 'permission-denied',
      }),
    );
  });
});
