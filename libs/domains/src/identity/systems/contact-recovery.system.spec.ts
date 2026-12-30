import { describe, expect, it } from 'vitest';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS as now,
} from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import { OtpId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  BlockReason,
} from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { ContactRecoverySystem as recovery } from './contact-recovery.system';

const currentEmail = Email.of('current@example.com');
const owner = registeredUserFixture({ email: currentEmail });
const end = UtcEpochMs.plusMs(now, recovery.LEASE_MS);
const proof = deepFreeze({
  userId: owner.id,
  currentId: OtpId.of('pair'),
  replacementId: OtpId.of('other'),
  sessionRevision: null,
  currentEmail,
  replacementEmail: Email.of('new@example.com'),
  verifiedAtUtcMs: now,
  expiresAtUtcMs: end,
});
const lock = deepFreeze({
  id: owner.id,
  currentId: proof.currentId,
  previousRevision: null,
  currentDigest: 'a'.repeat(64),
  replacementDigest: 'b'.repeat(64),
  reservedAtUtcMs: now,
  recoveryAtUtcMs: null,
});

describe('contact recovery lease', () => {
  it('is pure, excludes other pairs and has no overlap with takeover at the deadline', () => {
    expect(recovery.LEASE_MS).toBeGreaterThan(60_000);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(recovery.owns(lock, proof, now)).toBe(true);
      expect(recovery.owns(lock, proof, UtcEpochMs.plusMs(now, -1))).toBe(
        false,
      );
      expect(recovery.owns(lock, proof, UtcEpochMs.plusMs(end, -1))).toBe(true);
      expect(recovery.stale(lock, UtcEpochMs.plusMs(end, -1))).toBe(false);
      expect(recovery.owns(lock, proof, end)).toBe(false);
      expect(recovery.stale(lock, end)).toBe(true);
      expect(
        recovery.owns(lock, { ...proof, currentId: proof.replacementId }, now),
      ).toBe(false);
      expect(recovery.owns(null, proof, now)).toBe(false);
    }
  });

  it('fences a crashed recovery attempt after takeover or release', () => {
    const claimed = { ...lock, recoveryAtUtcMs: end };
    const retry = UtcEpochMs.plusMs(end, recovery.LEASE_MS);
    expect(recovery.owns(claimed, proof, now)).toBe(false);
    expect(recovery.stale(claimed, end)).toBe(false);
    expect(recovery.recovering(claimed, claimed, end)).toBe(true);
    expect(recovery.stale(claimed, retry)).toBe(true);
    expect(recovery.recovering(claimed, claimed, retry)).toBe(false);
    expect(
      recovery.recovering(
        { ...claimed, recoveryAtUtcMs: retry },
        claimed,
        retry,
      ),
    ).toBe(false);
    expect(recovery.recovering(null, claimed, end)).toBe(false);
  });

  it('protects prior revisions and erasure without changing booking pauses', () => {
    const paused = {
      ...owner,
      ...AccountLifecycle.block(BlockReason.Manual, null),
    };
    const erased = { ...owner, ...AccountLifecycle.erase(now) };
    expect(recovery.originalOwner(lock, paused, lock.currentDigest)).toBe(true);
    expect(recovery.originalOwner(lock, erased, lock.currentDigest)).toBe(
      false,
    );
    expect(recovery.originalOwner(lock, owner, lock.replacementDigest)).toBe(
      false,
    );
    expect(
      recovery.originalOwner(
        lock,
        { ...owner, sessionRevision: proof.currentId },
        lock.currentDigest,
      ),
    ).toBe(false);
  });
});
