import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  BOOKING_POLICY_DOC,
  Collections,
} from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_NOW_UTC_MS,
  hourCount,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { OperationId, UserId } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { BookingPolicyCall } from '@creativo/domains/team/components';
import { setBookingPolicy } from '@creativo/domains/team/pipelines';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

// Use a dedicated demo database. A policy edit must never affect another
// test's availability, including when both tests execute simultaneously.
const PROJECT = 'demo-functions-booking-policy';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error(
    'Booking policy tests require a loopback Firestore emulator.',
  );
}
let app: App;
let db: Firestore;
beforeAll(async () => {
  app = initializeApp({ projectId: PROJECT }, PROJECT);
  db = getFirestore(app);
  const cleared = await fetch(
    `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  expect(cleared.ok).toBe(true);
});
afterAll(async () => deleteApp(app));

it('accepts one of two owner previews, leaves the visit untouched and records one decision', async () => {
  const owner = UserId.of('owner-policy');
  const current = BookingPolicy.DEFAULT;
  const appointment = appointmentFixture();
  const user = db.collection(Collections.Users).doc(owner);
  const settings = db.collection(Collections.Settings).doc(BOOKING_POLICY_DOC);
  const visit = db.collection(Collections.Appointments).doc(appointment.id);
  const audit = db.collection(Collections.AuditLog);
  await Promise.all([
    user.set(bodyOf(registeredUserFixture({ id: owner, roles: [Role.Admin] }))),
    settings.set({ ...current, writeOperationId: null }),
    visit.set(bodyOf(appointment)),
  ]);
  const run = setBookingPolicy({
    commit: firestoreCommitPlan(
      db,
      StoredDocumentSystem.guardOf,
      recordingTelemetry().log,
    ),
    nowUtcMs: () => FIXTURE_NOW_UTC_MS,
    hash: sha256Hex,
  });
  const preview = (horizonMonths: number) => ({
    ...BookingPolicyCall.request(current, {
      ...current,
      horizonMonths,
      cancellationWindowHours: hourCount(6),
    }),
    adminUserId: owner,
    adminRoles: [Role.Admin],
    operationId: OperationId.of('policy-preview-000' + horizonMonths),
  });
  const first = preview(4);
  const second = preview(5);
  const results = await Promise.all([run(first), run(second)]);
  const stale = results.map((result) => unwrapOk(result).stale);
  expect(stale.filter(Boolean)).toHaveLength(1);
  const winner = stale[0] ? second : first;
  expect(unwrapOk(await run(winner))).toEqual({ stale: false });
  await user.update({ roles: [Role.Barber] });
  expect((await run(winner)).ok).toBe(false);
  expect((await settings.get()).data()).toEqual({
    ...current,
    horizonMonths: winner.horizonMonths,
    cancellationWindowHours: 6,
    writeOperationId: winner.operationId,
  });
  const unchanged = (await visit.get()).data();
  expect(unchanged).toEqual(bodyOf(appointment));
  expect(unchanged?.['agreedCancellationWindowHours']).toBe(24);
  const rows = await audit.get();
  expect(rows.size).toBe(1);
  expect(rows.docs[0]?.data()).toMatchObject({
    auditOperationId: winner.operationId,
    governedFields: ['horizonMonths', 'cancellationWindowHours'],
  });
}, 60_000);
