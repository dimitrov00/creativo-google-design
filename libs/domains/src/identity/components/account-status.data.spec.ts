import { describe, expect, it } from 'vitest';
import { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { AccountsErrorCode } from '@creativo/domains/identity/errors';
import { utcMs } from '@creativo/domains/contracts/testing';
import {
  AccountLifecycle,
  AccountStatus,
  BlockReason,
} from './account-status.data';

/*
 * The cases of the legacy accounts `account-status.spec.ts` and
 * `block-reason.spec.ts` (deleted in Phase 4b; ledger
 * `docs/architecture/flips/phase-4b-delete.md` §11.1), copied while the class
 * path still ran its own specs, and run against the flat lifecycle slice:
 * instants are `UtcEpochMs`, and a permanent block carries `blockedUntilUtcMs:
 * null` instead of omitting it.
 */

/** 2026-07-22T12:00:00 Europe/Sofia (UTC+3) as a literal instant. */
const NOW = utcMs('2026-07-22T12:00:00+03:00');
const minutesFrom = (at: UtcEpochMs, n: number): UtcEpochMs =>
  UtcEpochMs.plusMs(at, n * 60_000);

describe('AccountLifecycle', () => {
  it('active() is a shared singleton (no reason field)', () => {
    expect(AccountLifecycle.active()).toEqual({ accountStatus: 'ACTIVE' });
    expect(AccountLifecycle.active()).toBe(AccountLifecycle.active());
    expect(AccountLifecycle.unblock()).toBe(AccountLifecycle.active());
  });

  it('block() carries the reason and a null until when permanent', () => {
    const lifecycle = AccountLifecycle.block(BlockReason.TermsViolation, null);
    expect(lifecycle).toEqual({
      accountStatus: 'BLOCKED',
      blockReason: 'TERMS_VIOLATION',
      blockedUntilUtcMs: null,
    });
  });

  it('block() with an until keeps the expiry', () => {
    const untilUtcMs = minutesFrom(NOW, 60);
    const lifecycle = AccountLifecycle.block(
      BlockReason.ExcessiveFailedAttempts,
      untilUtcMs,
    );
    expect(lifecycle.accountStatus).toBe(AccountStatus.Blocked);
    expect(lifecycle.blockedUntilUtcMs).toBe(untilUtcMs);
  });

  it('isBlockedAt() — active is never blocked', () => {
    expect(AccountLifecycle.isBlockedAt(AccountLifecycle.active(), NOW)).toBe(
      false,
    );
  });

  it('isBlockedAt() — a permanent block is always blocked', () => {
    expect(
      AccountLifecycle.isBlockedAt(
        AccountLifecycle.block(BlockReason.Manual, null),
        NOW,
      ),
    ).toBe(true);
  });

  it('isBlockedAt() — a temporary block auto-clears once until has passed', () => {
    const future = AccountLifecycle.block(
      BlockReason.FraudSuspect,
      minutesFrom(NOW, 5),
    );
    const past = AccountLifecycle.block(
      BlockReason.FraudSuspect,
      minutesFrom(NOW, -5),
    );
    expect(AccountLifecycle.isBlockedAt(future, NOW)).toBe(true);
    expect(AccountLifecycle.isBlockedAt(past, NOW)).toBe(false);
  });

  it('isBlockedAt() — the expiry instant itself is already clear', () => {
    const lifecycle = AccountLifecycle.block(BlockReason.Manual, NOW);
    expect(
      AccountLifecycle.isBlockedAt(lifecycle, UtcEpochMs.plusMs(NOW, -1)),
    ).toBe(true);
    expect(AccountLifecycle.isBlockedAt(lifecycle, NOW)).toBe(false);
  });

  it('erase() is the terminal variant — the tag and its stamp, no block fields (P3-RU-17)', () => {
    const lifecycle = AccountLifecycle.erase(NOW);
    expect(lifecycle).toEqual({
      accountStatus: 'ERASED',
      accountErasedAtUtcMs: NOW,
    });
    expect(lifecycle.accountStatus).toBe(AccountStatus.Erased);
  });

  it('isErased() — only the erased variant', () => {
    expect(AccountLifecycle.isErased(AccountLifecycle.erase(NOW))).toBe(true);
    expect(AccountLifecycle.isErased(AccountLifecycle.active())).toBe(false);
    expect(
      AccountLifecycle.isErased(
        AccountLifecycle.block(BlockReason.Manual, null),
      ),
    ).toBe(false);
  });

  it('isBlockedAt() — an erased account is denied at ANY instant, before or after its stamp', () => {
    const lifecycle = AccountLifecycle.erase(NOW);
    for (const at of [
      minutesFrom(NOW, -60 * 24 * 365),
      UtcEpochMs.plusMs(NOW, -1),
      NOW,
      minutesFrom(NOW, 60 * 24 * 365 * 10),
    ]) {
      expect(AccountLifecycle.isBlockedAt(lifecycle, at)).toBe(true);
    }
  });
});

describe('AccountStatus', () => {
  it('names the three states, SCREAMING, each once', () => {
    const statuses = Object.values(AccountStatus);
    expect(statuses).toEqual(['ACTIVE', 'BLOCKED', 'ERASED']);
    expect(new Set(statuses).size).toBe(statuses.length);
  });
});

describe('BlockReason', () => {
  it('is v2’s vocabulary, upper-snaked, each once', () => {
    expect([...AccountLifecycle.BLOCK_REASONS].sort()).toEqual(
      [
        'EXCESSIVE_FAILED_ATTEMPTS',
        'FRAUD_SUSPECT',
        'MANUAL',
        'TERMS_VIOLATION',
      ].sort(),
    );
    expect(new Set(AccountLifecycle.BLOCK_REASONS).size).toBe(
      AccountLifecycle.BLOCK_REASONS.length,
    );
  });

  it('isBlockReason narrows known reasons and rejects strangers', () => {
    expect(AccountLifecycle.isBlockReason('MANUAL')).toBe(true);
    expect(AccountLifecycle.isBlockReason('FRAUD_SUSPECT')).toBe(true);
    expect(AccountLifecycle.isBlockReason('BOGUS_REASON')).toBe(false);
    // The pre-flatten lowercase spelling is a stranger now — no shim converts
    // it.
    expect(AccountLifecycle.isBlockReason('manual')).toBe(false);
    expect(AccountLifecycle.isBlockReason(7)).toBe(false);
  });

  it('parseBlockReason accepts a known reason', () => {
    const result = AccountLifecycle.parseBlockReason('TERMS_VIOLATION');
    expect(result).toEqual({ ok: true, value: 'TERMS_VIOLATION' });
  });

  it('parseBlockReason rejects an unknown reason with the accounts code', () => {
    const result = AccountLifecycle.parseBlockReason('made_up');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        errorCode: AccountsErrorCode.BlockReasonInvalid,
        attempted: 'made_up',
      });
    }
  });
});
