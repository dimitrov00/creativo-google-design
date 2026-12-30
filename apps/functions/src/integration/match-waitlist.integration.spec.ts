import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingPolicy,
  BarberPreference,
  RequestedSubjectRole,
} from '@creativo/domains/booking/components';
import { Actor } from '@creativo/domains/identity/components';
import { DayWindows } from '@creativo/domains/scheduling/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import {
  CartLineId,
  UserId,
  AppointmentId,
  OperationId,
  Result,
  SeatKeyText,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { WaitlistError } from '@creativo/domains/waitlist/errors';
import {
  cancelWaitlist,
  expireWaitlistOffers,
  matchWaitlist,
  requestWaitlist,
} from '@creativo/domains/waitlist/pipelines';
import { bookAppointment } from '@creativo/domains/booking/pipelines';
import {
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
  minute,
  pinnedNowUtcMs,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { firestoreAccountPorts } from '../adapters/firestore-accounts.adapter';
import { sha256Hex, walkInKeyPorts } from '../adapters/crypto.adapter';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import { firestoreNotificationPorts } from '../adapters/firestore-notifications.adapter';
import { firestoreSchedulePorts } from '../adapters/firestore-schedules.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { firestoreWaitlistPorts } from '../adapters/firestore-waitlist.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * The waitlist matcher against the REAL Firestore emulator: a match is ONE
 * plan whose request read and notification `Create` share a transaction, so
 * two deliveries of one freed day overlapping — a redelivered trigger, two
 * busy writes of one afternoon — notify the person ONCE: the loser re-reads
 * a request no longer `OPEN`, or meets the deterministic notification id
 * already there.
 *
 * Emulator-only by construction: refuses to run without a local
 * `FIRESTORE_EMULATOR_HOST`, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-match-waitlist';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const OWNER = FIXTURE_IDS.client;
/** Tuesday, a day ahead of the pinned Monday 09:00. */
const DAY = localDate('2026-09-29');
const REQUEST = WaitlistRequestId.of('wl_integration');

const request: WaitlistRequest = {
  id: REQUEST,
  offerLocationId: null,
  offerLocalDate: null,
  offerExpiresAtUtcMs: null,
  offerSeats: [],
  ownerUserId: OWNER,
  locationId: null,
  localDates: [DAY],
  utcEpochMs: ZonedTimeSystem.startOfLocalDay(DAY, FIXTURE_TIME_ZONE),
  createdAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -86_400_000),
  cartSeats: [
    {
      seatKey: SeatKeyText.of('self'),
      lines: [
        {
          lineId: CartLineId.of('line-1'),
          seatKey: SeatKeyText.of('self'),
          serviceId: FIXTURE_IDS.service,
          variantId: null,
          barberId: null,
          locationId: null,
        },
      ],
    },
  ],
  cartNextSequence: 1,
  flexibleDays: [
    DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(720))]),
  ],
  ...WaitlistLifecycle.open(UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -86_400_000)),
};

describe('matchWaitlist (emulator)', () => {
  let db: Firestore;

  beforeAll(() => {
    const app =
      getApps().find((a) => a.name === PROJECT_ID) ??
      initializeApp({ projectId: PROJECT_ID }, PROJECT_ID);
    db = getFirestore(app);
  });

  afterAll(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  beforeEach(async () => {
    await fetch(
      `http://${EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    const writes: readonly (readonly [string, Record<string, unknown>])[] = [
      [
        `${Collections.Locations}/${FIXTURE_IDS.location}`,
        bodyOf(locationFixture()),
      ],
      [`${Collections.Barbers}/${FIXTURE_IDS.barber}`, bodyOf(barberFixture())],
      [
        `${Collections.Services}/${FIXTURE_IDS.service}`,
        bodyOf(serviceFixture({ offerings: [] })),
      ],
      [
        `${Collections.BarberSchedules}/${FIXTURE_IDS.barber}`,
        bodyOf(barberScheduleFixture()),
      ],
      [`${Collections.WaitlistRequests}/${REQUEST}`, bodyOf(request)],
    ];
    for (const [path, body] of writes) await db.doc(path).set(body);
  });

  /**
   * The matcher over the production adapters, as the composition root wires
   * it — the shop's zone read off the seeded default location (4A-11), the
   * catalogue adapter's `loadLocation`.
   */
  function ports() {
    const telemetry = recordingTelemetry();
    return {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      hash: sha256Hex,
      ...firestoreWaitlistPorts(db),
      ...firestoreSchedulePorts(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      ...firestoreCatalogPorts(db),
      ...firestoreNotificationPorts(db),
      nowUtcMs: pinnedNowUtcMs(),
      ...telemetry,
      loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
      defaultLocationId: FIXTURE_IDS.location,
    };
  }

  function run() {
    return matchWaitlist(ports());
  }

  const command = { localDate: DAY };

  async function inbox() {
    return (
      await db
        .collection(
          `${Collections.Users}/${OWNER}/${Subcollections.Notifications}`,
        )
        .get()
    ).docs.map((doc) => doc.data());
  }

  it('admits one simultaneous rejoin and a delayed withdrawal cannot cancel it', async () => {
    const join = requestWaitlist(ports());
    const leave = cancelWaitlist(ports());
    const ask = {
      locationId: FIXTURE_IDS.location,
      days: [DayWindows.wholeDay(DAY)],
      cart: {
        cartSeats: request.cartSeats,
        cartNextSequence: request.cartNextSequence,
      },
      priorWithdrawals: 0,
    };
    const original = unwrapOk(await join({ ownerUserId: OWNER, ask }));
    const withdrawal = { ...original, ownerUserId: OWNER };
    expect(await leave(withdrawal)).toEqual(Result.ok(original));

    const again = { ownerUserId: OWNER, ask: { ...ask, priorWithdrawals: 1 } };
    const replies = await Promise.all([join(again), join(again)]);
    const admitted = replies.flatMap((answer) =>
      answer.ok ? [answer.value.requestId] : [],
    );
    expect(admitted).toHaveLength(1);
    expect(replies).toContainEqual(Result.err(WaitlistError.alreadyWatching()));
    expect(admitted[0]).not.toBe(original.requestId);
    expect(await leave(withdrawal)).toEqual(Result.ok(original));
    const requests = db.collection(Collections.WaitlistRequests);
    expect(
      (await requests.doc(original.requestId).get()).get('waitlistStatus'),
    ).toBe(WaitlistStatus.Cancelled);
    const replacement = admitted[0];
    if (!replacement) throw new Error('Expected a new request');
    expect((await requests.doc(replacement).get()).get('waitlistStatus')).toBe(
      WaitlistStatus.Open,
    );
  });

  const deadline = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 300000);
  async function place(
    id: string,
    owner = OWNER,
    claim = true,
    now = FIXTURE_NOW_UTC_MS,
  ) {
    let minted = 0;
    return bookAppointment({
      ...ports(),
      ...walkInKeyPorts(() => 'walkin-integration-key'),
      ...firestoreAccountPorts(db),
      nowUtcMs: pinnedNowUtcMs(now),
      nextId: () => `id-${++minted}`,
    })({
      locationId: FIXTURE_IDS.location,
      localDate: DAY,
      seats: [
        {
          lineId: 'line-1',
          serviceId: FIXTURE_IDS.service,
          variantId: null,
          barberId: FIXTURE_IDS.barber,
          barberPreference: BarberPreference.Specific,
          startMinutes: 600,
          subject: { requestedSubjectRole: RequestedSubjectRole.Self },
        },
      ],
      attemptId: AppointmentId.of(id),
      operationId: OperationId.of(id),
      contact: null,
      repeatSeriesId: null,
      repeatEveryWeeks: null,
      repeatSlots: null,
      bookedFromAppointmentId: null,
      actor: Actor.user(owner),
      ownerUserId: owner,
      staffPlacement: false,
      ...(claim
        ? { waitlistRequestId: REQUEST, offerExpiresAtUtcMs: deadline }
        : { waitlistRequestId: null, offerExpiresAtUtcMs: null }),
    });
  }

  it('holds a chair through public and foreign claims, honours one owner tab and replays its attempt', async () => {
    const stranger = UserId.of('other');
    for (const id of [OWNER, stranger])
      await db.collection(Collections.Users).doc(id).set({
        firstName: 'Maria',
        lastName: 'Ivanova',
        phone: '+359888123456',
        email: null,
      });
    expect((await run()(command)).ok).toBe(true);
    expect((await place('foreign-claim', stranger)).ok).toBe(false);
    expect((await place('public-booking', stranger, false)).ok).toBe(false);
    expect((await place('at-expiry', OWNER, true, deadline)).ok).toBe(false);
    const tabs = await Promise.all([
      place('claim-tab-one'),
      place('claim-tab-two'),
    ]);
    expect(tabs.filter((r) => r.ok)).toHaveLength(1);
    expect(
      (await place(tabs[0]?.ok ? 'claim-tab-one' : 'claim-tab-two')).ok,
    ).toBe(true);
    expect((await db.collection(Collections.Appointments).get()).size).toBe(1);
    const history = await db
      .collection(Collections.WaitlistOutcomes)
      .doc(REQUEST)
      .get();
    expect(history.get('rounds')).toEqual([
      expect.objectContaining({
        appointmentId: tabs[0]?.ok ? 'claim-tab-one' : 'claim-tab-two',
        closedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
    expect(history.get('purgeAt')).toBeDefined();
    expect(JSON.stringify(history.data())).not.toContain('Maria');
    expect(
      (
        await db.collection(Collections.WaitlistRequests).doc(REQUEST).get()
      ).get('waitlistStatus'),
    ).toBe(WaitlistStatus.Booked);
  });

  it('serialises a claim against withdrawal so no chair is left held after either outcome', async () => {
    await db.collection(Collections.Users).doc(OWNER).set({
      firstName: 'Maria',
      lastName: 'Ivanova',
      phone: '+359888123456',
      email: null,
    });
    expect((await run()(command)).ok).toBe(true);
    const leave = cancelWaitlist(ports());
    const [claimed, left] = await Promise.all([
      place('claim-while-leaving'),
      leave({ requestId: REQUEST, ownerUserId: OWNER }),
    ]);
    expect([claimed, left].filter((reply) => reply.ok)).toHaveLength(1);
    const stored = await db
      .collection(Collections.WaitlistRequests)
      .doc(REQUEST)
      .get();
    expect(stored.get('waitlistStatus')).toBe(
      claimed.ok ? WaitlistStatus.Booked : WaitlistStatus.Cancelled,
    );
    expect(stored.get('offerSeats')).toEqual([]);
    expect(stored.get('offerExpiresAtUtcMs')).toBeNull();
    const history = await db
      .collection(Collections.WaitlistOutcomes)
      .doc(REQUEST)
      .get();
    expect(history.get('rounds')).toEqual([
      expect.objectContaining({
        appointmentId: claimed.ok ? 'claim-while-leaving' : null,
        closedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
    const day = await db
      .collection(Collections.BarberBusy)
      .doc(BusyKey.of(FIXTURE_IDS.barber, DAY))
      .get();
    expect(day.get('holds')).toEqual([]);
    expect((await db.collection(Collections.Appointments).get()).size).toBe(
      claimed.ok ? 1 : 0,
    );
  });

  it('skips the gap and a start too close to the break, then holds the second interval once', async () => {
    const intervals = [
      MinuteRange.of(minute(600), endMinute(780)),
      MinuteRange.of(minute(900), endMinute(1140)),
    ];
    await db
      .collection(Collections.WaitlistRequests)
      .doc(REQUEST)
      .update({ flexibleDays: [DayWindows.of(DAY, intervals)] });
    const opening = (at: number) =>
      run()({
        localDate: DAY,
        barberId: FIXTURE_IDS.barber,
        released: [MinuteRange.of(minute(at), endMinute(at + 15))],
      });
    for (const start of [765, 840]) {
      const result = await opening(start);
      expect(result.ok && result.value.notifiedRequestIds).toEqual([]);
    }
    expect(await inbox()).toEqual([]);
    const pair = await Promise.all([opening(900), opening(900)]);
    expect(
      pair.flatMap((r) => (r.ok ? r.value.notifiedRequestIds : [])),
    ).toEqual([REQUEST]);
    expect(await inbox()).toMatchObject([
      { notificationTopic: NotificationTopic.WaitlistMatch, startMinutes: 900 },
    ]);
  });

  // Two matchers contend on the winning hold and the other candidate's
  // eligibility record. Two sweeps then contend again on releasing that
  // hold. Allow the emulator's transaction retries to finish before the
  // next test clears and reuses this project's request and busy-day keys.
  it('orders two competitors for one slot and hands it off after a concurrent pair of expiry sweeps', async () => {
    const requests = db.collection(Collections.WaitlistRequests);
    const flexibleDays = [
      DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(630))]),
    ];
    await requests.doc(REQUEST).update({ flexibleDays });
    const later = WaitlistRequestId.of('wl_earlier_alphabetically');
    await requests.doc(later).set({
      ...bodyOf(request),
      flexibleDays,
      createdAtUtcMs: FIXTURE_NOW_UTC_MS,
      ownerUserId: UserId.of('other'),
    });
    const matches = await Promise.all([run()(command), run()(command)]);
    for (const match of matches) {
      expect(match).toMatchObject({ ok: true, value: { failures: [] } });
    }
    expect(
      matches.flatMap((match) => unwrapOk(match).notifiedRequestIds),
    ).toEqual([REQUEST]);
    expect((await requests.doc(REQUEST).get()).get('offerExpiresAtUtcMs')).toBe(
      deadline,
    );
    expect((await requests.doc(later).get()).get('waitlistStatus')).toBe(
      WaitlistStatus.Open,
    );
    const after = { ...ports(), nowUtcMs: pinnedNowUtcMs(deadline) };
    const sweep = expireWaitlistOffers(after);
    expect((await Promise.all([sweep(), sweep()])).every((r) => r.ok)).toBe(
      true,
    );
    expect((await requests.doc(REQUEST).get()).get('waitlistStatus')).toBe(
      WaitlistStatus.Open,
    );
    expect(await matchWaitlist(after)(command)).toMatchObject({
      ok: true,
      value: { notifiedRequestIds: [later], failures: [] },
    });
    const history = db.collection(Collections.WaitlistOutcomes);
    expect((await history.doc(REQUEST).get()).get('rounds')).toMatchObject([
      { expiresAtUtcMs: deadline, closedAtUtcMs: null, appointmentId: null },
    ]);
    expect((await history.doc(later).get()).get('rounds')).toMatchObject([
      {
        offeredAtUtcMs: deadline,
        expiresAtUtcMs: UtcEpochMs.plusMs(deadline, 300000),
      },
    ]);
    const busy = await db
      .collection(Collections.BarberBusy)
      .doc(BusyKey.of(FIXTURE_IDS.barber, DAY))
      .get();
    expect(busy.get('holds')).toEqual([
      {
        startMinutes: 600,
        endMinutes: 630,
        expiresAtUtcMs: UtcEpochMs.plusMs(deadline, 300000),
      },
    ]);
  }, 60_000);

  it('notifies once across two overlapping deliveries of one freed day', async () => {
    const [first, second] = await Promise.all([run()(command), run()(command)]);
    for (const delivery of [first, second]) {
      expect(delivery).toMatchObject({ ok: true, value: { failures: [] } });
    }
    const told = [first, second].flatMap((answer) =>
      answer.ok ? answer.value.notifiedRequestIds : [],
    );
    expect(told).toEqual([REQUEST]);
    const notifications = await inbox();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      notificationTopic: NotificationTopic.WaitlistMatch,
      waitlistRequestId: REQUEST,
      localDate: DAY,
      startMinutes: 600,
      sentAtUtcMs: FIXTURE_NOW_UTC_MS,
      readAtUtcMs: null,
    });
    // The TTL root, stamped by the commit plan (F1-7).
    expect(notifications[0]?.['purgeAt']).toBeDefined();
    const stored = (
      await db.collection(Collections.WaitlistRequests).doc(REQUEST).get()
    ).data();
    expect(stored?.['waitlistStatus']).toBe(WaitlistStatus.Matched);
    const history = await db
      .collection(Collections.WaitlistOutcomes)
      .doc(REQUEST)
      .get();
    expect(history.get('rounds')).toHaveLength(1);
    expect(history.get('eligibleDays')).toHaveLength(1);
    expect(stored).not.toHaveProperty('rounds');
  });

  it('tells nobody again on a later redelivery — the request is no longer OPEN', async () => {
    await run()(command);
    const again = await run()(command);
    expect(again).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [],
        failures: [],
        attemptFailure: null,
      },
    });
    expect(await inbox()).toHaveLength(1);
  });
});
