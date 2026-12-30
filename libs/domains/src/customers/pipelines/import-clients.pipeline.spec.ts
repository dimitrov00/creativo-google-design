import { describe, expect, it } from 'vitest';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  FIXTURE_NOW_UTC_MS,
  bodyOf,
  fixtureWalkInHash,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientImportCall,
  CustomerOrigin,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { Email, E164 } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  OperationId,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { importClients } from './import-clients.pipeline';

const O = ClientImportCall.outcome;
const phone = E164.of('+359888000001');
const email = Email.of('ana@example.test');
const walkIn = CustomerId.forWalkIn(phone, fixtureWalkInHash);
const operationId = OperationId.of('operation-0123456789ab');
const key = (id: CustomerId) => `${Collections.Customers}/${id}`;

function setup(roles: readonly Role[] = [Role.Admin]) {
  const admin = registeredUserFixture({
    roles,
    email: Email.of('owner@example.test'),
  });
  const store = memoryStore([
    { path: [Collections.Users, admin.id], body: bodyOf(admin) },
  ]);
  const ports = memoryTxPorts(store);
  const run = importClients({ ...ports, walkInHash: fixtureWalkInHash });
  const call = (
    source: string,
    approvals: readonly ClientImportCall.Approval[] = [],
  ) =>
    run({
      source,
      approvals,
      operationId,
      callerUserId: admin.id,
      callerRoles: [Role.Admin],
    });
  return { admin, store, ports, call, run };
}

describe('importClients', () => {
  it('previews without writes, saves only selected new records, and a replay creates none', async () => {
    const { call, store } = setup();
    const source = `name,phone,email\nAna,${phone},\nAna,${phone},\nLea,,lea@example.test\nBroken,,`;
    const before = [...store];
    expect(unwrapOk(await call(source)).outcomes).toEqual([
      O.Create,
      O.Repeated,
      O.Create,
      O.Invalid,
    ]);
    expect([...store]).toEqual(before);
    const approvals = [O.Create, O.Create, null, O.Create] as const;
    const saved = unwrapOk(await call(source, approvals));
    expect(saved.outcomes).toEqual([
      O.Created,
      O.Repeated,
      O.Skipped,
      O.Invalid,
    ]);
    expect(ClientImportCall.totals(saved)).toEqual({
      total: 4,
      created: 1,
      updated: 0,
      skipped: 3,
    });
    expect(store.get(key(walkIn))).toMatchObject({
      displayName: 'Ana',
      phone,
      userId: null,
      photoConsent: PhotoConsent.NotGiven,
      writeOperationId: operationId,
    });
    const once = [...store];
    expect(unwrapOk(await call(source, approvals)).outcomes.at(0)).toBe(
      O.Existing,
    );
    expect([...store]).toEqual(once);
  });

  it('never promotes a stale approval to a merge, and a reviewed email preserves consent and history', async () => {
    const { call, store } = setup();
    const source = `Ana,${phone},${email}`;
    expect(unwrapOk(await call(source)).outcomes).toEqual([O.Create]);
    const existing = customerFixture({
      id: walkIn,
      phone,
      userId: null,
      customerOrigin: CustomerOrigin.StaffWalkIn,
      displayName: 'Ana',
      photoConsent: PhotoConsent.Granted,
      photoConsentAtUtcMs: FIXTURE_NOW_UTC_MS,
      photoConsentSource: PhotoConsentSource.Staff,
    });
    store.set(key(walkIn), bodyOf(existing));
    const visit = { subjectCustomerIds: [walkIn] };
    store.set('appointments/visit', visit);
    expect(unwrapOk(await call(source, [O.Create])).outcomes).toEqual([
      O.Changed,
    ]);
    expect(store.get(key(walkIn))).toEqual(bodyOf(existing));
    expect(unwrapOk(await call(source)).outcomes).toEqual([O.AddEmail]);
    expect(unwrapOk(await call(source, [O.AddEmail])).outcomes).toEqual([
      O.Updated,
    ]);
    expect(store.get(key(walkIn))).toEqual({
      ...bodyOf(existing),
      email,
      searchName: 'ana',
      searchPrefixes: expect.arrayContaining([email]),
      writeOperationId: operationId,
    });
    expect(store.get('appointments/visit')).toEqual(visit);
    expect(unwrapOk(await call(source, [O.AddEmail])).outcomes).toEqual([
      O.Existing,
    ]);
  });

  it('blocks shared contacts, linked sign-ins and erased paths despite explicit create requests', async () => {
    const { call, store } = setup();
    const erased = customerFixture({
      id: CustomerId.forWalkIn(email, fixtureWalkInHash),
      userId: null,
      phone: null,
      email: null,
      ...ErasureLifecycle.complete(
        ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
        FIXTURE_NOW_UTC_MS,
      ),
    });
    store.set(key(erased.id), bodyOf(erased));
    const original = [...store];
    const source = [
      `Ana,${phone},`,
      'Boris,+359 888 000 001,',
      'Owner,,owner@example.test',
      'Someone,+359888000002,ANA@example.test',
    ].join('\n');
    const result = await call(source, [O.Create, O.Create, O.Create, O.Create]);
    expect(unwrapOk(result).outcomes).toEqual([
      O.Ambiguous,
      O.Ambiguous,
      O.Account,
      O.Erased,
    ]);
    expect([...store]).toEqual(original);
  });

  it('refuses stale admin claims, support roles and unequal approval counts', async () => {
    const source = `Ana,${phone},`;
    const { call, store } = setup([Role.Sysadmin]);
    expect(unwrapErr(await call(source, [O.Create]))).toEqual(
      PrivacyError.forbidden(),
    );
    expect(store.size).toBe(1);
    const admin = setup();
    expect(
      unwrapErr(
        await admin.run({
          source,
          approvals: [],
          operationId,
          callerUserId: admin.admin.id,
          callerRoles: [Role.Receptionist],
        }),
      ),
    ).toEqual(PrivacyError.forbidden());
    expect(unwrapErr(await admin.call(source, [O.Create, null]))).toEqual(
      PrivacyError.invalidInput('source'),
    );
    expect(admin.ports.transactions).toEqual([]);
  });
});
