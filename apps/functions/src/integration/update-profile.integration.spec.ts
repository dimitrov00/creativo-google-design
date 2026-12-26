import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  type Firestore,
  type Timestamp,
  getFirestore,
} from 'firebase-admin/firestore';
import { AuditAction } from '@creativo/domains/governance/components';
import { Email } from '@creativo/domains/foundation/components';
import { CustomerId, UserId } from '@creativo/domains/foundation/primitives';
import { AccountsErrorCode } from '@creativo/domains/identity/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  type UpdateProfileCommand,
  updateProfile,
} from '@creativo/domains/identity/pipelines';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  customerFixture,
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  FIXTURE_NOW_UTC_MS,
  pinnedNowUtcMs,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * `updateProfile` against the REAL Firestore emulator (identity flip (2),
 * F2-5; Phase 4a 4A-16): ONE root-key update of the five owner keys, the
 * search keys from the STORED contact and the `profileEditedAtUtcMs` marker,
 * beside ONE audit row credited to the USER in the same transaction (the
 * profile trigger skips the event the marker names); an identical second
 * call writes nothing; a provisioned stub is refused, untouched.
 *
 * Emulator-only by construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-update-profile';

const FIRESTORE_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!FIRESTORE_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const UID = UserId.of('u-client');
const MAIL = Email.of('maria@example.com');

/** Two snapshots' update times are the same instant — the document was not rewritten. */
function sameUpdate(
  a: { readonly updateTime?: Timestamp },
  b: { readonly updateTime?: Timestamp },
): boolean {
  return (
    a.updateTime !== undefined &&
    b.updateTime !== undefined &&
    a.updateTime.isEqual(b.updateTime)
  );
}

const rename: UpdateProfileCommand = {
  callerUserId: UID,
  edits: { firstName: 'Mariya', lastName: null, birthDate: null },
  // The optional transport id (RU-21): none sent.
  operationId: null,
};

describe('updateProfile (emulator)', () => {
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
      `http://${FIRESTORE_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
  });

  function run(cmd: UpdateProfileCommand) {
    const telemetry = recordingTelemetry();
    return updateProfile({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      hash: sha256Hex,
      ...telemetry,
    })(cmd);
  }

  const doc = () => db.doc(`${Collections.Users}/${UID}`).get();
  const auditRows = async () =>
    (await db.collection(Collections.AuditLog).get()).docs.map((row) =>
      row.data(),
    );

  it('writes once — the names and the search keys re-derived from the STORED contact, every other key kept', async () => {
    const maria = registeredUserFixture({ email: MAIL });
    await db.doc(`${Collections.Users}/${UID}`).set(bodyOf(maria));
    expect(await run(rename)).toEqual({ ok: true, value: { changed: true } });
    expect((await doc()).data()).toEqual({
      ...bodyOf(maria),
      firstName: 'Mariya',
      ...SearchFieldsSystem.searchFields(
        'Mariya',
        'Petrova',
        maria.phone,
        maria.email,
      ),
      profileEditedAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    // ONE row, the user's own edit, written in the same transaction.
    expect(await auditRows()).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.ProfileUpdated,
        actorRole: 'USER',
        actorUserId: UID,
        recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
        // No transport id was sent (RU-21): the row names no operation (WS-4.4).
        auditOperationId: null,
      }),
    ]);
  });

  it('the client record takes the new name in the same transaction (owner ruling 2026-12-25) — a second call rewrites neither', async () => {
    const maria = registeredUserFixture({ email: MAIL });
    const record = customerFixture({
      id: CustomerId.forUser(UID, sha256Hex),
      email: MAIL,
    });
    await db.doc(`${Collections.Users}/${UID}`).set(bodyOf(maria));
    const recordRef = db.doc(`${Collections.Customers}/${record.id}`);
    await recordRef.set(bodyOf(record));
    await run(rename);
    const synced = await recordRef.get();
    expect(synced.data()).toEqual({
      ...bodyOf(record),
      displayName: 'Mariya Petrova',
      ...SearchFieldsSystem.searchFields(
        'Mariya',
        'Petrova',
        maria.phone,
        maria.email,
      ),
    });
    expect(
      synced.updateTime?.isEqual((await doc()).updateTime as Timestamp),
    ).toBe(true);
    await run(rename);
    expect(sameUpdate(await recordRef.get(), synced)).toBe(true);
  });

  it('writes nothing for an identical second call', async () => {
    await db
      .doc(`${Collections.Users}/${UID}`)
      .set(bodyOf(registeredUserFixture({ email: MAIL })));
    await run(rename);
    const first = await doc();
    expect(await run(rename)).toEqual({ ok: true, value: { changed: false } });
    const second = await doc();
    expect(sameUpdate(second, first)).toBe(true);
    expect(await auditRows()).toHaveLength(1);
  });

  it('refuses a provisioned stub as not found, untouched', async () => {
    const stub = provisionedUserFixture();
    await db.doc(`${Collections.Users}/${UID}`).set(bodyOf(stub));
    const before = await doc();
    const answer = await run(rename);
    expect(!answer.ok && answer.error.errorCode).toBe(
      AccountsErrorCode.UpdateProfileNotFound,
    );
    expect(sameUpdate(await doc(), before)).toBe(true);
    expect(await auditRows()).toEqual([]);
  });
});
