import { describe, expect, it } from 'vitest';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  deepFreeze,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY as localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  CartLineId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { privacyWorld } from '@creativo/domains/governance/testing';
import { WaitlistOutcomeSystem as system } from './waitlist-outcome.system';

const original = privacyWorld().state.waitlist[0];
if (!original) throw new Error('Missing fixture');
const deadline = UtcEpochMs.plusMs(now, 300_000);
const request = deepFreeze({
  ...original,
  localDates: [localDate],
  offerExpiresAtUtcMs: deadline,
});
const { ownerUserId, id, localDates } = request;
const slot = { localDate, locationId: FIXTURE_IDS.location };
const chair = {
  barberId: FIXTURE_IDS.barber,
  startMinutes: minute(600),
  endMinutes: endMinute(630),
};
const match = deepFreeze({
  ...slot,
  ...chair,
  requestId: id,
  barberIds: [chair.barberId],
  assignments: [{ ...chair, lineId: CartLineId.of('line'), barberIndex: 0 }],
});
const round = {
  ...slot,
  chairs: [chair],
  offeredAtUtcMs: now,
  expiresAtUtcMs: deadline,
  appointmentId: null,
  closedAtUtcMs: null,
  pushAccepted: null,
};
const waiting = { ownerUserId, localDates, eligibleDays: [slot], rounds: [] };
const body = deepFreeze({ ...waiting, rounds: [round] });
const history = deepFreeze({ id, ...body });
const path = [Collections.WaitlistOutcomes, id];

describe('private waitlist evidence', () => {
  it('separates eligibility from an offer and never duplicates the round', () => {
    expect(system.matched(null, request, match, now, null)).toEqual([
      WriteOp.set(path, waiting),
    ]);
    for (let i = 0; i < 2; i++) {
      expect(system.matched(null, request, match, now, deadline)).toEqual([
        WriteOp.set(path, body),
      ]);
    }
    expect(system.matched(history, request, match, now, deadline)).toEqual([]);
    expect(system.matched(history, request, match, now, null)).toEqual([]);
  });
  it('closes only the exact request round and cannot rewrite the visit on a replay', () => {
    const claimed = {
      ...round,
      closedAtUtcMs: now,
      appointmentId: AppointmentId.of('booked'),
    };
    expect(system.close(history, request, now, claimed.appointmentId)).toEqual([
      WriteOp.update(path, { rounds: [claimed] }),
    ]);
    expect(
      system.close({ ...history, rounds: [claimed] }, request, now, null),
    ).toEqual([]);
    expect(
      system.close(
        history,
        { ...request, offerExpiresAtUtcMs: null },
        now,
        null,
      ),
    ).toEqual([]);
  });
  it('never records a closure before the observed offer if the closing worker clock lags', () => {
    const lagging = UtcEpochMs.plusMs(now, -1);
    for (const appointmentId of [null, AppointmentId.of('claimed')]) {
      const closed = { ...round, appointmentId, closedAtUtcMs: now };
      expect(system.close(history, request, lagging, appointmentId)).toEqual([
        WriteOp.update(path, { rounds: [closed] }),
      ]);
    }
  });
  it('refuses incomplete or contradictory evidence instead of reporting fewer offers', () => {
    const guard = StoredDocumentSystem.guardOf(Collections.WaitlistOutcomes);
    expect(guard?.(history).ok).toBe(true);
    for (const change of [
      { localDates: [] },
      { eligibleDays: [] },
      { rounds: [round, round] },
      { rounds: [{ ...round, appointmentId: 'without-claim' }] },
      { rounds: [{ ...round, pushAccepted: 'unknown' }] },
      { rounds: [{ ...round, chairs: [] }] },
    ])
      expect(guard?.({ ...history, ...change }).ok).toBe(false);
  });
});
