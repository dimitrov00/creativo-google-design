import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  Collections,
  REMINDER_SWEEP_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { sweepReminders } from '@creativo/domains/notifications/pipelines';
import { ReminderSystem } from '@creativo/domains/notifications/systems';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-reminder-pages';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Reminder tests require a loopback Firestore emulator.');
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

it('resumes a full page of identical due instants after the cursor appointment disappears', async () => {
  const size = ReminderSystem.PAGE_SIZE;
  const now = FIXTURE_NOW_UTC_MS;
  const visits = db.collection(Collections.Appointments);
  const cursor = db
    .collection(Collections.BackfillJobs)
    .doc(REMINDER_SWEEP_DOC);
  const inbox = db
    .collection(Collections.Users)
    .doc(FIXTURE_IDS.client)
    .collection(Subcollections.Notifications);
  const batch = db.batch();
  const ids = Array.from({ length: size + 1 }, (_, index) =>
    AppointmentId.of('tie-' + String(index).padStart(3, '0')),
  );
  for (const id of ids) {
    const visit = appointmentFixture({
      id,
      utcEpochMs: UtcEpochMs.plusHours(now, 25),
    });
    batch.set(visits.doc(id), bodyOf(visit));
  }
  await batch.commit();
  const { log } = recordingTelemetry();
  const run = sweepReminders({
    commit: firestoreCommitPlan(db, StoredDocumentSystem.guardOf, log),
    nowUtcMs: () => now,
    hash: sha256Hex,
    log,
  });
  expect(unwrapOk(await run()).reminded).toBe(size);
  const last = ids[size - 1];
  if (!last) throw new Error('test page is empty');
  expect((await cursor.get()).data()).toMatchObject({
    remindedThroughUtcMs: now,
    remindedThroughAppointmentId: last,
  });
  await visits.doc(last).delete();
  expect(unwrapOk(await run()).reminded).toBe(1);
  expect(unwrapOk(await run()).reminded).toBe(0);
  expect(
    (await cursor.get()).data()?.['remindedThroughAppointmentId'],
  ).toBeNull();
  const sent = await inbox.limit(size + 2).get();
  expect(sent.docs.map((doc) => doc.get('appointmentId')).sort()).toEqual(ids);
}, 60_000);
