import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import {
  type Firestore,
  getFirestore,
  Timestamp,
} from 'firebase-admin/firestore';
import {
  CancellationReason,
  DepositCall,
  DepositProvider,
} from '@creativo/domains/booking/components';
import {
  cancelAppointment,
  manageDeposit,
  type ManageDepositCommand,
  reconcileDepositEvent,
  reconcileVisitDeposit,
} from '@creativo/domains/booking/pipelines';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type { DepositCaller } from '@creativo/domains/booking/systems';
import { appointmentFixture, cents } from '@creativo/domains/booking/testing';
import { Collections as C } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  localDate,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  OperationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { randomUuid, sha256Hex } from '../adapters/crypto.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';
import { makeDepositProvider } from '../adapters/stripe.adapter';

const host = process.env['FIRESTORE_EMULATOR_HOST'];
if (!host || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(host))
  throw new Error('Deposit tests require loopback Firestore.');
const projectId = 'demo-functions-deposit';
const day = localDate('2026-10-01');
const visit = appointmentFixture({
  localDate: day,
  busyKeys: [BusyKey.of(ids.barber, day)],
  utcEpochMs: utcMs('2026-10-01T10:00:00.000+03:00'),
});
const admin = UserId.of('deposit-admin');
const other = UserId.of('deposit-other');
const owner = { callerUserId: ids.client, callerRoles: [Role.Client] };
const manager = { callerUserId: admin, callerRoles: [Role.Admin] };
const action = DepositCall.action;
const state = DepositCall.state;
const path = C.Deposits + '/' + visit.id;
function request(
  depositAction: DepositCall.Action,
  revision: number,
  refund: number | null = null,
  caller: DepositCaller = owner,
): ManageDepositCommand {
  return {
    ...caller,
    input: {
      depositAction,
      appointmentId: visit.id,
      revision,
      operationId: unwrapOk(ClientOperationId.parse(randomUuid())),
      refundCents: refund === null ? null : cents(refund),
    },
  };
}

function device(db: Firestore) {
  const simulated = makeDepositProvider(db);
  if (!simulated || simulated.depositProvider !== DepositProvider.Simulator)
    throw new Error('Expected the local simulator');
  const log = recordingTelemetry();
  const ports = {
    ...simulated,
    commit: firestoreCommitPlan(db, StoredDocumentSystem.guardOf, log.log),
    nowUtcMs: () => now,
    nextId: randomUuid,
  };
  const submit = manageDeposit(ports);
  return {
    ports,
    submit,
    read: async () => unwrapOk(await submit(request(action.Read, 0))),
    reconcile: () => reconcileVisitDeposit(ports)(visit.id),
    event: reconcileDepositEvent(ports),
    cancel: () =>
      cancelAppointment({
        ...ports,
        hash: sha256Hex,
        ...firestoreSettingsPorts(db),
        ...log,
      })({
        appointmentId: visit.id,
        callerUserId: ids.client,
        actor: Actor.user(ids.client),
        reason: CancellationReason.ClientChangedPlans,
        operationId: OperationId.of('deposit-cancel-operation'),
      }),
  };
}

/** Two independent SDK clients exercise the reserve / provider / settlement
 * transactions. No HTTP call leaves the loopback emulator. */
describe('visit deposit settlement (emulator)', () => {
  let left: App, right: App;
  let db: Firestore;
  let a: ReturnType<typeof device>, b: ReturnType<typeof device>;
  beforeAll(() => {
    vi.stubEnv('GCLOUD_PROJECT', projectId);
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', undefined);
    vi.stubEnv('FIREBASE_CONFIG', undefined);
    vi.stubEnv('FUNCTIONS_EMULATOR', 'true');
    vi.stubEnv('DEPOSIT_PROVIDER', DepositProvider.Simulator);
    vi.stubEnv('DEPOSIT_RETURN_BASE', undefined);
    vi.spyOn(Timestamp, 'now').mockReturnValue(Timestamp.fromMillis(now));
    left = initializeApp({ projectId }, projectId + '-left');
    right = initializeApp({ projectId }, projectId + '-right');
    db = getFirestore(left);
    a = device(db);
    b = device(getFirestore(right));
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await Promise.all([deleteApp(left), deleteApp(right)]);
  });
  beforeEach(async () => {
    const clean = await fetch(
      'http://' +
        host +
        '/emulator/v1/projects/' +
        projectId +
        '/databases/(default)/documents',
      { method: 'DELETE' },
    );
    expect(clean.ok).toBe(true);
    const batch = db.batch();
    for (const user of [
      registeredUserFixture({ id: admin, roles: [Role.Admin] }),
      registeredUserFixture({ id: ids.client, roles: [Role.Client] }),
      registeredUserFixture({ id: other, roles: [Role.Client] }),
    ])
      batch.create(db.collection(C.Users).doc(user.id), bodyOf(user));
    batch.create(db.collection(C.Appointments).doc(visit.id), bodyOf(visit));
    await batch.commit();
  });
  const doc = async () => (await db.doc(path).get()).data();
  const token = async () => {
    const value: unknown = (await doc())?.['attemptId'];
    if (!ClientOperationId.is(value)) throw new Error('Missing attempt');
    return value;
  };
  const start = async () => {
    const quote = await a.read();
    expect(quote).toMatchObject({
      canStart: true,
      amountCents: 560,
      simulated: true,
    });
    const result = unwrapOk(
      await a.submit(request(action.Start, quote.revision)),
    );
    expect(result.depositState).toBe(state.Open);
    return result;
  };
  const count = async (name: string) => (await db.collection(name).get()).size;

  it('requires current Admin rights to refund a paid deposit even after a role change', async () => {
    const opened = await start();
    const paid = unwrapOk(await a.submit(request(action.Pay, opened.revision)));
    const before = await doc();
    const account = db.collection(C.Users).doc(other);
    for (const role of [Role.Receptionist, Role.Barber, Role.Sysadmin]) {
      await account.update({ roles: [role] });
      for (const callerRoles of [[role], [Role.Admin]]) {
        const refused = await b.submit(
          request(action.Refund, paid.revision, 100, {
            callerUserId: other,
            callerRoles,
          }),
        );
        expect(refused.ok).toBe(false);
      }
    }
    expect(await doc()).toEqual(before);
    const approved = unwrapOk(
      await a.submit(request(action.Refund, paid.revision, 100, manager)),
    );
    expect(approved.refundedCents).toBe(100);
  });

  it('reserves one immutable checkout for concurrent starts and refuses other accounts and stale attempts', async () => {
    const quote = await a.read();
    const cmd = request(action.Start, quote.revision);
    const rival = request(action.Start, quote.revision);
    const results = await Promise.all([a.submit(cmd), b.submit(rival)]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    const current = await a.read();
    expect(current.depositState).toBe(state.Open);
    const winner = results[0]?.ok ? cmd : rival;
    expect(unwrapOk(await b.submit(winner))).toEqual(current);
    expect(await count(C.DepositAttempts)).toBe(1);
    expect(await count(C.DepositSimulator)).toBe(1);
    expect((await b.submit({ ...winner, callerUserId: other })).ok).toBe(false);
    expect(
      (
        await b.submit({
          ...winner,
          callerUserId: admin,
          callerRoles: [Role.Admin],
        })
      ).ok,
    ).toBe(false);
    const previous = await token();
    const closed = unwrapOk(
      await b.submit(request(action.Abandon, current.revision)),
    );
    expect(closed.depositState).toBe(state.Expired);
    const next = await start();
    expect(await token()).not.toBe(previous);
    expect((await a.event(previous)).ok).toBe(true);
    expect((await a.submit(winner)).ok).toBe(false);
    expect(await b.read()).toEqual(next);
    expect(await count(C.DepositAttempts)).toBe(2);
  });
  it('recovers a lost checkout and partial refund acknowledgment once, and declines racing additive refunds', async () => {
    const quote = await a.read();
    const cmd = request(action.Start, quote.revision);
    const broken = manageDeposit({
      ...a.ports,
      createDepositCheckout: async (input) => {
        unwrapOk(await a.ports.createDepositCheckout(input));
        return Result.err(RepositoryError.unavailable());
      },
      refundDeposit: async (input, total, retryRevision) => {
        unwrapOk(await a.ports.refundDeposit(input, total, retryRevision));
        return Result.err(RepositoryError.unavailable());
      },
    });
    expect((await broken(cmd)).ok).toBe(false);
    expect(await doc()).toMatchObject({
      pendingAction: action.Start,
      sessionId: null,
    });
    const opened = unwrapOk(await b.submit(cmd));
    expect(await count(C.DepositSimulator)).toBe(1);
    const paid = unwrapOk(await a.submit(request(action.Pay, opened.revision)));
    expect(paid).toMatchObject({ depositState: state.Paid, dueCents: 2240 });
    const first = request(action.Refund, paid.revision, 100, manager);
    expect((await broken(first)).ok).toBe(false);
    expect(await doc()).toMatchObject({
      pendingAction: action.Refund,
      refundedCents: 0,
      refundTargetCents: 100,
    });
    const partial = unwrapOk(await b.submit(first));
    expect(partial).toMatchObject({
      depositState: state.PartiallyRefunded,
      refundedCents: 100,
      refundableCents: 460,
      dueCents: 2340,
    });
    expect(unwrapOk(await a.submit(first))).toEqual(partial);
    expect(
      (
        await b.submit({
          ...first,
          input: { ...first.input, refundCents: cents(101) },
        })
      ).ok,
    ).toBe(false);
    const results = await Promise.all([
      a.submit(request(action.Refund, partial.revision, 200, manager)),
      b.submit(request(action.Refund, partial.revision, 200, manager)),
    ]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect(await a.read()).toMatchObject({
      refundedCents: 300,
      dueCents: 2540,
    });
    expect(
      (
        await db
          .collection(C.DepositSimulator)
          .doc(await token())
          .get()
      ).data(),
    ).toMatchObject({ refundedCents: 300 });
  });
  it('refunds a charge captured as cancellation lands and never applies a replay or a duplicate reconciliation twice', async () => {
    const opened = await start();
    const attempt = await token();
    const delayed = manageDeposit({
      ...a.ports,
      simulateDeposit: async (input, step) => {
        const charged = await a.ports.simulateDeposit(input, step);
        expect(unwrapOk(charged).paidCents).toBe(560);
        expect((await b.cancel()).ok).toBe(true);
        return charged;
      },
    });
    const result = unwrapOk(
      await delayed(request(action.Pay, opened.revision)),
    );
    expect(result).toMatchObject({
      depositState: state.Refunded,
      paidCents: 560,
      refundedCents: 560,
      dueCents: 0,
    });
    expect(
      (await db.collection(C.Appointments).doc(visit.id).get()).get(
        'bookingStatus',
      ),
    ).toBe(BookingStatus.Cancelled);
    const before = await db.doc(path).get();
    const events = await count(C.DepositEvents);
    const replay = await Promise.all([
      a.event(attempt),
      b.event(attempt),
      b.reconcile(),
    ]);
    expect(replay.every((x) => x.ok)).toBe(true);
    expect(await count(C.DepositEvents)).toBe(events);
    expect((await db.doc(path).get()).updateTime).toEqual(before.updateTime);
    expect(
      (await db.collection(C.DepositSimulator).doc(attempt).get()).get(
        'refundedCents',
      ),
    ).toBe(560);
  });
  it('re-reads a lost payment from duplicate provider events and blocks disputes from crediting the visit', async () => {
    const opened = await start();
    const attempt = await token();
    const missing = manageDeposit({
      ...a.ports,
      simulateDeposit: async (input, step) => {
        unwrapOk(await a.ports.simulateDeposit(input, step));
        return Result.err(RepositoryError.unavailable());
      },
    });
    expect((await missing(request(action.Pay, opened.revision))).ok).toBe(
      false,
    );
    expect(await doc()).toMatchObject({
      pendingAction: action.Pay,
      paidCents: 0,
    });
    const settled = await Promise.all([a.event(attempt), b.event(attempt)]);
    expect(settled.every((x) => x.ok)).toBe(true);
    const paid = await a.read();
    expect(paid).toMatchObject({
      depositState: state.Paid,
      paidCents: 560,
      dueCents: 2240,
    });
    expect((await b.submit(request(action.Dispute, paid.revision))).ok).toBe(
      false,
    );
    const dispute = unwrapOk(
      await b.submit(request(action.Dispute, paid.revision, null, manager)),
    );
    expect(dispute).toMatchObject({
      depositState: state.Disputed,
      canRefund: false,
      dueCents: null,
    });
    expect((await a.event(attempt)).ok).toBe(true);
    expect(
      (await b.submit(request(action.Refund, dispute.revision, 100, manager)))
        .ok,
    ).toBe(false);
    expect(await a.read()).toMatchObject({
      depositState: state.Disputed,
      refundedCents: 0,
    });
    expect((await a.submit(request(action.Resolve, dispute.revision))).ok).toBe(
      false,
    );
    const resolve = request(action.Resolve, dispute.revision, null, manager);
    const restored = unwrapOk(await b.submit(resolve));
    expect(restored).toMatchObject({
      depositState: state.Paid,
      canRefund: true,
      refundableCents: 560,
      dueCents: 2240,
    });
    const events = await count(C.DepositEvents);
    expect(unwrapOk(await a.submit(resolve))).toEqual(restored);
    expect(await count(C.DepositEvents)).toBe(events);
    expect(await a.read()).toMatchObject({
      depositState: state.Paid,
      dueCents: 2240,
    });
  });
  it('returns only the outstanding credit when a partially refunded payment wins its dispute after cancellation', async () => {
    const opened = await start();
    const paid = unwrapOk(await a.submit(request(action.Pay, opened.revision)));
    const partial = unwrapOk(
      await b.submit(request(action.Refund, paid.revision, 100, manager)),
    );
    const held = unwrapOk(
      await b.submit(request(action.Dispute, partial.revision, null, manager)),
    );
    expect(held).toMatchObject({
      depositState: state.Disputed,
      refundedCents: 100,
      dueCents: null,
    });
    expect((await a.cancel()).ok).toBe(true);
    const cancelled = unwrapOk(await b.reconcile());
    expect(cancelled).toMatchObject({
      depositState: state.Disputed,
      refundedCents: 100,
      canRefund: false,
    });
    expect(
      (await b.submit(request(action.Resolve, partial.revision, null, manager)))
        .ok,
    ).toBe(false);
    const resolve = request(action.Resolve, cancelled.revision, null, manager);
    const released = unwrapOk(await b.submit(resolve));
    expect(released).toMatchObject({
      depositState: state.Refunded,
      paidCents: 560,
      refundedCents: 560,
      canRefund: false,
      dueCents: 0,
    });
    const events = await count(C.DepositEvents);
    expect(unwrapOk(await a.submit(resolve))).toEqual(released);
    expect((await b.event(await token())).ok).toBe(true);
    expect(await count(C.DepositEvents)).toBe(events);
    expect(
      (
        await db
          .collection(C.DepositSimulator)
          .doc(await token())
          .get()
      ).data(),
    ).toMatchObject({
      providerState: state.Refunded,
      paidCents: 560,
      refundedCents: 560,
    });
  });
});
