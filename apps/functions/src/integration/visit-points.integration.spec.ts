import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingLifecycle,
  SeatLabel,
  SeatOccupant,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  Collections,
  VISIT_POINTS_DOC,
} from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CustomerId,
  JournalEntryId,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { customerFixture } from '@creativo/domains/identity/testing';
import { Points } from '@creativo/domains/loyalty/components';
import { reconcileVisitPoints } from '@creativo/domains/loyalty/pipelines';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/** Private rehearsal against the Admin SDK's real transaction adapter.
 * No deployed trigger, policy document or environment flag is involved.
 */
const PROJECT = 'demo-functions-visit-points';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Visit points require a loopback Firestore emulator.');
}
const NOW = FIXTURE_NOW_UTC_MS;
const POLICY = {
  version: 3,
  effectiveFrom: FIXTURE_TODAY,
  points: Points.of(11),
};
const CLIENT = FIXTURE_IDS.customer;
const VISIT = FIXTURE_IDS.appointment;
const WORKED = SeatOutcome.worked(NOW);

describe('worked visit points (local emulator only)', () => {
  let app: App;
  let db: Firestore;
  beforeAll(() => {
    app = initializeApp({ projectId: PROJECT }, PROJECT);
    db = getFirestore(app);
  });
  afterAll(async () => deleteApp(app));

  const account = (id: CustomerId) =>
    db.doc(`${Collections.LoyaltyAccounts}/${id}`);
  const row = (id: CustomerId, seq: number) =>
    db.doc(`${Collections.ClientJournal}/${JournalEntryId.forEntry(id, seq)}`);
  const visit = () => db.doc(`${Collections.Appointments}/${VISIT}`);

  beforeEach(async () => {
    // Only this test's demo project, never the shared development catalogue.
    const cleared = await fetch(
      `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    const location = locationFixture();
    await db
      .doc(`${Collections.LoyaltyPolicies}/${VISIT_POINTS_DOC}`)
      .set(POLICY);
    await Promise.all([
      db.doc(`${Collections.Locations}/${location.id}`).set(bodyOf(location)),
      db.doc(`${Collections.Customers}/${CLIENT}`).set(
        bodyOf(
          customerFixture({
            id: CLIENT,
            userId: FIXTURE_IDS.client,
            displayName: 'Private client name',
          }),
        ),
      ),
    ]);
  });

  function reconcile(enabled = true) {
    return reconcileVisitPoints({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => NOW,
      defaultLocationId: FIXTURE_IDS.location,
      ...memoryFlagsPorts(enabled ? [FlagName.LoyaltyPoints] : []),
    })(VISIT);
  }

  it('racing deliveries append one award, one compensation and one re-award', async () => {
    const completed = bodyOf(
      appointmentFixture({
        lifecycle: BookingLifecycle.complete(NOW),
        seats: [seatFixture({ outcome: WORKED })],
      }),
    );
    const race = async () => {
      const deliveries = await Promise.all([reconcile(), reconcile()]);
      expect(
        deliveries.map((result) => unwrapOk(result).written).sort(),
      ).toEqual([0, 1]);
    };
    await visit().set(completed);
    expect(unwrapOk(await reconcile(false))).toEqual({ written: 0 });
    expect((await account(CLIENT).get()).exists).toBe(false);
    await race();
    const first = (await row(CLIENT, 1).get()).data();
    expect(first).toMatchObject({
      customerId: CLIENT,
      appointmentId: VISIT,
      pointsDelta: 11,
    });
    await visit().set(
      bodyOf(appointmentFixture({ lifecycle: BookingLifecycle.pending(NOW) })),
    );
    await race();
    expect((await row(CLIENT, 2).get()).data()).toMatchObject({
      reverses: JournalEntryId.forEntry(CLIENT, 1),
      pointsDelta: -11,
      balanceAfter: 0,
    });
    await visit().set(completed);
    await race();
    expect((await row(CLIENT, 1).get()).data()).toEqual(first);
    expect((await account(CLIENT).get()).data()).toMatchObject({
      seq: 3,
      version: 3,
      balance: 11,
      lifetimeEarned: 22,
      lifetimeAdjusted: -11,
    });
    expect((await db.collection(Collections.ClientJournal).get()).size).toBe(3);
  }, 60_000);

  it('does not expose guest details, reward anonymous guests or recreate an erased record', async () => {
    const erased = CustomerId.of('erased-guest');
    const guest = SeatLabel.of('Private guest label');
    await db.doc(`${Collections.Customers}/${erased}`).set(
      bodyOf(
        customerFixture({
          id: erased,
          userId: null,
          ...ErasureLifecycle.complete(ErasureLifecycle.begin(NOW), NOW),
        }),
      ),
    );
    await visit().set(
      bodyOf(
        appointmentFixture({
          lifecycle: BookingLifecycle.complete(NOW),
          subjectCustomerIds: [CLIENT, erased],
          seats: [
            seatFixture({ outcome: WORKED }),
            seatFixture({
              seatId: SeatId.of('erased-seat'),
              occupant: SeatOccupant.walkIn(erased, guest),
              outcome: WORKED,
            }),
            seatFixture({
              seatId: SeatId.of('anonymous-seat'),
              occupant: SeatOccupant.anonymous(guest),
              outcome: WORKED,
            }),
          ],
        }),
      ),
    );
    expect(unwrapOk(await reconcile())).toEqual({ written: 1 });
    expect((await account(erased).get()).exists).toBe(false);
    expect((await db.collection(Collections.ClientJournal).get()).size).toBe(1);
    const emitted = JSON.stringify([
      (await row(CLIENT, 1).get()).data(),
      (await account(CLIENT).get()).data(),
    ]);
    for (const secret of [erased, guest, 'Private client name']) {
      expect(emitted).not.toContain(secret);
    }
  }, 60_000);
});
