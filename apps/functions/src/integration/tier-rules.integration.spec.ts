import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingLifecycle,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as NOW,
  FIXTURE_TODAY as TODAY,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  LocalDate,
  TierRevisionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { TierAction } from '@creativo/domains/loyalty/components';
import { manageTiers } from '@creativo/domains/loyalty/pipelines';
import { loyaltyCatalogFixture } from '@creativo/domains/loyalty/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-tier-rules';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Tier tests need a loopback Firestore emulator.');
}
const admin = registeredUserFixture({
  id: UserId.of('tier-owner'),
  roles: [Role.Admin],
});
const member = registeredUserFixture({
  id: FIXTURE_IDS.client,
  roles: [Role.Client],
});
const recipient = customerFixture({
  id: FIXTURE_IDS.customer,
  userId: member.id,
});

describe('tier revisions against real Firestore transactions', () => {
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
    const batch = db.batch();
    for (const tier of loyaltyCatalogFixture().tiers)
      batch.set(
        db.collection(Collections.TierDefinitions).doc(tier.id),
        bodyOf(tier),
      );
    for (const user of [admin, member])
      batch.set(db.collection(Collections.Users).doc(user.id), bodyOf(user));
    batch.set(
      db.collection(Collections.Customers).doc(recipient.id),
      bodyOf(recipient),
    );
    await batch.commit();
  });
  afterAll(async () => deleteApp(app));

  it('accepts one of two schedules and counts corrected worked visits without leaking audit details', async () => {
    let now = NOW;
    const run = manageTiers({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => now,
      ...memoryDefaultLocationPorts(),
      ...memoryLocationLoadPorts(
        memoryProgramsWorld({ locations: [locationFixture()] }),
      ),
      ...memoryFlagsPorts([FlagName.LoyaltyTiers, FlagName.LoyaltySelfView]),
    });
    const first = {
      callerUserId: admin.id,
      callerRoles: admin.roles,
      tierAction: TierAction.Schedule,
      baseVersion: 1,
      silver: 3,
      gold: 6,
      platinum: 15,
      effectiveFromLocalDate: LocalDate.addDays(TODAY, 1),
    } as const;
    const other = { ...first, silver: 4 };
    const [a, b] = await Promise.all([run(first), run(other)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const accepted = a.ok ? first : other;
    const answer = unwrapOk(await run(accepted));
    expect(answer.rules.map((r) => r.silver)).toEqual([6, accepted.silver]);
    const rows = await db.collection(Collections.LoyaltyPolicies).get();
    expect(rows.size).toBe(2);
    expect(
      rows.docs.find((doc) => doc.id === TierRevisionId.revision(2))?.data(),
    ).toMatchObject({
      version: 2,
      silver: accepted.silver,
      publishedBy: admin.id,
    });
    now = UtcEpochMs.plusDays(now, 1);
    const progress = () =>
      run({
        callerUserId: member.id,
        callerRoles: member.roles,
        tierAction: TierAction.Progress,
        customerId: recipient.id,
      });
    const visit = db
      .collection(Collections.Appointments)
      .doc(FIXTURE_IDS.appointment);
    await visit.set(
      bodyOf(
        appointmentFixture({
          lifecycle: BookingLifecycle.complete(NOW),
          seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
        }),
      ),
    );
    const verified = unwrapOk(await progress());
    expect(verified.visits).toBe(1);
    expect(verified.rules.map((r) => r.version)).toEqual([2]);
    expect(JSON.stringify(verified)).not.toContain('publishedBy');
    await visit.set(
      bodyOf(appointmentFixture({ lifecycle: BookingLifecycle.pending(NOW) })),
    );
    expect(unwrapOk(await progress()).visits).toBe(0);
  }, 60_000);
});
