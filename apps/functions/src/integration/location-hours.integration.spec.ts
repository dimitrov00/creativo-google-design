import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  appointmentFixture,
  locationFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  LocationClosureId,
  OperationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { LocationHoursEditSystem } from '@creativo/domains/team/systems';
import { setLocationHours } from '@creativo/domains/team/pipelines';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

// Use a dedicated demo database. A policy edit must never affect another
// test's availability, including when both tests execute simultaneously.
const PROJECT = 'demo-functions-location-hours';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error(
    'Location hours tests require a loopback Firestore emulator.',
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

it('rechecks intervening visits and commits only reviewed closures without altering the appointment', async () => {
  const owner = UserId.of('owner-hours');
  const shop = locationFixture();
  const appointment = appointmentFixture();
  const user = db.collection(Collections.Users).doc(owner);
  const location = db.collection(Collections.Locations).doc(shop.id);
  const closure = db
    .collection(Collections.LocationClosures)
    .doc(LocationClosureId.forDay(shop.id, FIXTURE_TODAY));
  const visit = db.collection(Collections.Appointments).doc(appointment.id);
  const audit = db.collection(Collections.AuditLog);
  await Promise.all([
    user.set(bodyOf(registeredUserFixture({ id: owner, roles: [Role.Admin] }))),
    location.set(bodyOf(shop)),
  ]);
  const run = setLocationHours({
    commit: firestoreCommitPlan(
      db,
      StoredDocumentSystem.guardOf,
      recordingTelemetry().log,
    ),
    nowUtcMs: () => FIXTURE_NOW_UTC_MS,
    hash: sha256Hex,
  });
  const request = {
    ...LocationHoursEditSystem.current(shop, FIXTURE_NOW_UTC_MS),
    closedDates: [FIXTURE_TODAY],
    adminUserId: owner,
    adminRoles: [Role.Admin],
    operationId: OperationId.of('hours-save-0123456789ab'),
  };
  const initial = unwrapOk(await run(request));
  expect(initial.affected).toEqual([]);
  await visit.set(bodyOf(appointment));
  expect(
    unwrapOk(await run({ ...request, reviewDigest: initial.reviewDigest }))
      .stale,
  ).toBe(true);
  expect((await closure.get()).exists).toBe(false);
  const preview = unwrapOk(await run(request));
  expect(preview.affected).toMatchObject([
    { id: appointment.id, localDate: FIXTURE_TODAY },
  ]);
  const save = { ...request, reviewDigest: preview.reviewDigest };
  const results = await Promise.all([run(save), run(save)]);
  for (const result of results) expect(unwrapOk(result).stale).toBe(false);
  expect((await closure.get()).data()).toMatchObject({
    locationId: shop.id,
    localDate: FIXTURE_TODAY,
  });
  expect((await location.get()).data()).toEqual({
    ...bodyOf(shop),
    writeOperationId: request.operationId,
  });
  expect((await visit.get()).data()).toEqual(bodyOf(appointment));
  expect((await audit.get()).size).toBe(1);
}, 60_000);
