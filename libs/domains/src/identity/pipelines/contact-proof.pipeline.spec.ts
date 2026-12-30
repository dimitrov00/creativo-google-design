import { describe, expect, it } from 'vitest';
import { Email } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  OtpId,
  Result,
  TenantId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  sequentialIds,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AccountLifecycle,
  AuthDeployment,
  Identifier,
  OtpCode,
  OtpDestinationType,
  OtpPurpose,
} from '@creativo/domains/identity/components';
import {
  IdentityError,
  IdentityErrorCode,
} from '@creativo/domains/identity/errors';
import { OtpLimits } from '@creativo/domains/identity/systems';
import {
  customerFixture,
  FIXTURE_TENANT_ID,
  fixedOtpCryptoPorts,
  fixedTenantPorts,
  otpFixture,
  recordingOtpDeliveryPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  requestContactProof,
  verifyContactProof,
} from './contact-proof.pipeline';

const original = Email.of('initial@example.com');
const replacementEmail = Email.of('second@example.com');
const currentCode = OtpCode.of('142853');
const replacementCode = OtpCode.of('695224');
const badCode = OtpCode.of('000000');
const owner = registeredUserFixture({ email: original });
const ownerPath = Collections.Users + '/' + owner.id;
const session = { userId: owner.id, sessionRevision: null };
const input = { ...session, replacementEmail };
const otpPath = (id: OtpId) => Collections.Otps + '/' + id;

function rig(failing = false) {
  let time = FIXTURE_NOW_UTC_MS;
  const store = memoryStore([
    { path: [Collections.Users, owner.id], body: bodyOf(owner) },
  ]);
  const tx = memoryTxPorts(store, {
    nowUtcMs: () => time,
    nextId: sequentialIds('proof'),
  });
  const delivery = recordingOtpDeliveryPorts({ failing });
  const telemetry = recordingTelemetry();
  let issued = 0;
  const ports = {
    ...tx,
    ...delivery.ports,
    ...fixedTenantPorts(),
    otpCrypto: {
      ...fixedOtpCryptoPorts().otpCrypto,
      nextCode: () => (issued++ % 2 === 0 ? currentCode : replacementCode),
    },
    log: telemetry.log,
    authDeployment: AuthDeployment.DEFAULT,
  };
  const request = requestContactProof(ports);
  return {
    ...tx,
    store,
    delivery,
    telemetry,
    ports,
    request,
    verify: verifyContactProof(ports),
    issue: async () => ({
      ...session,
      ...unwrapOk(await request(input)),
      currentCode,
      replacementCode,
    }),
    advance: (seconds: number) => {
      time = UtcEpochMs.plusMs(time, seconds * 1000);
    },
  };
}

describe('contact proof pair', () => {
  it('saves an audited, account-bound pair, proves both and cannot replay or issue a session', async () => {
    const { issue, verify, store, delivery, plans, telemetry } = rig();
    const cmd = await issue();
    expect(
      delivery.sent.map(({ destination, code, purpose }) => [
        destination.identifier,
        code,
        purpose,
      ]),
    ).toEqual([
      [original, currentCode, OtpPurpose.ContactCurrent],
      [replacementEmail, replacementCode, OtpPurpose.ContactReplacement],
    ]);
    const binding = {
      tenantId: FIXTURE_TENANT_ID,
      contactUserId: owner.id,
      contactCurrentId: cmd.currentId,
      sessionRevision: null,
      otpDestinationType: OtpDestinationType.Email,
      attemptCount: 0,
      consumedAtUtcMs: null,
    };
    expect(store.get(otpPath(cmd.currentId))).toMatchObject({
      ...binding,
      otpPurpose: OtpPurpose.ContactCurrent,
      destination: original,
    });
    expect(store.get(otpPath(cmd.replacementId))).toMatchObject({
      ...binding,
      otpPurpose: OtpPurpose.ContactReplacement,
      destination: replacementEmail,
    });
    const answer = unwrapOk(await verify(cmd));
    expect(answer).toEqual({
      ...session,
      currentId: cmd.currentId,
      replacementId: cmd.replacementId,
      currentEmail: original,
      replacementEmail,
      verifiedAtUtcMs: FIXTURE_NOW_UTC_MS,
      expiresAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 300_000),
    });
    expect(await verify(cmd)).toEqual(
      Result.err(IdentityError.otpAlreadyConsumed()),
    );
    expect(store.get(ownerPath)).toEqual(bodyOf(owner));
    expect(auditRowsOf(plans)).toHaveLength(4);
    const logs = JSON.stringify([auditRowsOf(plans), telemetry.lines]);
    for (const secret of [
      original,
      replacementEmail,
      currentCode,
      replacementCode,
    ]) {
      expect(logs).not.toContain(secret);
    }
  });

  it('accounts for either wrong answer, never burns the matching half, and locks only that challenge', async () => {
    const { issue, verify, store, plans } = rig();
    const cmd = await issue();
    for (let count = 1; count <= 5; count++) {
      expect(await verify({ ...cmd, replacementCode: badCode })).toEqual(
        Result.err(IdentityError.otpWrongCode()),
      );
      expect(store.get(otpPath(cmd.replacementId))).toMatchObject({
        attemptCount: count,
        consumedAtUtcMs: null,
      });
      expect(store.get(otpPath(cmd.currentId))).toMatchObject({
        attemptCount: 0,
        consumedAtUtcMs: null,
      });
    }
    expect(await verify(cmd)).toEqual(Result.err(IdentityError.otpLockedOut()));
    expect(auditRowsOf(plans)).toHaveLength(7);
  });

  it('accepts a corrected code without consuming either half on the first attempt', async () => {
    const { issue, verify, store } = rig();
    const cmd = await issue();
    expect(await verify({ ...cmd, currentCode: badCode })).toEqual(
      Result.err(IdentityError.otpWrongCode()),
    );
    expect(store.get(otpPath(cmd.currentId))?.['attemptCount']).toBe(1);
    expect(
      store.get(otpPath(cmd.replacementId))?.['consumedAtUtcMs'],
    ).toBeNull();
    expect((await verify(cmd)).ok).toBe(true);
  });

  it('rejects mixed pairs, other tenants and other sessions before incrementing either counter', async () => {
    const { issue, verify, advance, store, ports } = rig();
    const first = await issue();
    advance(OtpLimits.ResendWindowSeconds + 1);
    const second = await issue();
    expect(
      await verify({ ...first, replacementId: second.replacementId }),
    ).toEqual(Result.err(IdentityError.otpNotFound()));
    expect((await verify({ ...first, userId: UserId.of('other') })).ok).toBe(
      false,
    );
    expect(
      (
        await verifyContactProof({
          ...ports,
          ...fixedTenantPorts(TenantId.of('tenant-elsewhere')),
        })(first)
      ).ok,
    ).toBe(false);
    store.set(ownerPath, {
      ...bodyOf(owner),
      sessionRevision: OtpId.of('revision'),
    });
    expect((await verify(first)).ok).toBe(false);
    expect(
      (await verify({ ...first, sessionRevision: OtpId.of('revision') })).ok,
    ).toBe(false);
    expect(store.get(otpPath(first.currentId))?.['attemptCount']).toBe(0);
    expect(store.get(otpPath(second.replacementId))?.['attemptCount']).toBe(0);
  });

  it('refuses expiry, a changed current address and erasure', async () => {
    const { issue, verify, advance, store } = rig();
    const cmd = await issue();
    store.set(ownerPath, { ...bodyOf(owner), email: 'third@example.com' });
    expect((await verify(cmd)).ok).toBe(false);
    store.set(ownerPath, {
      ...bodyOf(owner),
      ...AccountLifecycle.erase(FIXTURE_NOW_UTC_MS),
    });
    expect((await verify(cmd)).ok).toBe(false);
    store.set(ownerPath, bodyOf(owner));
    advance(301);
    expect(await verify(cmd)).toEqual(Result.err(IdentityError.otpExpired()));
  });

  it('allows a fresh pair after success but limits open pairs across changes of destination', async () => {
    const { issue, verify, request, advance, delivery } = rig();
    unwrapOk(await verify(await issue()));
    for (let i = 0; i < OtpLimits.DailyCodesPerDestination; i++) {
      unwrapOk(
        await request({
          ...input,
          replacementEmail: Email.of('new' + i + '@example.com'),
        }),
      );
      advance(OtpLimits.ResendWindowSeconds + 1);
    }
    expect(await request(input)).toEqual(
      Result.err(IdentityError.otpDailyLimit()),
    );
    expect(delivery.sent).toHaveLength(
      2 * (1 + OtpLimits.DailyCodesPerDestination),
    );
    advance(OtpLimits.DailyWindowHours * 3600);
    expect((await request(input)).ok).toBe(true);
  });

  it('binds later changes to the non-null revision of the authenticated session', async () => {
    const { request, verify, store } = rig();
    const sessionRevision = OtpId.of('prior-confirmation');
    store.set(ownerPath, { ...bodyOf(owner), sessionRevision });
    expect(await request(input)).toEqual(
      Result.err(IdentityError.registrationForbidden()),
    );
    const ids = unwrapOk(await request({ ...input, sessionRevision }));
    const cmd = { ...session, ...ids, currentCode, replacementCode };
    expect(await verify(cmd)).toEqual(
      Result.err(IdentityError.registrationForbidden()),
    );
    expect(unwrapOk(await verify({ ...cmd, sessionRevision }))).toMatchObject({
      ...ids,
      sessionRevision,
      userId: owner.id,
    });
  });

  it('counts pending login challenges against either inbox and records failed sends', async () => {
    for (const email of [original, replacementEmail]) {
      const { request, store, delivery } = rig();
      const challenge = otpFixture({
        destination: Identifier.of(email),
        otpDestinationType: OtpDestinationType.Email,
      });
      store.set(otpPath(challenge.id), bodyOf(challenge));
      expect(await request(input)).toMatchObject({
        ok: false,
        error: { errorCode: IdentityErrorCode.OtpRateLimited },
      });
      expect(delivery.sent).toHaveLength(0);
    }
    const { request, delivery, plans } = rig(true);
    expect((await request(input)).ok).toBe(false);
    expect(delivery.sent).toHaveLength(1);
    expect(auditRowsOf(plans)).toHaveLength(2);
    expect(await request(input)).toMatchObject({
      ok: false,
      error: { errorCode: IdentityErrorCode.OtpRateLimited },
    });
  });

  it('refuses a card under erasure, even if its account has not yet been cleared', async () => {
    const { issue, verify, request, store, ports, delivery } = rig();
    const cmd = await issue();
    const record = customerFixture({
      id: CustomerId.forUser(owner.id, ports.hash),
      userId: owner.id,
      ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
    });
    store.set(Collections.Customers + '/' + record.id, bodyOf(record));
    const refusal = Result.err(IdentityError.registrationForbidden());
    expect(await request(input)).toEqual(refusal);
    expect(await verify(cmd)).toEqual(refusal);
    expect(delivery.sent).toHaveLength(2);
    expect(store.get(otpPath(cmd.currentId))?.['consumedAtUtcMs']).toBeNull();
  });
});
