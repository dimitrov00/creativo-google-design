import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  type Firestore,
  type Timestamp,
  getFirestore,
} from 'firebase-admin/firestore';
import {
  AccountLifecycle,
  Actor,
  ImpersonationScope,
  Role,
} from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditTargetRef,
  ImpersonationEndReason,
} from '@creativo/domains/governance/components';
import {
  AuditResourceId,
  ImpersonationSessionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { GovernanceErrorCode } from '@creativo/domains/governance/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  endImpersonation,
  startImpersonation,
} from '@creativo/domains/governance/pipelines';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  pinnedNowUtcMs,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import {
  fixedTenantPorts,
  recordingReadAsTokenPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';

/**
 * The impersonation callables' pipelines against the REAL Firestore
 * emulator (Phase 4a 4A-3 (4)) — the only writers of
 * `impersonationSessions` once the rules refused the admin's direct write:
 * a start writes ONE body whose TTL stamp is its expiry + 30 days; an end
 * writes ONE `Set` of the ENDED body, so the adapter RE-STAMPS `purgeAt` on
 * the end + 30 days (an `Update` would have kept the expiry's); a session
 * nobody holds is refused, nothing written. Since audit-hardening WS-3
 * (DEP-12) each start and each end also CREATES its audit row in the same
 * commit — credited to the support account, targeted at the impersonated
 * user, on the session's resource, never carrying the reason; the refusal
 * writes none. Since OR-24's read-as only the sysadmin may run one, for at
 * most 15 minutes, and a start answers the read-as token minted after its
 * commit.
 * Since security hardening S-DEP-3 a start reads `users/{target}` in its
 * commit, so each start case seeds the target's account after the clear;
 * an ERASED target writes no session and no audit row.
 *
 * Emulator-only by construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-impersonation';

const FIRESTORE_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!FIRESTORE_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const DAY_MS = 86_400_000;
const SUPPORT = UserId.of('u-support');
const CLIENT = UserId.of('u-client');
const SESSION = ImpersonationSessionId.of('imp-1');

/** An instant `ms` after the fixtures' pinned now. */
function after(ms: number): UtcEpochMs {
  const instant = UtcEpochMs.of(FIXTURE_NOW_UTC_MS + ms);
  if (!instant.ok) throw new Error('a broken fixture');
  return instant.value;
}

/** Fourteen minutes on — what the web asks for, a minute under the cap. */
const EXPIRES = after(14 * 60_000);
const ENDED = after(600_000);

describe('startImpersonation / endImpersonation (emulator)', () => {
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

  const ports = (nowUtcMs: UtcEpochMs = FIXTURE_NOW_UTC_MS) => {
    const telemetry = recordingTelemetry();
    return {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(nowUtcMs),
      nextId: () => SESSION,
      hash: sha256Hex,
      ...fixedTenantPorts(),
      ...recordingReadAsTokenPorts(),
      ...telemetry,
    };
  };

  const stored = async () =>
    (
      await db.doc(`${Collections.ImpersonationSessions}/${SESSION}`).get()
    ).data();
  const auditRows = async () =>
    (await db.collection(Collections.AuditLog).get()).docs.map((row) =>
      row.data(),
    );
  /** What every row of this session names: who, about whom, on what. */
  const SESSION_ROW = {
    ...Actor.forCaller(SUPPORT, [Role.Sysadmin]),
    ...AuditTargetRef.user(CLIENT),
    resourceId: AuditResourceId.forImpersonationSession(SESSION),
    impersonationSessionId: SESSION,
    impersonationScope: ImpersonationScope.Read,
    impersonationExpiresAtUtcMs: EXPIRES,
    // No transport id was sent (RU-21): the row names no operation.
    auditOperationId: null,
  };
  const purgeAtOf = (body: Record<string, unknown> | undefined): number =>
    (body?.['purgeAt'] as Timestamp).toMillis();

  /** The target's stored account — registered unless a case says otherwise. */
  const seedTarget = (overrides: Partial<User> = {}) =>
    db
      .doc(`${Collections.Users}/${CLIENT}`)
      .set(bodyOf(registeredUserFixture({ id: CLIENT, ...overrides })));

  const start = () =>
    startImpersonation(ports())({
      callerSessionRevision: null,
      adminUserId: SUPPORT,
      adminRoles: [Role.Sysadmin],
      targetUserId: CLIENT,
      impersonationScope: ImpersonationScope.Read,
      reason: 'support ticket 42',
      expiresAtUtcMs: EXPIRES,
      // The optional transport id (RU-21): none sent.
      operationId: null,
    });

  it('starts ONE session, stamped to purge 30 days after its expiry', async () => {
    await seedTarget();
    expect(await start()).toEqual({
      ok: true,
      value: { sessionId: SESSION, customToken: `read-as:${CLIENT}:1` },
    });
    const body = await stored();
    expect(body).toMatchObject({
      adminUserId: SUPPORT,
      targetUserId: CLIENT,
      startedAtUtcMs: FIXTURE_NOW_UTC_MS,
      expiresAtUtcMs: EXPIRES,
    });
    expect(purgeAtOf(body)).toBe(EXPIRES + 30 * DAY_MS);
    // ONE audit row, committed with the session (DEP-12) — never the reason.
    const rows = await auditRows();
    expect(rows).toEqual([
      expect.objectContaining({
        ...SESSION_ROW,
        auditAction: AuditAction.GovernanceImpersonationStarted,
        recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
    expect(JSON.stringify(rows)).not.toContain('support ticket 42');
  });

  it('ends it with ONE Set of the ended body — purgeAt RE-STAMPED on the end + 30 days', async () => {
    await seedTarget();
    await start();
    expect(
      await endImpersonation(ports(ENDED))({
        sessionId: SESSION,
        adminUserId: SUPPORT,
        adminRoles: [Role.Sysadmin],
        readAs: null,
        operationId: null,
      }),
    ).toEqual({
      ok: true,
      value: {
        sessionId: SESSION,
        impersonationEndReason: ImpersonationEndReason.AdminEnded,
      },
    });
    const body = await stored();
    expect(body).toMatchObject({
      endedAtUtcMs: ENDED,
      impersonationEndReason: ImpersonationEndReason.AdminEnded,
    });
    expect(purgeAtOf(body)).toBe(ENDED + 30 * DAY_MS);
    // The start's row and the end's, each committed with its own write.
    const rows = await auditRows();
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(
      expect.objectContaining({
        ...SESSION_ROW,
        auditAction: AuditAction.GovernanceImpersonationEnded,
        impersonationEndReason: ImpersonationEndReason.AdminEnded,
        recordedAtUtcMs: ENDED,
      }),
    );
    expect(JSON.stringify(rows)).not.toContain('support ticket 42');
  });

  it('records expiry at the exact boundary and refuses a repeated end without another audit row', async () => {
    await seedTarget();
    await start();
    const finish = endImpersonation(ports(EXPIRES));
    const command = {
      sessionId: SESSION,
      adminUserId: SUPPORT,
      adminRoles: [Role.Sysadmin],
      readAs: null,
      operationId: null,
    };
    expect(await finish(command)).toMatchObject({
      ok: true,
      value: { impersonationEndReason: ImpersonationEndReason.Expired },
    });
    expect(await finish(command)).toMatchObject({
      ok: false,
      error: { errorCode: GovernanceErrorCode.ImpersonationAlreadyEnded },
    });
    expect(await stored()).toMatchObject({
      endedAtUtcMs: EXPIRES,
      impersonationEndReason: ImpersonationEndReason.Expired,
    });
    const rows = await auditRows();
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(
      expect.objectContaining({
        ...SESSION_ROW,
        auditAction: AuditAction.GovernanceImpersonationEnded,
        impersonationEndReason: ImpersonationEndReason.Expired,
        recordedAtUtcMs: EXPIRES,
      }),
    );
    expect(JSON.stringify(rows)).not.toContain('support ticket 42');
  });

  it('refuses an ERASED target — no session, no audit row (S-DEP-3)', async () => {
    await seedTarget(AccountLifecycle.erase(FIXTURE_NOW_UTC_MS));
    const answer = await start();
    expect(!answer.ok && answer.error).toEqual({
      errorCode: GovernanceErrorCode.ImpersonationTargetErased,
      targetUserId: CLIENT,
    });
    expect(await stored()).toBeUndefined();
    expect(await auditRows()).toEqual([]);
  });

  it('refuses a session nobody holds, and writes nothing', async () => {
    const answer = await endImpersonation(ports(ENDED))({
      sessionId: SESSION,
      adminUserId: SUPPORT,
      adminRoles: [Role.Sysadmin],
      readAs: null,
      operationId: null,
    });
    expect(!answer.ok && answer.error.errorCode).toBe(
      GovernanceErrorCode.EndImpersonationNotFound,
    );
    expect(await stored()).toBeUndefined();
    expect(await auditRows()).toEqual([]);
  });
});
