import { describe, expect, it } from 'vitest';
import { Email } from '@creativo/domains/foundation/components';
import { OtpId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { ContactTransferSystem as transfer } from './contact-transfer.system';

const now = FIXTURE_NOW_UTC_MS;
const currentEmail = Email.of('initial@example.com');
const replacementEmail = Email.of('other@example.com');
const owner = deepFreeze(registeredUserFixture({ email: currentEmail }));
const proof = deepFreeze({
  userId: owner.id,
  currentEmail,
  replacementEmail,
  sessionRevision: null,
  currentId: OtpId.of('old-mail'),
  replacementId: OtpId.of('new-mail'),
  verifiedAtUtcMs: now,
  expiresAtUtcMs: UtcEpochMs.plusMs(now, 60_000),
});
const before = deepFreeze({
  owner,
  customer: null,
  holders: [owner],
  reservationMatches: true,
  invitations: [],
  pendingUploads: false,
});

describe('verified email transfer', () => {
  it('is pure and rechecks the verified owner at the commit boundary', () => {
    const plan = transfer.change(owner, proof, now);
    expect(transfer.change(owner, proof, now)).toEqual(plan);
    expect(plan).toMatchObject({
      email: replacementEmail,
      sessionRevision: proof.currentId,
    });
    expect(owner.email).toBe(currentEmail);
    expect(transfer.decide(before, proof, now)).toEqual({
      ok: true,
      value: owner,
    });
    expect(
      transfer.decide({ ...before, reservationMatches: false }, proof, now).ok,
    ).toBe(false);
    expect(
      transfer.decide({ ...before, pendingUploads: true }, proof, now).ok,
    ).toBe(false);
    expect(
      transfer.decide({ ...before, holders: [owner, owner] }, proof, now).ok,
    ).toBe(false);
    expect(
      transfer.decide(before, proof, UtcEpochMs.plusMs(now, 60_001)).ok,
    ).toBe(false);
  });

  it('never promotes an unverified, disabled or different Auth contact', () => {
    const account = deepFreeze({
      email: currentEmail,
      disabled: false,
      verified: true,
    });
    expect(transfer.ownsAddress(account, currentEmail)).toBe(true);
    expect(transfer.ownsAddress(account, replacementEmail)).toBe(false);
    expect(
      transfer.ownsAddress({ ...account, disabled: true }, currentEmail),
    ).toBe(false);
    expect(
      transfer.ownsAddress({ ...account, verified: false }, currentEmail),
    ).toBe(false);
  });
});
