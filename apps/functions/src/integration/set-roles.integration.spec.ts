import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, getAuth } from 'firebase-admin/auth';
import {
  type DocumentReference,
  type Firestore,
  getFirestore,
} from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  AccountLifecycle,
  Actor,
  Role,
} from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditTargetRef,
  GovernedCollection,
} from '@creativo/domains/governance/components';
import {
  BarberLinkRequest,
  type RolesCall,
  StaffPermissions,
} from '@creativo/domains/team/components';
import {
  AuditResourceId,
  BarberId,
  OperationId,
  TenantId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { GovernanceErrorCode } from '@creativo/domains/governance/errors';
import {
  BARBER_LINK_DOC,
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  BarberPhotoSystem,
  StaffAccessSystem,
} from '@creativo/domains/team/systems';
import { RegistrationSystem } from '@creativo/domains/identity/systems';
import { StaffAnalyticsSystem } from '@creativo/domains/analytics/systems';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { auditDocumentChange } from '@creativo/domains/governance/pipelines';
import { setRoles } from '@creativo/domains/team/pipelines';
import { barberFixture } from '@creativo/domains/booking/testing';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  pinnedNowUtcMs,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  authClaimsPorts,
  authSessionRevokePorts,
} from '../adapters/auth-claims.adapter';
import { randomUuid, sha256Hex } from '../adapters/crypto.adapter';
import { firestoreAuditPorts } from '../adapters/firestore-audit.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import {
  storageObjectPorts,
  storedObjectCopyPorts,
} from '../adapters/storage-objects.adapter';
import { decodeDocumentChangeEvent } from '../wire/triggers.wire';

/**
 * `setRoles` against the REAL Firestore and Auth emulators (security
 * hardening S-WS-E, S-DEP-6), over the real commit adapter and the real
 * session revocation (`authSessionRevokePorts`): an admin promotes a client
 * to barber — `users.roles` is written in dictionary order with exactly ONE
 * `PROFILE_ROLES_CHANGED` row whose ids match, in the same commit; the
 * target's sessions are revoked (its `tokensValidAfterTime` moves forward;
 * a separate case proves, through the same revoke adapter, that the ID
 * token of a sign-in before the revoke then fails the Admin SDK's
 * revocation check — on the emulator's default project, where its REST
 * sign-in lands);
 * the profile trigger, handed the write's before / after image, plans NO
 * second row (the `profileEditedAtUtcMs` marker, S-RU-12); a custom token
 * minted through the real claims path afterwards carries the written roles
 * (S-RU-10). One's own account without `admin`, a `sysadmin` target and an
 * `ERASED` target are refused with nothing written; a target with no Auth
 * user has its roles written and its revoke treated as done. An admin's
 * own account takes `barber` and a link (staff permissions P9) — one
 * document read once as caller and target — and their sessions are left
 * alone. A link is followed by its photo, over the real Storage adapters
 * (one photo per barber, F6): a record with a photo gives it to the
 * account; a record without one takes the account's measured avatar, in
 * one commit with its own row.
 *
 * The Auth emulator never fails an Admin revoke, so the failed revoke is
 * the pipeline spec's (`set-roles.pipeline.spec.ts`). Emulator-only by
 * construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-set-roles';

const FIRESTORE_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
const AUTH_HOST = (process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??=
  '127.0.0.1:9099');
const STORAGE_HOST = (process.env['FIREBASE_STORAGE_EMULATOR_HOST'] ??=
  '127.0.0.1:9199');
if (
  ![FIRESTORE_HOST, AUTH_HOST, STORAGE_HOST].every((host) =>
    host.includes('127.0.0.1'),
  )
) {
  throw new Error('Refusing to run outside the local emulators.');
}
/** This spec's own bucket in the Storage emulator — no other spec's objects. */
const BUCKET = 'demo-functions-set-roles.appspot.com';

const ADMIN = UserId.of('u-admin');
const TARGET = UserId.of('u-client');
const OPERATION = OperationId.of('operation-0123456789ab');
const TENANT = TenantId.of('creativo');
/** The barber record the promotion links the account to. */
const IVAN = BarberId.of('ivan');
const IVAN_LOCK = `${Collections.Barbers}/${IVAN}/${Subcollections.Restricted}/${BARBER_LINK_DOC}`;
/** The project the Auth emulator answers API-key REST calls from (`emulators:exec --project`). */
const REST_PROJECT_ID = 'demo-creativo-test';
const REST_APP = 'set-roles-sessions';
/** The session proof's own account in that project — no other spec's uid. */
const SESSION_USER = UserId.of('u-set-roles-session');
/** The Auth emulator takes any API key; this one is a public placeholder. */
const API_KEY = 'demo-api-key';

/** A JWT's payload segment, decoded — the emulator's tokens are unsigned. */
function payloadOf(token: string): Record<string, unknown> {
  const segment = token.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

/** An identitytoolkit REST call to the Auth emulator: its status and body. */
async function identityToolkit(
  method: string,
  body: Record<string, unknown>,
): Promise<{
  readonly status: number;
  readonly body: Record<string, unknown>;
}> {
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/${method}?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  return { status: response.status, body: await response.json() };
}

describe('setRoles (emulator)', () => {
  let db: Firestore;
  let auth: Auth;
  let bucket: ReturnType<ReturnType<typeof getStorage>['bucket']>;

  beforeAll(() => {
    const app =
      getApps().find((a) => a.name === PROJECT_ID) ??
      initializeApp(
        { projectId: PROJECT_ID, storageBucket: BUCKET },
        PROJECT_ID,
      );
    db = getFirestore(app);
    auth = getAuth(app);
    bucket = getStorage(app).bucket(BUCKET);
  });

  afterAll(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  beforeEach(async () => {
    await fetch(
      `http://${FIRESTORE_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    await fetch(
      `http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`,
      { method: 'DELETE' },
    );
    await bucket.deleteFiles({ force: true });
    await db
      .doc(`${Collections.Users}/${ADMIN}`)
      .set(bodyOf(registeredUserFixture({ id: ADMIN, roles: [Role.Admin] })));
    await db
      .doc(`${Collections.Barbers}/${IVAN}`)
      .set(bodyOf(barberFixture({ id: IVAN })));
  });

  /** The target's stored account — a registered client unless a case says otherwise. */
  const seedTarget = (overrides: Partial<User> = {}) =>
    db
      .doc(`${Collections.Users}/${TARGET}`)
      .set(bodyOf(registeredUserFixture({ id: TARGET, ...overrides })));

  const run = (
    targetUserId: UserId = TARGET,
    roles: readonly Role[] = [Role.Barber, Role.Client],
    nowUtcMs: UtcEpochMs = FIXTURE_NOW_UTC_MS,
    guard: RolesCall.WireGuard = {},
    operationId: OperationId = OPERATION,
  ) => {
    const telemetry = recordingTelemetry();
    return setRoles({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(nowUtcMs),
      hash: sha256Hex,
      nextId: randomUuid,
      ...authSessionRevokePorts(auth),
      ...storedObjectCopyPorts(bucket),
      deleteStoredObject: storageObjectPorts(bucket).deleteStoredObject,
      ...telemetry,
    })({
      adminUserId: ADMIN,
      adminRoles: [Role.Admin],
      targetUserId,
      roles,
      // Granting the barber role names the record the account is; a set
      // without it asks nothing of the link (the server clears it).
      ...(roles.includes(Role.Barber)
        ? BarberLinkRequest.set(IVAN)
        : BarberLinkRequest.KEEP),
      ...guard,
      operationId,
    });
  };

  const targetRef = (): DocumentReference =>
    db.doc(`${Collections.Users}/${TARGET}`);
  /** Every `auditLog` document as `[id, body]`. */
  const auditRows = async (): Promise<
    readonly (readonly [string, Record<string, unknown>])[]
  > =>
    (await db.collection(Collections.AuditLog).get()).docs.map(
      (doc) => [doc.id, doc.data()] as const,
    );

  it('an admin promotes a client to barber: the roles in dictionary order and ONE PROFILE_ROLES_CHANGED row in the same commit, then the sessions revoked', async () => {
    await seedTarget();
    await auth.createUser({ uid: TARGET });
    // A fresh emulator account has never been revoked: no
    // `tokensValidAfterTime` yet.
    expect((await auth.getUser(TARGET)).tokensValidAfterTime).toBeUndefined();

    const before = await targetRef().get();
    const answer = await run();
    const after = await targetRef().get();

    expect(answer).toEqual({
      ok: true,
      value: {
        targetUserId: TARGET,
        roles: [Role.Client, Role.Barber],
        rolesChanged: true,
        linkedBarberId: IVAN,
        linkChanged: true,
      },
    });
    expect(after.data()).toMatchObject({
      roles: [Role.Client, Role.Barber],
      linkedBarberId: IVAN,
      profileEditedAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    // The record's lock names the account, in the same commit.
    expect((await db.doc(IVAN_LOCK).get()).data()).toEqual({
      linkedUserId: TARGET,
    });

    // Exactly ONE row, its ids matching the act: credited to the admin over
    // the STORED roles, targeted at the account, on users/<uid>, the roles as tags.
    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[1]).toMatchObject({
      auditAction: AuditAction.ProfileRolesChanged,
      ...Actor.admin(ADMIN),
      ...AuditTargetRef.user(TARGET),
      resourceId: AuditResourceId.forUser(TARGET),
      auditOperationId: OPERATION,
      recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
      profileFields: ['roles', 'linkedBarberId'],
      profileRolesFrom: [Role.Client],
      profileRolesTo: [Role.Client, Role.Barber],
      profileLinkedBarberIdFrom: null,
      profileLinkedBarberIdTo: IVAN,
    });
    const serialised = JSON.stringify(rows);
    for (const value of ['Maria', 'Petrova']) {
      expect(serialised, value).not.toContain(value);
    }

    // The target's sessions are revoked: its tokens are now valid only from
    // the revoke on (the refusal of a live session is the next case's).
    const revokedFrom = Date.parse(
      (await auth.getUser(TARGET)).tokensValidAfterTime ?? '',
    );
    expect(Number.isFinite(revokedFrom)).toBe(true);

    // The profile trigger over the same write plans NO second row (S-RU-12).
    const telemetry = recordingTelemetry();
    const audited = await auditDocumentChange({
      ...firestoreAuditPorts(db, telemetry),
      hash: sha256Hex,
      nowUtcMs: pinnedNowUtcMs(),
    })(
      decodeDocumentChangeEvent(GovernedCollection.Users, {
        id: 'evt-roles-change',
        time: '2026-09-28T06:00:00.000Z',
        params: { docId: TARGET },
        data: { before, after },
        authType: 'service_account',
      }),
    );
    expect(audited).toEqual({ ok: true, value: { rows: 0 } });
    expect(await auditRows()).toHaveLength(1);

    // The next sign-in's claims come from the written roles (S-RU-10): a
    // custom token minted through the real claims path carries them.
    const stored = after.data() as User;
    const minted = await authClaimsPorts(auth).mintCustomToken(
      TARGET,
      RegistrationSystem.claimsFor(
        stored.registrationState,
        stored.roles,
        TENANT,
      ),
    );
    expect(minted.ok).toBe(true);
    if (minted.ok) {
      expect(payloadOf(minted.value)['claims']).toMatchObject({
        roles: [Role.Client, Role.Barber],
      });
    }
  });

  it('the revoke refuses a live session: the ID token of a sign-in before it fails the revocation check', async () => {
    // The Auth emulator answers every API-key REST call (the sign-in) from
    // its default project (firebase-tools `getProjectIdByApiKey`), so this
    // proof runs there, through the SAME revoke adapter the callable wires,
    // on an account of its own.
    const sessionsApp =
      getApps().find((a) => a.name === REST_APP) ??
      initializeApp({ projectId: REST_PROJECT_ID }, REST_APP);
    const sessions = getAuth(sessionsApp);
    await sessions.deleteUser(SESSION_USER).catch(() => undefined);
    const signedIn = await identityToolkit('accounts:signInWithCustomToken', {
      token: await sessions.createCustomToken(SESSION_USER),
      returnSecureToken: true,
    });
    expect(signedIn.status).toBe(200);
    const idToken = String(signedIn.body['idToken']);
    // The revocation check a server runs (`checkRevoked`) admits it ...
    await expect(sessions.verifyIdToken(idToken, true)).resolves.toMatchObject({
      uid: SESSION_USER,
    });
    // ... the revoke lands at least one second later (whole-second
    // `validSince`) ...
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(
      await authSessionRevokePorts(sessions).revokeRefreshTokens(SESSION_USER),
    ).toEqual({ ok: true, value: undefined });
    // ... and from then on refuses the same token. (Google refusing the
    // refresh itself is its documented behaviour; the emulator checks no
    // refresh against the revoke.)
    await expect(sessions.verifyIdToken(idToken, true)).rejects.toMatchObject({
      code: 'auth/id-token-revoked',
    });
    await sessions.deleteUser(SESSION_USER);
  });

  it('a target with no Auth user: the roles are written and the revoke is treated as done', async () => {
    await seedTarget();
    const answer = await run();
    expect(answer.ok).toBe(true);
    expect((await targetRef().get()).data()?.['roles']).toEqual([
      Role.Client,
      Role.Barber,
    ]);
    expect(await auditRows()).toHaveLength(1);
  });

  it('only one of two concurrent changes reviewed against the same account can commit', async () => {
    await seedTarget();
    const reviewed = {
      expectedRoles: [Role.Client],
      expectedLinkedBarberId: null,
    };
    const results = await Promise.all([
      run(TARGET, [Role.Client, Role.Barber], FIXTURE_NOW_UTC_MS, reviewed),
      run(
        TARGET,
        [Role.Client, Role.Receptionist],
        UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 1),
        reviewed,
        OperationId.of('operation-competing-desk'),
      ),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, error: { errorCode: GovernanceErrorCode.RolesInvalid } },
    ]);
    const barberWon = results[0].ok;
    expect((await targetRef().get()).data()).toMatchObject({
      roles: [Role.Client, barberWon ? Role.Barber : Role.Receptionist],
      linkedBarberId: barberWon ? IVAN : null,
    });
    expect((await db.doc(IVAN_LOCK).get()).data()).toEqual(
      barberWon ? { linkedUserId: TARGET } : undefined,
    );
    expect(await auditRows()).toHaveLength(1);
  });

  it('checks both roles and barber link before removing a role or revoking a session', async () => {
    const expectedRoles = [Role.Client, Role.Barber];
    await seedTarget({ roles: expectedRoles, linkedBarberId: IVAN });
    await db.doc(IVAN_LOCK).set({ linkedUserId: TARGET });
    await auth.createUser({ uid: TARGET });
    const before = (await targetRef().get()).data();
    const reviewed = { expectedRoles, expectedLinkedBarberId: IVAN };
    for (const stale of [
      { ...reviewed, expectedRoles: [Role.Barber] },
      { ...reviewed, expectedLinkedBarberId: null },
    ]) {
      expect(
        await run(TARGET, [Role.Client], FIXTURE_NOW_UTC_MS, stale),
      ).toEqual({
        ok: false,
        error: { errorCode: GovernanceErrorCode.RolesInvalid },
      });
    }
    expect((await targetRef().get()).data()).toEqual(before);
    expect((await db.doc(IVAN_LOCK).get()).data()).toEqual({
      linkedUserId: TARGET,
    });
    expect(await auditRows()).toEqual([]);
    expect((await auth.getUser(TARGET)).tokensValidAfterTime).toBeUndefined();

    expect(
      await run(TARGET, [Role.Client], FIXTURE_NOW_UTC_MS, reviewed),
    ).toMatchObject({
      ok: true,
      value: { rolesChanged: true, linkChanged: true },
    });
    expect((await targetRef().get()).data()).toMatchObject({
      roles: [Role.Client],
      linkedBarberId: null,
    });
    expect((await db.doc(IVAN_LOCK).get()).exists).toBe(false);
    expect(await auditRows()).toHaveLength(1);
    expect((await auth.getUser(TARGET)).tokensValidAfterTime).toBeDefined();
  });

  it('an admin links their own account to a barber record: roles, link, lock and ONE row — and their sessions are left alone', async () => {
    await auth.createUser({ uid: ADMIN });
    const adminRef = db.doc(`${Collections.Users}/${ADMIN}`);

    const answer = await run(ADMIN, [Role.Admin, Role.Barber]);

    expect(answer).toEqual({
      ok: true,
      value: {
        targetUserId: ADMIN,
        roles: [Role.Barber, Role.Admin],
        rolesChanged: true,
        linkedBarberId: IVAN,
        linkChanged: true,
      },
    });
    const stored = await adminRef.get();
    expect(stored.data()).toMatchObject({
      roles: [Role.Barber, Role.Admin],
      linkedBarberId: IVAN,
      profileEditedAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    expect((await db.doc(IVAN_LOCK).get()).data()).toEqual({
      linkedUserId: ADMIN,
    });

    // ONE row: the admin is the actor and the account it is about.
    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[1]).toMatchObject({
      auditAction: AuditAction.ProfileRolesChanged,
      ...Actor.admin(ADMIN),
      ...AuditTargetRef.user(ADMIN),
      resourceId: AuditResourceId.forUser(ADMIN),
      profileRolesFrom: [Role.Admin],
      profileRolesTo: [Role.Barber, Role.Admin],
      profileLinkedBarberIdFrom: null,
      profileLinkedBarberIdTo: IVAN,
    });

    // Nobody is signed out: the account has never been revoked.
    expect((await auth.getUser(ADMIN)).tokensValidAfterTime).toBeUndefined();

    // The stored account is now a barber's too: it is a staff member
    // linked to the record, and analytics admits its own scope. (The
    // callable itself, driven with the un-refreshed token, is
    // `staff-permissions.integration.spec.ts`.)
    const staff = StaffAccessSystem.staffOf(
      { id: ADMIN, ...stored.data() } as User,
      FIXTURE_NOW_UTC_MS,
    );
    expect(staff.ok).toBe(true);
    const access =
      staff.ok &&
      StaffAccessSystem.accessOf(
        StaffPermissions.UNSET,
        StaffCapability.Analytics,
        staff.value,
      );
    expect(access).toEqual({ accessScope: 'ALL', linkedBarberId: IVAN });
    expect(
      access &&
        StaffAnalyticsSystem.scopeOf(access, { scopeBarberIds: [IVAN] }, [
          IVAN,
        ]),
    ).toEqual({ ok: true, value: [IVAN] });

    // Taking the role back off, a minute later (an account's roles row is
    // keyed by its instant), clears the link and frees the record.
    const undone = await run(
      ADMIN,
      [Role.Admin],
      UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 60_000),
    );
    expect(undone).toMatchObject({
      ok: true,
      value: { roles: [Role.Admin], linkedBarberId: null, linkChanged: true },
    });
    expect((await adminRef.get()).data()).toMatchObject({
      roles: [Role.Admin],
      linkedBarberId: null,
    });
    expect((await db.doc(IVAN_LOCK).get()).exists).toBe(false);
    expect((await auth.getUser(ADMIN)).tokensValidAfterTime).toBeUndefined();
  });

  it('refuses one’s own roles without admin, a sysadmin target and an ERASED target — nothing written', async () => {
    const self = await run(ADMIN);
    expect(!self.ok && self.error.errorCode).toBe(
      GovernanceErrorCode.RolesSelf,
    );

    await seedTarget({ roles: [Role.Sysadmin] });
    const sysadmin = await run();
    expect(!sysadmin.ok && sysadmin.error.errorCode).toBe(
      GovernanceErrorCode.RolesTargetSysadmin,
    );
    expect((await targetRef().get()).data()?.['roles']).toEqual([
      Role.Sysadmin,
    ]);

    await seedTarget(AccountLifecycle.erase(FIXTURE_NOW_UTC_MS));
    const erased = await run();
    expect(!erased.ok && erased.error.errorCode).toBe(
      GovernanceErrorCode.RolesTargetErased,
    );
    expect((await targetRef().get()).data()?.['roles']).toEqual([Role.Client]);
    expect(await auditRows()).toEqual([]);
    expect((await db.doc(IVAN_LOCK).get()).exists).toBe(false);
  });

  it('refuses a second account on a linked record — the lock decides, nothing written', async () => {
    await seedTarget();
    await db.doc(IVAN_LOCK).set({ linkedUserId: 'u-other' });
    const answer = await run();
    expect(!answer.ok && answer.error.errorCode).toBe(
      GovernanceErrorCode.RolesBarberAlreadyLinked,
    );
    expect((await targetRef().get()).data()).toMatchObject({
      roles: [Role.Client],
      linkedBarberId: null,
    });
    expect((await db.doc(IVAN_LOCK).get()).data()).toEqual({
      linkedUserId: 'u-other',
    });
    expect(await auditRows()).toEqual([]);
  });

  describe('a link is followed by its photo (one photo per barber, F6)', () => {
    const AVATAR = BarberPhotoSystem.accountAvatarPathOf(TARGET);
    const barberRef = (): DocumentReference =>
      db.doc(`${Collections.Barbers}/${IVAN}`);
    /** A stored picture: its bytes, its type and what its uploader measured. */
    const savePicture = (
      path: string,
      bytes: string,
      metadata: Record<string, string> = {},
    ) =>
      bucket.file(path).save(Buffer.from(bytes), {
        resumable: false,
        metadata: { contentType: 'image/jpeg', metadata },
      });
    const bytesOf = async (path: string): Promise<string> =>
      (await bucket.file(path).download())[0].toString('utf8');
    const storedPaths = async (): Promise<readonly string[]> =>
      (await bucket.getFiles())[0].map((file) => file.name).sort();

    it('a record with a photo: the linked account’s avatar is rewritten with it — no second row', async () => {
      const RECORD_PHOTO = `${BarberPhotoSystem.folderOf(IVAN)}photo-1`;
      await barberRef().update({
        avatarMediaId: 'photo-1',
        avatarMediaPath: RECORD_PHOTO,
        avatarMediaWidth: 640,
        avatarMediaHeight: 800,
      });
      await savePicture(RECORD_PHOTO, 'the shop’s picture');
      await savePicture(AVATAR, 'the account’s old picture');
      await seedTarget();

      const answer = await run();

      expect(answer.ok).toBe(true);
      expect(await bytesOf(AVATAR)).toBe('the shop’s picture');
      expect(await storedPaths()).toEqual([AVATAR, RECORD_PHOTO].sort());
      expect((await barberRef().get()).data()).toMatchObject({
        avatarMediaPath: RECORD_PHOTO,
      });
      expect(await auditRows()).toHaveLength(1);
    });

    it('a record without one takes the account’s measured avatar: a copy in its own folder, the reference and ONE more row in one commit', async () => {
      await savePicture(AVATAR, 'the account’s picture', {
        mediaWidth: '512',
        mediaHeight: '640',
      });
      await seedTarget();

      const answer = await run();

      expect(answer.ok).toBe(true);
      const record = (await barberRef().get()).data() ?? {};
      const copyPath = String(record['avatarMediaPath']);
      expect(copyPath.startsWith(BarberPhotoSystem.folderOf(IVAN))).toBe(true);
      expect(record).toMatchObject({
        avatarMediaId: copyPath.slice(BarberPhotoSystem.folderOf(IVAN).length),
        avatarMediaWidth: 512,
        avatarMediaHeight: 640,
        avatarMediaBlurhash: null,
      });
      // The account keeps its own object; the record's is a copy of it.
      expect(await storedPaths()).toEqual([AVATAR, copyPath].sort());
      expect(await bytesOf(copyPath)).toBe('the account’s picture');

      const actions = (await auditRows()).map(([, row]) => row['auditAction']);
      expect([...actions].sort()).toEqual(
        [
          AuditAction.ProfileRolesChanged,
          AuditAction.TeamBarberPhotoChanged,
        ].sort(),
      );
      const photoRow = (await auditRows()).find(
        ([, row]) => row['auditAction'] === AuditAction.TeamBarberPhotoChanged,
      );
      // Credited to whoever made the link.
      expect(photoRow?.[1]).toMatchObject({ ...Actor.admin(ADMIN) });
    });

    it('an avatar nobody measured is left where it is: the record stays without a photo', async () => {
      await savePicture(AVATAR, 'an older upload');
      await seedTarget();

      const answer = await run();

      expect(answer.ok).toBe(true);
      expect((await barberRef().get()).data()).toMatchObject({
        avatarMediaPath: null,
      });
      expect(await storedPaths()).toEqual([AVATAR]);
      expect(await auditRows()).toHaveLength(1);
    });
  });
});
