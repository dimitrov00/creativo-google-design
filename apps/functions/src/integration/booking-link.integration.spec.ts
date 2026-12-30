import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingLinkChannel,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import {
  readBookingLinkReport,
  trackBookingLink,
  type TrackBookingLinkCommand,
} from '@creativo/domains/analytics/pipelines';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  barberFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY as today,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const projectId = 'demo-functions-link-report';
const host = process.env['FIRESTORE_EMULATOR_HOST'];
if (!host || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(host)) {
  throw new Error('Booking-link tests require a loopback Firestore emulator.');
}
const admin = registeredUserFixture({
  id: UserId.of('shop-admin'),
  roles: [Role.Admin],
});
const period = { callerUserId: admin.id, startDate: today, endDate: today };
const open: TrackBookingLinkCommand = {
  callerUserId: null,
  appointmentId: null,
  event: BookingLinkEvent.Open,
  serviceId: ids.service,
  barberId: ids.barber,
  attemptId: unwrapOk(ClientOperationId.parse('g07-tab-one-000000')),
};
const rival = {
  ...open,
  attemptId: unwrapOk(ClientOperationId.parse('g07-tab-two-000000')),
};
const confirm = (attempt: TrackBookingLinkCommand) => ({
  ...attempt,
  event: BookingLinkEvent.Confirmed,
  callerUserId: ids.client,
  appointmentId: ids.appointment,
});

describe('booking link conversion (local emulator only)', () => {
  let app: App;
  let db: Firestore;
  let track: ReturnType<typeof trackBookingLink>;
  let read: ReturnType<typeof readBookingLinkReport>;
  beforeAll(() => {
    app = initializeApp({ projectId }, projectId);
    db = getFirestore(app);
  });
  afterAll(async () => deleteApp(app));
  beforeEach(async () => {
    const cleared = await fetch(
      `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    const visit = appointmentFixture({
      revision: 0,
      bookedAtUtcMs: now,
      lifecycle: BookingLifecycle.confirm(now),
    });
    const batch = db.batch();
    for (const [collection, entity] of [
      [Collections.Locations, locationFixture()],
      [Collections.Barbers, barberFixture()],
      [Collections.Services, serviceFixture()],
      [Collections.Users, admin],
      [Collections.Users, registeredUserFixture({ id: ids.client })],
      [Collections.Appointments, visit],
    ] as const) {
      batch.create(db.collection(collection).doc(entity.id), bodyOf(entity));
    }
    await batch.commit();
    const ports = {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      hash: sha256Hex,
      nowUtcMs: () => now,
      defaultLocationId: ids.location,
      loadLocation: firestoreCatalogPorts(db).loadLocation,
    };
    track = trackBookingLink(ports);
    read = readBookingLinkReport(ports);
  });

  it('survives concurrent opens and two claims of one real visit, retaining only count data and temporary digests', async () => {
    const opens = await Promise.all([track(open), track(open)]);
    expect(opens.map((answer) => unwrapOk(answer).accepted)).toEqual([
      true,
      true,
    ]);
    expect(unwrapOk(await track(rival)).accepted).toBe(true);
    expect(
      unwrapOk(await track({ ...confirm(open), callerUserId: admin.id }))
        .accepted,
    ).toBe(false);
    const settled = await Promise.all([
      track(confirm(open)),
      track(confirm(rival)),
    ]);
    const accepted = settled.map((answer) => unwrapOk(answer).accepted);
    expect(accepted.filter(Boolean)).toHaveLength(1);
    expect(
      unwrapOk(await track(confirm(accepted[0] ? open : rival))).accepted,
    ).toBe(true);
    const report = unwrapOk(await read(period));
    expect(report.channels).toContainEqual({
      channel: BookingLinkChannel.Both,
      opens: 2,
      stale: 0,
      confirmed: 1,
    });
    for (const [collection, count] of [
      [Collections.BookingLinkAttempts, 2],
      [Collections.BookingLinkCredits, 1],
      [Collections.BookingLinkDays, 1],
    ] as const) {
      const rows = await db.collection(collection).get();
      expect(rows.size).toBe(count);
      for (const doc of rows.docs) {
        expect(doc.get('purgeAt')).toBeDefined();
        const body = JSON.stringify([doc.id, doc.data()]);
        for (const secret of [
          ids.appointment,
          ids.client,
          ids.service,
          ids.barber,
          open.attemptId,
          rival.attemptId,
          'Maria',
        ]) {
          expect(body).not.toContain(secret);
        }
      }
    }
    expect(
      (
        await db.collection(Collections.Appointments).doc(ids.appointment).get()
      ).get('revision'),
    ).toBe(0);
  }, 60_000);

  it('never promotes stale links, reports a demoted owner or treats corrupt counts as zeros', async () => {
    const removed = {
      ...open,
      serviceId: ServiceId.of('removed'),
      barberId: null,
    };
    expect(unwrapOk(await track(removed)).accepted).toBe(false);
    expect(
      unwrapOk(await track({ ...removed, event: BookingLinkEvent.Stale }))
        .accepted,
    ).toBe(true);
    expect(unwrapOk(await track(confirm(removed))).accepted).toBe(false);
    expect(unwrapOk(await read(period)).channels).toContainEqual({
      channel: BookingLinkChannel.Service,
      opens: 0,
      stale: 1,
      confirmed: 0,
    });
    const day = db
      .collection(Collections.BookingLinkDays)
      .doc(today + '__' + BookingLinkChannel.Service);
    await day.update({ confirmed: 1 });
    expect((await read(period)).ok).toBe(false);
    await day.update({ confirmed: 0 });
    await db
      .collection(Collections.Users)
      .doc(admin.id)
      .update({ roles: [Role.Sysadmin] });
    expect((await read(period)).ok).toBe(false);
  });
});
