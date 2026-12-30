import { describe, expect, it } from 'vitest';
import { Email } from '@creativo/domains/foundation/components';
import {
  OtpId,
  UtcEpochMs,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AccountLifecycle,
  Identifier,
  OtpDestinationType,
  OtpPurpose,
} from '@creativo/domains/identity/components';
import type { ContactOtp } from '@creativo/domains/identity/entities';
import { IdentityError } from '@creativo/domains/identity/errors';
import {
  blockedUserFixture,
  FIXTURE_TENANT_ID,
  otpFixture,
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { ContactProofSystem as proof } from './contact-proof.system';

const now = FIXTURE_NOW_UTC_MS;
const currentEmail = Email.of('initial@example.com');
const replacementEmail = Email.of('other@example.com');
const user = deepFreeze(registeredUserFixture({ email: currentEmail }));
const session = deepFreeze({
  userId: user.id,
  sessionRevision: null,
  currentId: OtpId.of('old-mail'),
  replacementId: OtpId.of('new-mail'),
});
const current: ContactOtp = deepFreeze({
  ...otpFixture({ id: session.currentId }),
  otpDestinationType: OtpDestinationType.Email,
  otpPurpose: OtpPurpose.ContactCurrent,
  destination: Identifier.of(currentEmail),
  contactUserId: user.id,
  contactCurrentId: session.currentId,
  sessionRevision: null,
});
const replacement: ContactOtp = deepFreeze({
  ...current,
  id: session.replacementId,
  otpPurpose: OtpPurpose.ContactReplacement,
  destination: Identifier.of(replacementEmail),
});
const pair = deepFreeze(
  unwrapOk(proof.pair(user, session, current, replacement, FIXTURE_TENANT_ID)),
);

describe('ContactProofSystem', () => {
  it('uses the registered address and refuses missing, erased, stale or incomplete owners', () => {
    const prepare = () =>
      proof.addresses(user, session, Email.of(' OTHER@Example.Com '));
    expect(unwrapOk(prepare())).toEqual({ currentEmail, replacementEmail });
    expect(prepare()).toEqual(prepare());
    expect(proof.addresses(user, session, currentEmail).ok).toBe(false);
    expect(proof.addresses(user, session, Email.of('broken')).ok).toBe(false);
    for (const owner of [
      null,
      provisionedUserFixture({ email: currentEmail }),
      { ...user, ...AccountLifecycle.erase(now) },
      { ...user, email: null },
      { ...user, id: UserId.of('another-user') },
      { ...user, sessionRevision: OtpId.of('changed') },
    ])
      expect(proof.addresses(owner, session, replacementEmail).ok).toBe(false);
    expect(
      proof.addresses(
        blockedUserFixture({ email: currentEmail }),
        session,
        replacementEmail,
      ).ok,
    ).toBe(true);
  });

  it('refuses swapped or unrelated codes before changing any counter', () => {
    const read = (a: ContactOtp | null, b: ContactOtp | null) =>
      proof.pair(user, session, a, b, FIXTURE_TENANT_ID);
    expect(read(current, replacement)).toEqual(read(current, replacement));
    expect(read(null, replacement).ok).toBe(false);
    expect(read(replacement, current).ok).toBe(false);
    expect(read(current, current).ok).toBe(false);
    expect(
      read(current, { ...replacement, sessionRevision: session.currentId }).ok,
    ).toBe(false);
    expect(
      read(current, { ...replacement, contactCurrentId: session.replacementId })
        .ok,
    ).toBe(false);
    expect(
      read(current, { ...replacement, contactUserId: UserId.of('other') }).ok,
    ).toBe(false);
    expect(
      read(current, { ...replacement, otpPurpose: OtpPurpose.ContactCurrent })
        .ok,
    ).toBe(false);
    expect(
      read(current, { ...replacement, destination: current.destination }).ok,
    ).toBe(false);
    expect(
      read(current, {
        ...replacement,
        otpDestinationType: OtpDestinationType.Sms,
      }).ok,
    ).toBe(false);
  });

  it('returns an immutable proof valid up to the exact expiry and tied to the same user revision', () => {
    const before = UtcEpochMs.plusMs(now, -1);
    expect(proof.attempt(pair, true, true, before)).toEqual({
      verdict: { ok: false, error: IdentityError.otpExpired() },
      changes: [],
    });
    const verify = () => proof.attempt(pair, true, true, now);
    expect(verify()).toEqual(verify());
    const verified = deepFreeze(unwrapOk(verify().verdict));
    expect(verified).toEqual({
      ...session,
      currentEmail,
      replacementEmail,
      expiresAtUtcMs: current.expiresAtUtcMs,
      verifiedAtUtcMs: now,
    });
    expect(
      unwrapOk(proof.recheck(user, verified, current.expiresAtUtcMs)),
    ).toBe(user);
    expect(proof.recheck(user, verified, before).ok).toBe(false);
    expect(
      proof.recheck(
        user,
        verified,
        UtcEpochMs.plusMs(current.expiresAtUtcMs, 1),
      ),
    ).toEqual({
      ok: false,
      error: IdentityError.otpExpired(),
    });
    expect(
      proof.recheck(
        { ...user, sessionRevision: session.currentId },
        verified,
        now,
      ).ok,
    ).toBe(false);
    expect(
      proof.recheck({ ...user, email: replacementEmail }, verified, now).ok,
    ).toBe(false);
    expect(
      proof.recheck({ ...user, ...AccountLifecycle.erase(now) }, verified, now)
        .ok,
    ).toBe(false);
  });
});
