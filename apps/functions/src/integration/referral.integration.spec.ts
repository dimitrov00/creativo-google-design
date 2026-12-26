import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { FlagName } from '@creativo/domains/contracts/components';
import { ReferralReward } from '@creativo/domains/loyalty/components';
import { SeatOutcome } from '@creativo/domains/booking/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  AppointmentId,
  CustomerId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  createInvitation,
  redeemInvitation,
} from '@creativo/domains/team/pipelines';
import { trackReferrals } from '@creativo/domains/loyalty/pipelines';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { loyaltyCatalogFixture } from '@creativo/domains/loyalty/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * Refer a friend against the REAL Firestore emulator, over the production
 * adapters: an invitation made, accepted, followed by the friend's visit and
 * paid. It pays points, and what a fake would flatter is exactly what keeps
 * it honest — two deliveries of one visit racing, and six friends' first
 * visits racing for five rewards over a query inside the transaction.
 *
 * Emulator-only by construction: refuses to run without a local
 * `FIRESTORE_EMULATOR_HOST`, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-referral';

const EMULATOR = (process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080');
if (!EMULATOR.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const recordOf = (userId: UserId) => CustomerId.forUser(userId, sha256Hex);
const INVITER = registeredUserFixture({
  id: UserId.of('u-inviter'),
  firstName: 'Иван',
});
const friendAt = (n: number): User =>
  registeredUserFixture({ id: UserId.of(`u-friend-${n}`), firstName: `F${n}` });

describe('refer a friend (emulator)', () => {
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
      `http://${EMULATOR}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    const location = locationFixture();
    await Promise.all([
      db.doc(`${Collections.Users}/${INVITER.id}`).set(bodyOf(INVITER)),
      db.doc(`${Collections.Locations}/${location.id}`).set(bodyOf(location)),
      ...loyaltyCatalogFixture().tiers.map((tier) =>
        db.doc(`${Collections.TierDefinitions}/${tier.id}`).set(bodyOf(tier)),
      ),
    ]);
  });

  function ports() {
    const telemetry = recordingTelemetry();
    return {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: () => FIXTURE_NOW_UTC_MS,
      hash: sha256Hex,
      ...firestoreCatalogPorts(db),
      defaultLocationId: FIXTURE_IDS.location,
      ...memoryFlagsPorts([
        FlagName.ReferralsInvitations,
        FlagName.LoyaltyPoints,
      ]),
      ...telemetry,
    };
  }

  const invite = async () =>
    unwrapOk(await createInvitation(ports())({ callerUserId: INVITER.id }));

  /** `friend` has a profile and says yes to the inviter's link. */
  async function accept(friend: User) {
    await db.doc(`${Collections.Users}/${friend.id}`).set(bodyOf(friend));
    const { invitationId } = await invite();
    return unwrapOk(
      await redeemInvitation(ports())({
        invitationId,
        refereeUserId: friend.id,
      }),
    );
  }

  /** The friend's one visit as it is now, stored. */
  async function visitIs(friend: User, outcome: SeatOutcome) {
    const customerId = recordOf(friend.id);
    const visit = appointmentFixture({
      id: AppointmentId.of(`visit-${friend.id}`),
      subjectCustomerIds: [customerId],
      seats: [
        {
          ...seatFixture({ outcome }),
          subjectCustomerId: customerId,
        } as ReturnType<typeof seatFixture>,
      ],
    });
    await db.doc(`${Collections.Appointments}/${visit.id}`).set(bodyOf(visit));
  }

  /** One delivery of the event a write of the friend's visit fires. */
  const track = async (friend: User) =>
    unwrapOk(
      await trackReferrals(ports())({ customerIds: [recordOf(friend.id)] }),
    );

  const accountOf = async (userId: UserId) =>
    (
      await db.doc(`${Collections.LoyaltyAccounts}/${recordOf(userId)}`).get()
    ).data();
  const ledger = async () =>
    (await db.collection(Collections.ClientJournal).get()).docs.map((doc) => [
      doc.get('customerId'),
      doc.get('labelCode'),
      doc.get('pointsDelta'),
    ]);
  const friendsOfInviter = async () =>
    (
      await db
        .collection(`${Collections.Users}/${INVITER.id}/invitedFriends`)
        .get()
    ).docs.map((doc) => doc.data());

  it('one link, one yes, and the first visit pays both people once', async () => {
    const friend = friendAt(1);
    const made = await invite();
    expect(await invite()).toEqual(made);

    const yes = await accept(friend);
    expect(yes).toEqual({
      invitationId: made.invitationId,
      inviterName: 'Иван',
      friendRewardPoints: ReferralReward.IN_FORCE.friendRewardPoints,
      referralStep: 'JOINED',
    });
    // A lost answer asked for again changes nothing.
    expect(await accept(friend)).toEqual(yes);
    expect(
      (
        await db.doc(`${Collections.Invitations}/${made.invitationId}`).get()
      ).get('redemptionCount'),
    ).toBe(1);

    await visitIs(friend, SeatOutcome.scheduled());
    await track(friend);
    const [booked] = await friendsOfInviter();
    expect(booked).toMatchObject({
      friendFirstName: 'F1',
      referralStep: 'BOOKED',
    });
    // The retention stamp is the adapter's; the inviter's copy names no id.
    expect(booked?.['purgeAt']).toBeDefined();
    expect(JSON.stringify(booked)).not.toContain(friend.id);
    expect(await ledger()).toEqual([]);

    await visitIs(friend, SeatOutcome.worked(FIXTURE_NOW_UTC_MS));
    // Two deliveries of one event, at the same time.
    const deliveries = await Promise.all([track(friend), track(friend)]);
    expect(deliveries.flatMap((one) => one.failures)).toEqual([]);
    expect(deliveries.map((one) => one.written).sort()).toEqual([0, 1]);

    expect(await friendsOfInviter()).toEqual([
      expect.objectContaining({
        referralStep: 'COMPLETED',
        referralRewardOutcome: 'PAID',
      }),
    ]);
    expect(await accountOf(INVITER.id)).toMatchObject({ balance: 30, seq: 1 });
    expect(await accountOf(friend.id)).toMatchObject({ balance: 20, seq: 1 });
    expect((await ledger()).sort()).toEqual(
      [
        [recordOf(INVITER.id), 'points.referral', 30],
        [recordOf(friend.id), 'points.invited', 20],
      ].sort(),
    );
  }, 60_000);

  it('six friends coming at once: five rewards for the inviter, one for each friend', async () => {
    const friends = Array.from({ length: 6 }, (_, n) => friendAt(n + 1));
    for (const friend of friends) {
      await accept(friend);
      await visitIs(friend, SeatOutcome.worked(FIXTURE_NOW_UTC_MS));
    }
    // Contended commits may give up; the trigger redelivers those.
    let waiting = friends;
    for (let attempt = 0; attempt < 6 && waiting.length > 0; attempt++) {
      const settled = await Promise.all(waiting.map(track));
      waiting = waiting.filter((_, at) => settled[at]?.failures.length !== 0);
    }
    expect(waiting).toEqual([]);

    const outcomes = (await friendsOfInviter()).map(
      (friend) => friend['referralRewardOutcome'],
    );
    expect(outcomes.sort()).toEqual([
      'OVER_LIMIT',
      'PAID',
      'PAID',
      'PAID',
      'PAID',
      'PAID',
    ]);
    expect(await accountOf(INVITER.id)).toMatchObject({ balance: 150, seq: 5 });
    for (const friend of friends) {
      expect(await accountOf(friend.id)).toMatchObject({ balance: 20, seq: 1 });
    }
  }, 60_000);
});
