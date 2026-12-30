import { describe, it, expect } from 'vitest';
import { WalkInCall } from '@creativo/domains/booking/components';
import type { WalkInQueue } from '@creativo/domains/booking/entities';
import {
  localDate,
  utcMs,
  fixtureHash,
  deepFreeze,
  unwrapOk,
  FIXTURE_IDS,
} from '@creativo/domains/contracts/testing';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import { WalkInQueueSystem } from './walk-in-queue.system';

const { action, state } = WalkInCall;
const today = localDate('2026-09-29');
const now = utcMs('2026-09-29T10:00:00+03:00');
const locationId = FIXTURE_IDS.location;
const operationId = unwrapOk(ClientOperationId.parse('ticket-0000000000001'));
const add = {
  locationId,
  operationId,
  localDate: today,
  queueAction: action.Add,
} as const;
const ticket = {
  ticketNumber: 1,
  ticketState: state.Waiting,
  ticketRevision: 0,
  joinedAtUtcMs: now,
  issueDigest: fixtureHash('issue'),
  lastDigest: fixtureHash('issue'),
};
const queue: WalkInQueue = {
  id: locationId,
  localDate: today,
  tickets: [ticket],
};

describe('Walk-in queue', () => {
  it('is deterministic on frozen input and withholds private retry keys', () => {
    const frozen = deepFreeze(queue);
    const next = () =>
      WalkInQueueSystem.decide(frozen, today, add, fixtureHash('second'), now);
    expect(next()).toEqual(next());
    const answer = unwrapOk(next());
    expect(answer.affectedNumber).toBe(2);
    expect(answer.tickets[0]).toEqual({
      ticketNumber: 1,
      ticketState: state.Waiting,
      ticketRevision: 0,
      joinedAtUtcMs: now,
    });
    expect(frozen.tickets).toEqual([ticket]);
    expect(WalkInCall.decode({ ...answer, tickets: [ticket] }).ok).toBe(false);
  });
  it('never rolls a board backwards or lets a stale ticket address a new shop day', () => {
    const tomorrow = localDate('2026-09-30');
    expect(
      WalkInQueueSystem.decide(queue, tomorrow, add, fixtureHash('x'), now).ok,
    ).toBe(false);
    expect(
      unwrapOk(
        WalkInQueueSystem.decide(
          queue,
          tomorrow,
          { ...add, localDate: tomorrow },
          fixtureHash('x'),
          now,
        ),
      ).affectedNumber,
    ).toBe(1);
    expect(
      WalkInQueueSystem.decide(
        { ...queue, localDate: tomorrow },
        today,
        add,
        fixtureHash('x'),
        now,
      ).ok,
    ).toBe(false);
  });
  it('caps the board and rejects anonymous input carrying a name or an override', () => {
    const tickets = Array.from({ length: WalkInCall.cap }, (_, i) => ({
      ...ticket,
      ticketNumber: i + 1,
    }));
    expect(
      WalkInQueueSystem.decide(
        { ...queue, tickets },
        today,
        add,
        fixtureHash('new'),
        now,
      ).ok,
    ).toBe(false);
    expect(WalkInCall.isDay({ ...queue, tickets })).toBe(true);
    expect(
      WalkInCall.isDay({ ...queue, tickets: [{ ...ticket, ticketNumber: 2 }] }),
    ).toBe(false);
    expect(WalkInCall.accepts(add)).toBe(true);
    expect(WalkInCall.accepts({ ...add, name: 'private' })).toBe(false);
    expect(WalkInCall.accepts({ ...add, allowOverlap: true })).toBe(false);
  });
});
