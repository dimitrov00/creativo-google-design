import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import {
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  minute,
  recordingTelemetry,
  sequentialIds,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { Email } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  LocalDate,
  NotificationId,
  OperationId,
  OtpId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AuditAction } from '@creativo/domains/governance/components';
import {
  AuthDeployment,
  ContactTransfer,
  Identifier,
  OtpCode,
  OtpDestinationType,
} from '@creativo/domains/identity/components';
import { IdentityError } from '@creativo/domains/identity/errors';
import {
  confirmContactChange,
  requestContactChange,
  verifyOtp,
} from '@creativo/domains/identity/pipelines';
import {
  ContactRecoverySystem,
  OtpLimits,
} from '@creativo/domains/identity/systems';
import {
  customerFixture,
  FIXTURE_TENANT_ID,
  otpFixture,
  recordingOtpDeliveryPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  NoticeEmailOutcome,
  NotificationPayload,
} from '@creativo/domains/notifications/components';
import { deliverNotice } from '@creativo/domains/notifications/pipelines';
import {
  recordingNoticeEmail,
  recordingPushSender,
} from '@creativo/domains/notifications/testing';
import {
  authClaimsPorts,
  authSessionRevokePorts,
} from '../adapters/auth-claims.adapter';
import { contactAdminPorts } from '../adapters/contact-admin.adapter';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreAccountPorts } from '../adapters/firestore-accounts.adapter';
import { firestoreNoticePorts } from '../adapters/firestore-notices.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { nodeOtpCryptoPorts } from '../adapters/otp-crypto.adapter';
import { bodyOf } from '../adapters/store-answer';
import { singleTenantPorts } from '../adapters/tenant.adapter';

/** Real local Auth and Firestore. The only simulated external effect is
 * delivery, captured here so neither inbox receives an actual message. */
const projectId = 'demo-functions-contact-transfer';
const firestoreHost = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
const authHost = (process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??=
  '127.0.0.1:9099');
for (const host of [firestoreHost, authHost]) {
  if (!/^127\.0\.0\.1:\d+$/.test(host))
    throw new Error('Local emulators required.');
}
const original = Email.of('initial-inbox@example.invalid');
const replacementEmail = Email.of('verified-replacement@example.invalid');
const alternate = Email.of('alternative-inbox@example.invalid');
const currentCode = OtpCode.of('871426');
const replacementCode = OtpCode.of('491275');
const owner = registeredUserFixture({ email: original });
const card = customerFixture({
  id: CustomerId.forUser(owner.id, sha256Hex),
  userId: owner.id,
  email: original,
});
const session = { userId: owner.id, sessionRevision: null };
const operationId = OperationId.of('operation-0123456789ab');
const accountPath = Collections.Users + '/' + owner.id;
const lockPath = Collections.ContactTransfers + '/' + owner.id;
const cardPath = Collections.Customers + '/' + card.id;
const success = Result.ok({ changed: true });
const conflict = Result.err(IdentityError.otpAccountConflict());

describe('contact transfer (emulators)', () => {
  let app: App;
  let db: Firestore;
  let auth: Auth;
  beforeAll(() => {
    app = initializeApp({ projectId }, projectId);
    db = getFirestore(app);
    auth = getAuth(app);
  });
  afterAll(async () => deleteApp(app));
  beforeEach(async () => {
    for (const endpoint of [
      `http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      `http://${authHost}/emulator/v1/projects/${projectId}/accounts`,
    ]) {
      const cleared = await fetch(endpoint, { method: 'DELETE' });
      expect(cleared.ok).toBe(true);
    }
    await Promise.all([
      auth.createUser({ uid: owner.id, email: original, emailVerified: true }),
      db.doc(accountPath).set(bodyOf(owner)),
      db.doc(cardPath).set(bodyOf(card)),
    ]);
  });

  function rig() {
    const telemetry = recordingTelemetry();
    const delivery = recordingOtpDeliveryPorts();
    const admin = contactAdminPorts(auth);
    const sessions = authSessionRevokePorts(auth);
    const revocations: UserId[] = [];
    let now = FIXTURE_NOW_UTC_MS;
    let issued = 0;
    const ports = {
      ...telemetry,
      ...delivery.ports,
      ...admin,
      ...singleTenantPorts(FIXTURE_TENANT_ID),
      authDeployment: AuthDeployment.DEFAULT,
      contactChangeEnabled: () => true,
      otpCrypto: {
        ...nodeOtpCryptoPorts().otpCrypto,
        nextCode: () => (issued++ % 2 === 0 ? currentCode : replacementCode),
      },
      revokeRefreshTokens: (id: UserId) => {
        revocations.push(id);
        return sessions.revokeRefreshTokens(id);
      },
      hash: sha256Hex,
      nowUtcMs: () => now,
      nextId: sequentialIds('challenge'),
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
    };
    const request = requestContactChange(ports);
    return {
      ports,
      delivery,
      telemetry,
      revocations,
      request,
      confirm: confirmContactChange(ports),
      issue: async (target: Email = replacementEmail) => ({
        ...session,
        ...unwrapOk(await request({ ...session, replacementEmail: target })),
        currentCode,
        replacementCode,
        operationId,
      }),
      advance: () => {
        now = UtcEpochMs.plusMs(
          now,
          (OtpLimits.ResendWindowSeconds + 1) * 1000,
        );
      },
    };
  }

  const challenge = async (id: OtpId) =>
    (await db.doc(Collections.Otps + '/' + id).get()).data();
  const audits = async () =>
    (await db.collection(Collections.AuditLog).get()).docs.map((row) =>
      row.data(),
    );
  async function unchanged() {
    expect((await db.doc(accountPath).get()).data()).toEqual(bodyOf(owner));
    expect((await db.doc(cardPath).get()).data()).toEqual(bodyOf(card));
    expect(
      (await audits()).some(
        (row) => row['auditAction'] === AuditAction.ProfileUpdated,
      ),
    ).toBe(false);
  }

  it('delivers future reminders, moves and cancellations only to the verified replacement inbox', async () => {
    const { issue, confirm, telemetry } = rig();
    const mail = recordingNoticeEmail();
    const push = recordingPushSender();
    // Construct the handler before the transfer. Resolve the recipient at
    // delivery even for a visit that was booked under the previous address.
    const deliver = deliverNotice({
      ...firestoreAccountPorts(db),
      ...firestoreNoticePorts(db),
      sendNoticeEmail: mail.sendNoticeEmail,
      sendPush: push.sendPush,
      log: telemetry.log,
    });
    const appointment = FIXTURE_IDS.appointment;
    const day = LocalDate.addDays(FIXTURE_TODAY, 1);
    const reminder = NotificationPayload.appointmentReminder(
      appointment,
      day,
      minute(600),
    );
    expect(await confirm(await issue())).toEqual(success);
    const notices = [
      reminder,
      NotificationPayload.appointmentChanged(appointment, day, minute(660)),
      NotificationPayload.appointmentCancelled(appointment, day, minute(660)),
    ].map((payload, index) => ({
      ...payload,
      id: NotificationId.of('future-visit-' + index),
      sentAtUtcMs: UtcEpochMs.plusHours(FIXTURE_NOW_UTC_MS, index + 1),
      readAtUtcMs: null,
    }));
    for (const notification of notices) {
      const answer = unwrapOk(
        await deliver({ userId: owner.id, notification }),
      );
      expect(answer.noticeEmailOutcome).toBe(NoticeEmailOutcome.Sent);
    }
    expect(mail.sent).toEqual(
      notices.map((notification) => ({ to: replacementEmail, notification })),
    );
    expect(push.sent).toEqual([]);
    const logs = JSON.stringify(telemetry.lines);
    expect(logs).not.toContain(original);
    expect(logs).not.toContain(replacementEmail);
  });

  it('updates Auth, profile, client search and old-inbox notice once, without exposing codes or addresses', async () => {
    const { issue, confirm, delivery, ports, telemetry, revocations } = rig();
    const devices = Subcollections.PushDevices;
    const previous = db.doc(`${accountPath}/${devices}/old-browser`);
    const unrelated = db.doc(
      `${Collections.Users}/other/${devices}/same-browser`,
    );
    await previous.set({ pushAuth: 'private-subscription' });
    await unrelated.set({ pushAuth: 'other-private-subscription' });
    const cmd = await issue();
    expect(
      delivery.sent.map(({ destination, code }) => [
        destination.identifier,
        code,
      ]),
    ).toEqual([
      [original, currentCode],
      [replacementEmail, replacementCode],
    ]);
    const login = verifyOtp({ ...ports, ...authClaimsPorts(auth) });
    for (const [otpId, code] of [
      [cmd.currentId, currentCode],
      [cmd.replacementId, replacementCode],
    ] as const) {
      expect(await login({ otpId, code, operationId })).toEqual(
        Result.err(IdentityError.otpNotFound()),
      );
      expect(await challenge(otpId)).toMatchObject({
        consumedAtUtcMs: null,
        attemptCount: 0,
        purgeAt: expect.any(Timestamp),
      });
    }
    // A login challenge that races the transfer cannot still log in
    // under either address once ownership has changed.
    for (const email of [original, replacementEmail]) {
      const otp = otpFixture({
        id: OtpId.of(email === original ? 'old-login' : 'new-login'),
        destination: Identifier.of(email),
        otpDestinationType: OtpDestinationType.Email,
      });
      await db.doc(Collections.Otps + '/' + otp.id).set(bodyOf(otp));
    }
    expect(await confirm(cmd)).toEqual(success);
    expect((await db.doc(lockPath).get()).exists).toBe(false);
    expect((await confirm(cmd)).ok).toBe(false);
    expect(revocations).toEqual([owner.id]);
    expect(await auth.getUser(owner.id)).toMatchObject({
      email: replacementEmail,
      emailVerified: true,
    });
    const [user, record] = await Promise.all([
      db.doc(accountPath).get(),
      db.doc(cardPath).get(),
    ]);
    const search = SearchFieldsSystem.searchFields(
      owner.firstName,
      owner.lastName,
      owner.phone,
      replacementEmail,
    );
    expect(user.data()).toMatchObject({
      ...search,
      email: replacementEmail,
      roles: owner.roles,
      sessionRevision: cmd.currentId,
      profileEditedAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    expect(record.data()).toMatchObject({
      ...search,
      email: replacementEmail,
      userId: owner.id,
      writeOperationId: operationId,
    });
    expect(record.updateTime).toEqual(user.updateTime);
    expect((await previous.get()).exists).toBe(false);
    expect((await unrelated.get()).exists).toBe(true);
    const current = await challenge(cmd.currentId);
    const replacement = await challenge(cmd.replacementId);
    expect(current).toMatchObject({
      destination: original,
      consumedAtUtcMs: FIXTURE_NOW_UTC_MS,
      contactTransfer: ContactTransfer.Simulated,
      contactNoticeAtUtcMs: FIXTURE_NOW_UTC_MS,
      contactNoticeText: expect.any(String),
    });
    expect(replacement).not.toHaveProperty('contactNoticeText');
    for (const id of [
      cmd.replacementId,
      OtpId.of('old-login'),
      OtpId.of('new-login'),
    ]) {
      expect((await challenge(id))?.['consumedAtUtcMs']).toBe(
        FIXTURE_NOW_UTC_MS,
      );
    }
    const rows = await audits();
    expect(
      rows.filter((row) => row['auditAction'] === AuditAction.ProfileUpdated),
    ).toHaveLength(1);
    expect(
      rows.filter(
        (row) => row['auditAction'] === AuditAction.IdentityOtpVerified,
      ),
    ).toHaveLength(2);
    const exposed = JSON.stringify([
      rows,
      telemetry.lines,
      current?.['contactNoticeText'],
    ]);
    for (const secret of [
      original,
      replacementEmail,
      'private-subscription',
      currentCode,
      replacementCode,
      current?.['salt'],
      current?.['codeHash'],
      replacement?.['salt'],
      replacement?.['codeHash'],
    ]) {
      expect(exposed).not.toContain(secret);
    }
  });

  it.each(['before', 'after', 'after-ttl'])(
    'recovers from process termination %s the Auth write without resuming an old proof',
    async (stage) => {
      const { issue, request, ports, confirm } = rig();
      const cmd = await issue();
      const interrupted = confirmContactChange({
        ...ports,
        setVerifiedContact: async (uid, email) => {
          if (stage !== 'before') {
            expect((await ports.setVerifiedContact(uid, email)).ok).toBe(true);
          }
          // A stopped process cannot run the inline compensation path.
          throw new Error('test interruption');
        },
      });
      await expect(interrupted(cmd)).rejects.toThrow('test interruption');
      await unchanged();
      const marker = (await db.doc(lockPath).get()).data();
      expect(marker).toMatchObject({
        currentId: cmd.currentId,
        previousRevision: null,
        reservedAtUtcMs: FIXTURE_NOW_UTC_MS,
        recoveryAtUtcMs: null,
      });
      expect(JSON.stringify(marker)).not.toContain('@');
      if (stage === 'after-ttl') {
        await db.doc(Collections.Otps + '/' + cmd.currentId).delete();
        await db.doc(Collections.Otps + '/' + cmd.replacementId).delete();
      }
      const next = { ...session, replacementEmail: alternate };
      expect(await request(next)).toEqual(conflict);
      expect((await auth.getUser(owner.id)).email).toBe(
        stage === 'before' ? original : replacementEmail,
      );
      const retry = requestContactChange({
        ...ports,
        nowUtcMs: () =>
          UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, ContactRecoverySystem.LEASE_MS),
      });
      const issued = unwrapOk(await retry(next));
      expect(issued.currentId).not.toBe(cmd.currentId);
      expect((await db.doc(lockPath).get()).exists).toBe(false);
      expect(await auth.getUser(owner.id)).toMatchObject({
        email: original,
        emailVerified: true,
      });
      if (stage === 'after-ttl') {
        expect(await challenge(cmd.currentId)).toBeUndefined();
      } else {
        expect((await challenge(cmd.currentId))?.['contactTransfer']).toBe(
          ContactTransfer.Aborted,
        );
      }
      expect((await confirm(cmd)).ok).toBe(false);
      await unchanged();
    },
  );

  it('issues only one pair for simultaneous requests against the same inbox', async () => {
    const { request, delivery } = rig();
    const attempts = await Promise.all([
      request({ ...session, replacementEmail }),
      request({ ...session, replacementEmail: alternate }),
    ]);
    expect(attempts.filter((result) => result.ok)).toHaveLength(1);
    expect(attempts.filter((result) => !result.ok)).toEqual([
      Result.err(IdentityError.otpRateLimited(OtpLimits.ResendWindowSeconds)),
    ]);
    expect(delivery.sent).toHaveLength(2);
    expect((await db.collection(Collections.Otps).get()).size).toBe(2);
  });

  it('accepts one simultaneous confirmation and revokes sessions only for its winner', async () => {
    const { issue, confirm, revocations } = rig();
    const cmd = await issue();
    const attempts = await Promise.all([confirm(cmd), confirm(cmd)]);
    expect(attempts.filter((result) => result.ok)).toEqual([success]);
    expect(revocations).toEqual([owner.id]);
    expect((await auth.getUser(owner.id)).email).toBe(replacementEmail);
    expect((await db.doc(accountPath).get()).data()?.['sessionRevision']).toBe(
      cmd.currentId,
    );
  });

  it('rejects a second valid pair for the same account while the first is reserved', async () => {
    const { issue, confirm, ports, advance, revocations } = rig();
    const first = await issue();
    advance();
    const second = await issue(alternate);
    const interleaved = confirmContactChange({
      ...ports,
      revokeRefreshTokens: async (uid) => {
        expect((await challenge(first.currentId))?.['contactTransfer']).toBe(
          ContactTransfer.Reserved,
        );
        expect(await confirm(second)).toEqual(conflict);
        return ports.revokeRefreshTokens(uid);
      },
    });
    expect(await interleaved(first)).toEqual(success);
    expect(revocations).toEqual([owner.id]);
    expect((await auth.getUser(owner.id)).email).toBe(replacementEmail);
    expect((await db.doc(accountPath).get()).data()?.['sessionRevision']).toBe(
      first.currentId,
    );
  });

  it('consumes both proofs but refuses a mismatched Auth owner and subsequent replay', async () => {
    const { issue, confirm, revocations } = rig();
    const cmd = await issue();
    await auth.updateUser(owner.id, { email: alternate, emailVerified: true });
    expect(await confirm(cmd)).toEqual(conflict);
    expect(await confirm(cmd)).toEqual(
      Result.err(IdentityError.otpAlreadyConsumed()),
    );
    expect(revocations).toEqual([]);
    expect((await auth.getUser(owner.id)).email).toBe(alternate);
    await unchanged();
  });

  it('refuses another profile holding the replacement before changing Auth', async () => {
    const { issue, confirm, revocations } = rig();
    const cmd = await issue();
    const other = registeredUserFixture({
      id: UserId.of('second-user'),
      email: replacementEmail,
    });
    await db.doc(Collections.Users + '/' + other.id).set(bodyOf(other));
    expect(await confirm(cmd)).toEqual(conflict);
    expect(revocations).toEqual([]);
    expect((await auth.getUser(owner.id)).email).toBe(original);
    await unchanged();
  });

  it('releases the reservation when a different Auth user without a profile owns the address', async () => {
    const { issue, confirm } = rig();
    const cmd = await issue();
    const other = await auth.createUser({
      email: replacementEmail,
      emailVerified: true,
    });
    const refused = await confirm(cmd);
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).not.toContain(replacementEmail);
    expect((await auth.getUser(other.uid)).email).toBe(replacementEmail);
    expect((await auth.getUser(owner.id)).email).toBe(original);
    expect((await challenge(cmd.currentId))?.['contactTransfer']).toBe(
      ContactTransfer.Aborted,
    );
    await unchanged();
  });

  it('restores Auth when the final Firestore transaction discovers a new holder', async () => {
    const { issue, ports } = rig();
    const cmd = await issue();
    const updates: Email[] = [];
    const confirm = confirmContactChange({
      ...ports,
      setVerifiedContact: async (uid, email) => {
        const changed = await ports.setVerifiedContact(uid, email);
        updates.push(email);
        if (email === replacementEmail) {
          expect((await auth.getUser(uid)).email).toBe(replacementEmail);
          const other = registeredUserFixture({
            id: UserId.of('late-user'),
            email,
          });
          await db.doc(Collections.Users + '/' + other.id).set(bodyOf(other));
        }
        return changed;
      },
    });
    expect(await confirm(cmd)).toEqual(conflict);
    expect(updates).toEqual([replacementEmail, original]);
    expect((await auth.getUser(owner.id)).email).toBe(original);
    expect((await challenge(cmd.currentId))?.['contactTransfer']).toBe(
      ContactTransfer.Aborted,
    );
    await unchanged();
  });
});
