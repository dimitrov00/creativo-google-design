import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as NOW,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CompanionRevisionId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  CompanionAction,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { manageCompanion } from '@creativo/domains/loyalty/pipelines';
import { CompanionSystem } from '@creativo/domains/loyalty/systems';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-companion';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Companion tests need a loopback Firestore emulator.');
}
const admin = registeredUserFixture({
  id: UserId.of('pip-owner'),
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
const account = {
  ...loyaltyAccountFixtures.georgi.account,
  id: recipient.id,
  customerId: recipient.id,
};

describe('companion publication against Firestore transactions', () => {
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
    for (const user of [admin, member])
      batch.set(db.collection(Collections.Users).doc(user.id), bodyOf(user));
    batch.set(
      db.collection(Collections.Customers).doc(recipient.id),
      bodyOf(recipient),
    );
    batch.set(
      db.collection(Collections.LoyaltyAccounts).doc(account.id),
      bodyOf(account),
    );
    await batch.commit();
  });
  afterAll(async () => deleteApp(app));

  it('accepts one simultaneous change, protects the editor and leaves points untouched', async () => {
    const run = manageCompanion({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => NOW,
      ...memoryFlagsPorts([FlagName.LoyaltyPoints, FlagName.LoyaltySelfView]),
    });
    const owner = { callerUserId: admin.id, callerRoles: admin.roles };
    const client = { callerUserId: member.id, callerRoles: member.roles };
    const current = {
      ...client,
      companionAction: CompanionAction.Current,
      customerId: recipient.id,
    } as const;
    const inspect = {
      ...owner,
      companionAction: CompanionAction.Inspect,
    } as const;
    expect(unwrapOk(await run(current))).toEqual({
      companionAction: CompanionAction.Current,
      companionStyle: CompanionStyle.Dapper,
    });
    expect(unwrapErr(await run({ ...inspect, ...client })).errorCode).toBe(
      PipelineErrorCode.Unauthenticated,
    );
    const first = {
      ...owner,
      ...CompanionSystem.initial,
      companionAction: CompanionAction.Publish,
      companionMode: CompanionMode.Fixed,
      fixedStyle: CompanionStyle.Sleeping,
    } as const;
    const other = { ...first, fixedStyle: CompanionStyle.Golden };
    const [a, b] = await Promise.all([run(first), run(other)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(unwrapErr(a.ok ? b : a).errorCode).toBe(
      PipelineErrorCode.CatalogChanged,
    );
    const accepted = a.ok ? first : other;
    const answer = unwrapOk(await run(inspect));
    expect(answer).toMatchObject({
      version: 1,
      fixedStyle: accepted.fixedStyle,
    });
    const rows = await db.collection(Collections.LoyaltyPolicies).get();
    expect(rows.size).toBe(2);
    const revision = rows.docs
      .find((doc) => doc.id === CompanionRevisionId.revision(1))
      ?.data();
    expect(revision).toMatchObject({
      version: 1,
      fixedStyle: accepted.fixedStyle,
      publishedBy: admin.id,
      publishedAtUtcMs: NOW,
    });
    expect(
      rows.docs.find((doc) => doc.id === CompanionRevisionId.HEAD)?.data(),
    ).toEqual(revision);
    expect(unwrapOk(await run(current))).toEqual({
      companionAction: CompanionAction.Current,
      companionStyle: accepted.fixedStyle,
    });
    expect(
      (
        await db.collection(Collections.LoyaltyAccounts).doc(account.id).get()
      ).data(),
    ).toEqual(bodyOf(account));
  }, 60_000);
});
