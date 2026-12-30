import { describe, expect, it } from 'vitest';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS as start,
  fixtureHash,
  memoryStore,
  memoryTxPorts,
} from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import {
  OtpId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  ContactTransfer,
  OtpPurpose,
} from '@creativo/domains/identity/components';
import { ContactRecoverySystem } from '@creativo/domains/identity/systems';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { recoverContact, reserveContact } from './contact-recovery.pipeline';

const original = Email.of('former@example.com');
const replacement = Email.of('next@example.com');
const owner = registeredUserFixture({ email: original });
const pair = OtpId.of('pair');
const uid = owner.id;
const path = [Collections.Users, uid];
const receipt = [Collections.Otps, pair].join('/');
const timeout = ContactRecoverySystem.LEASE_MS;
const end = UtcEpochMs.plusMs(start, timeout);
const reservation = reserveContact(
  {
    userId: uid,
    currentId: pair,
    replacementId: OtpId.of('other'),
    sessionRevision: null,
    currentEmail: original,
    replacementEmail: replacement,
    verifiedAtUtcMs: start,
    expiresAtUtcMs: end,
  },
  start,
  fixtureHash,
);
const marker = reservation.path.join('/');

function rig(failure = '') {
  let now = end;
  let email = failure === 'before' ? original : replacement;
  let reads = 0;
  let edits = 0;
  const store = memoryStore([
    { path, body: bodyOf(owner) },
    { path: reservation.path, body: reservation.body },
  ]);
  store.set(receipt, {
    otpPurpose: OtpPurpose.ContactCurrent,
    contactUserId: uid,
    contactCurrentId: pair,
    sessionRevision: null,
    contactTransfer: ContactTransfer.Reserved,
  });
  const tx = memoryTxPorts(store, { nowUtcMs: () => now });
  const recover = recoverContact({
    ...tx,
    contactChangeEnabled: () => failure !== 'closed',
    readAuthContact: async () => {
      reads++;
      return Result.ok({
        email: failure === 'unknown' ? Email.of('third@example.com') : email,
        verified: failure !== 'unverified',
        disabled: failure === 'disabled',
      });
    },
    setVerifiedContact: async (target, address) => {
      expect(target).toBe(uid);
      expect(address).toBe(original);
      edits++;
      if (failure === 'lost-lease') {
        store.set(marker, {
          ...reservation.body,
          recoveryAtUtcMs: UtcEpochMs.plusMs(end, timeout),
        });
      }
      if (failure !== 'ignored') email = address;
      if (failure === 'ack')
        return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
      return Result.ok(undefined);
    },
  });
  return {
    store,
    recover: () => recover(uid),
    reads: () => reads,
    edits: () => edits,
    email: () => email,
    at: (stamp: UtcEpochMs) => {
      now = stamp;
    },
  };
}

describe('contact rollback after interruption', () => {
  it('reserves no raw addresses and leaves an active writer undisturbed', async () => {
    const r = rig();
    expect(marker).toBe('contactTransfers/' + uid);
    expect(JSON.stringify(r.store.get(marker))).not.toContain('@');
    r.at(UtcEpochMs.plusMs(end, -1));
    expect((await r.recover()).ok).toBe(false);
    expect(r.store.get(marker)).toEqual(reservation.body);
    expect(r.reads()).toBe(0);
  });

  it.each(['before', 'after', 'receipt-expired'])(
    'restores only the initial account (%s)',
    async (step) => {
      const r = rig(step);
      if (step === 'receipt-expired') r.store.delete(receipt);
      expect((await r.recover()).ok).toBe(true);
      expect(r.store.has(marker)).toBe(false);
      expect(r.email()).toBe(original);
      expect(r.store.get(path.join('/'))).toEqual(bodyOf(owner));
      if (step === 'receipt-expired') expect(r.store.has(receipt)).toBe(false);
      else
        expect(r.store.get(receipt)?.['contactTransfer']).toBe(
          ContactTransfer.Aborted,
        );
      const reads = r.reads();
      expect((await r.recover()).ok).toBe(true);
      expect(r.reads()).toBe(reads);
      expect(r.edits()).toBe(step === 'before' ? 0 : 1);
    },
  );

  it('recovers a lost provider acknowledgement only after the second lease, without a second write', async () => {
    const r = rig('ack');
    expect((await r.recover()).ok).toBe(false);
    expect(r.store.has(marker)).toBe(true);
    expect((await r.recover()).ok).toBe(false);
    r.at(UtcEpochMs.plusMs(end, timeout));
    expect((await r.recover()).ok).toBe(true);
    expect(r.edits()).toBe(1);
    expect(r.store.has(marker)).toBe(false);
  });

  it.each([
    'closed',
    'disabled',
    'unverified',
    'unknown',
    'ignored',
    'lost-lease',
  ])('keeps the lock when verification fails (%s)', async (step) => {
    const r = rig(step);
    expect((await r.recover()).ok).toBe(false);
    expect(r.store.has(marker)).toBe(true);
    expect(r.edits()).toBe(step === 'ignored' || step === 'lost-lease' ? 1 : 0);
    expect(r.store.get(receipt)?.['contactTransfer']).toBe(
      ContactTransfer.Reserved,
    );
  });

  it.each(['duplicate', 'changed', 'deleted', 'revision'])(
    'avoids provider access for a %s owner',
    async (step) => {
      const r = rig();
      const key = path.join('/');
      if (step === 'duplicate')
        r.store.set(
          [Collections.Users, UserId.of('second')].join('/'),
          bodyOf(owner),
        );
      if (step === 'changed')
        r.store.set(key, { ...bodyOf(owner), email: replacement });
      if (step === 'deleted') r.store.delete(key);
      if (step === 'revision')
        r.store.set(key, { ...bodyOf(owner), sessionRevision: pair });
      expect((await r.recover()).ok).toBe(false);
      expect(r.reads()).toBe(0);
      expect(r.store.get(marker)).toEqual(reservation.body);
    },
  );
});
