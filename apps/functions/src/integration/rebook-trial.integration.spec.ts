import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { RebookAction } from '@creativo/domains/analytics/components';
import {
  rebookReminder,
  readRebookReport,
} from '@creativo/domains/analytics/pipelines';
import {
  BookingLifecycle,
  SeatOccupant,
  SeatOutcome,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  CustomerId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const projectId = 'demo-rebook-trial';
const host = process.env['FIRESTORE_EMULATOR_HOST'];
if (!host || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(host))
  throw new Error('Requires loopback Firestore emulator');
const client = ids.client;
const customerId = CustomerId.forUser(client, sha256Hex);
const owner = UserId.of('shop-owner');
function worked(id: AppointmentId, start: UtcEpochMs) {
  const end = UtcEpochMs.plusHours(start, 1);
  return appointmentFixture({
    id,
    ownerCustomerId: customerId,
    subjectCustomerIds: [customerId],
    bookedAtUtcMs: UtcEpochMs.plusHours(start, -2),
    utcEpochMs: start,
    lifecycle: BookingLifecycle.complete(end),
    seats: [
      seatFixture({
        occupant: SeatOccupant.account(
          client,
          customerId,
          SubjectRelationship.Self,
        ),
        outcome: SeatOutcome.worked(end),
      }),
    ],
  });
}
describe('one-off rebooking on the local transaction adapter', () => {
  let app: App;
  let db: Firestore;
  beforeAll(async () => {
    app = initializeApp({ projectId }, projectId);
    db = getFirestore(app);
    const cleared = await fetch(
      `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    const batch = db.batch();
    for (const [collection, row] of [
      [
        Collections.Users,
        registeredUserFixture({ id: client, roles: [Role.Client] }),
      ],
      [
        Collections.Users,
        registeredUserFixture({ id: owner, roles: [Role.Admin] }),
      ],
      [
        Collections.Customers,
        customerFixture({ id: customerId, userId: client }),
      ],
      [
        Collections.Appointments,
        worked(ids.appointment, UtcEpochMs.plusDays(now, -50)),
      ],
    ] as const)
      batch.create(db.collection(collection).doc(row.id), bodyOf(row));
    await batch.commit();
  });
  afterAll(async () => deleteApp(app));
  it('two devices compete for a single offer, a worked return is counted and a correction retracts it', async () => {
    let time = now;
    const ports = {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      hash: (input: string) =>
        input.startsWith('rebook/') ? '00000001' : sha256Hex(input),
      nowUtcMs: () => time,
    };
    const act = (rebookAction: RebookAction, revision = 0) =>
      rebookReminder(ports)({ callerUserId: client, rebookAction, revision });
    const report = async () =>
      unwrapOk(await readRebookReport(ports)({ callerUserId: owner }));
    expect(unwrapOk(await act(RebookAction.Enable)).reminderEnabled).toBe(true);
    const attempts = await Promise.all([
      act(RebookAction.Check),
      act(RebookAction.Check),
    ]);
    expect(
      attempts.filter((result) => result.ok && result.value.offer),
    ).toHaveLength(1);
    expect((await report()).pending).toBe(1);
    const visit = worked(
      AppointmentId.of('served-again'),
      UtcEpochMs.plusDays(now, 5),
    );
    const ref = db.collection(Collections.Appointments).doc(visit.id);
    await ref.create(bodyOf(visit));
    time = UtcEpochMs.plusDays(now, 43);
    expect(await report()).toMatchObject({ immediate: 1, immediateWorked: 1 });
    await ref.delete();
    expect(await report()).toMatchObject({ immediate: 1, immediateWorked: 0 });
    expect(unwrapOk(await act(RebookAction.Disable, 1)).reminderEnabled).toBe(
      false,
    );
    expect(await report()).toMatchObject({ immediate: 0, excluded: 1 });
  });
});
