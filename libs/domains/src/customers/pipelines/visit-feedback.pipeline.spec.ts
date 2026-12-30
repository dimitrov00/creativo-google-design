import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  barberFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections as C } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  bodyOf,
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackDecision as D,
  FeedbackStatus as S,
} from '@creativo/domains/customers/components';
import {
  BarberId,
  FeedbackId,
  LocalDate,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { readServiceRatings, visitFeedback } from './visit-feedback.pipeline';

const lead = UserId.of('named-lead'),
  other = UserId.of('other-admin');
const admin = { callerUserId: lead, callerRoles: [Role.Admin] };
const owner = {
  callerUserId: ids.client,
  callerRoles: [Role.Client],
  appointmentId: ids.appointment,
};
const scope = { serviceId: ids.service, barberId: null };
const view = { ...owner, feedbackAction: A.View };
const box = {
  ...admin,
  feedbackAction: A.Inbox,
  afterId: null,
  afterStamp: null,
};
const worked = seatFixture({ outcome: SeatOutcome.worked(now) });
const visit = appointmentFixture({
  lifecycle: BookingLifecycle.complete(now),
  seats: [worked],
});
const blank = { buckets: [0, 0, 0, 0, 0], latest: null };

function rig() {
  const store = memoryStore([
    ...[lead, other, ids.client].map((id) => ({
      path: [C.Users, id],
      body: bodyOf(
        registeredUserFixture({
          id,
          roles: [id === ids.client ? Role.Client : Role.Admin],
          firstName: id === other ? 'Mira' : 'Iva',
        }),
      ),
    })),
    {
      path: [C.Customers, ids.customer],
      body: bodyOf(customerFixture({ id: ids.customer, userId: ids.client })),
    },
    { path: [C.Appointments, visit.id], body: bodyOf(visit) },
    { path: [C.Services, ids.service], body: bodyOf(serviceFixture()) },
    { path: [C.Barbers, ids.barber], body: bodyOf(barberFixture()) },
  ]);
  const tx = memoryTxPorts(store);
  const call = visitFeedback(tx);
  const read = readServiceRatings(tx);
  const request = async () => {
    unwrapOk(await call({ ...admin, feedbackAction: A.Claim }));
    const { recipient } = unwrapOk(await call(view));
    if (!recipient) throw new Error('recipient');
    return {
      ...owner,
      feedbackAction: A.Save,
      recipient,
      visitRevision: visit.revision,
      seatId: ids.seat,
      rating: 4,
      message: 'private words',
      expected: null,
    } as const;
  };
  const submit = async () => {
    const draft = await request();
    const [saved] = unwrapOk(await call(draft)).rows;
    if (!saved) throw new Error('no thread');
    return { draft, saved };
  };
  const publish = async () => {
    const { saved } = await submit();
    const [pending] = unwrapOk(
      await call({
        ...owner,
        feedbackAction: A.Request,
        expected: saved.updatedAtUtcMs,
      }),
    ).rows;
    if (!pending) throw new Error('no request');
    const review = {
      ...admin,
      feedbackAction: A.Review,
      id: pending.id,
      expected: pending.updatedAtUtcMs,
      decision: D.Approve,
      text: null,
    };
    const [published] = unwrapOk(await call(review)).rows;
    if (!published) throw new Error('no approval');
    return { published, review };
  };
  return { store, call, read, request, submit, publish };
}

describe('verified feedback transaction', () => {
  it('requires a named lead and private draft before any consent, never granting a lead publication authority alone', async () => {
    const { store, call, submit, read } = rig();
    expect(unwrapOk(await call(view)).recipient).toBeNull();
    const { draft, saved } = await submit();
    expect(saved).toMatchObject({
      rating: 4,
      feedbackStatus: S.Private,
      recipientName: 'Iva Petrova',
    });
    expect((await call(draft)).ok).toBe(false);
    expect(
      [...store.keys()].filter((k) => k.startsWith(C.VisitFeedback + '/')),
    ).toHaveLength(1);
    expect(unwrapOk(await read(scope))).toEqual(blank);
    const response = unwrapOk(await call(box));
    expect(response.rows).toEqual([saved]);
    expect(JSON.stringify(response)).not.toContain(ids.client);
    expect(response.rows[0]).not.toHaveProperty('appointmentId');
    const review = {
      ...admin,
      feedbackAction: A.Review,
      id: saved.id,
      expected: saved.updatedAtUtcMs,
    };
    expect(
      (await call({ ...review, decision: D.Approve, text: null })).ok,
    ).toBe(false);
    unwrapOk(await call({ ...review, decision: D.Reply, text: 'Thank you' }));
    expect(unwrapOk(await call(view)).rows[0]?.reply).toBe('Thank you');
    expect(
      (
        await call({
          ...owner,
          feedbackAction: A.Request,
          expected: saved.updatedAtUtcMs,
        })
      ).ok,
    ).toBe(false);
    expect(unwrapOk(await read(scope))).toEqual(blank);
    const doc = store.get(C.VisitFeedback + '/' + saved.id);
    expect(
      StoredDocumentSystem.guardOf(C.VisitFeedback)?.({ id: saved.id, ...doc })
        .ok,
    ).toBe(true);
    expect(
      StoredDocumentSystem.guardOf(C.VisitFeedback)?.({
        id: saved.id,
        ...doc,
        rating: 9,
      }).ok,
    ).toBe(false);
  });

  it('requires both token and stored permissions, refuses takeover, and never forwards an old private thread', async () => {
    const { store, call, submit } = rig();
    const { saved } = await submit();
    for (const callerRoles of [
      [Role.Client],
      [Role.Sysadmin, Role.Admin],
      [Role.Barber],
      [],
    ]) {
      expect((await call({ ...box, callerRoles })).ok).toBe(false);
    }
    const rival = { ...box, callerUserId: other };
    expect(unwrapOk(await call(rival)).rows).toEqual([]);
    expect((await call({ ...rival, feedbackAction: A.Claim })).ok).toBe(false);
    expect((await call({ ...rival, feedbackAction: A.Release })).ok).toBe(
      false,
    );
    unwrapOk(await call({ ...admin, feedbackAction: A.Release }));
    unwrapOk(await call({ ...rival, feedbackAction: A.Claim }));
    expect(unwrapOk(await call(rival)).rows).toEqual([]);
    expect(
      (
        await call({
          ...owner,
          feedbackAction: A.Request,
          expected: saved.updatedAtUtcMs,
        })
      ).ok,
    ).toBe(false);
    const key = C.Users + '/' + other;
    store.set(key, {
      ...store.get(key),
      ...AccountLifecycle.block(BlockReason.Manual, null),
    });
    expect((await call(rival)).ok).toBe(false);
    expect(unwrapOk(await call(view)).leadName).toBeNull();
  });

  it('publishes only a score and coarse month, requires a reason to remove, and allows a private correction', async () => {
    const { call, read, publish } = rig();
    const { published, review } = await publish();
    expect((await call(review)).ok).toBe(false);
    const publicSummary = {
      buckets: [0, 0, 0, 1, 0],
      latest: LocalDate.monthKey(visit.localDate),
    };
    expect(unwrapOk(await read(scope))).toEqual(publicSummary);
    expect(unwrapOk(await read({ ...scope, barberId: ids.barber }))).toEqual(
      publicSummary,
    );
    expect(
      unwrapOk(await read({ ...scope, barberId: BarberId.of('unknown') })),
    ).toEqual(blank);
    const removal = {
      ...review,
      decision: D.Remove,
      expected: published.updatedAtUtcMs,
    };
    expect((await call(removal)).ok).toBe(false);
    unwrapOk(await call({ ...removal, text: 'Incorrect service' }));
    expect(unwrapOk(await read(scope))).toEqual(blank);
    const {
      recipient,
      rows: [declined],
    } = unwrapOk(await call(view));
    expect(declined?.reason).toBe('Incorrect service');
    if (!declined || !recipient) throw new Error('no decision');
    const answer = unwrapOk(
      await call({
        ...owner,
        feedbackAction: A.Save,
        recipient,
        visitRevision: visit.revision,
        seatId: ids.seat,
        rating: 1,
        message: null,
        expected: declined.updatedAtUtcMs,
      }),
    );
    expect(answer.rows).toMatchObject([
      { feedbackStatus: S.Private, reason: null, rating: 1 },
    ]);
    expect(unwrapOk(await read(scope))).toEqual(blank);
  });

  it('refuses stale, unworked, different-customer and erasing records and removes a corrected outcome from the public count', async () => {
    const { call, read, publish, store } = rig();
    const { published } = await publish();
    const key = C.Appointments + '/' + visit.id;
    for (const patch of [
      { revision: visit.revision + 1 },
      { seats: [seatFixture({ outcome: SeatOutcome.noShow(now) })] },
      { seats: [{ ...worked, seatId: SeatId.of('other') }] },
      { ...BookingLifecycle.confirm(now) },
    ]) {
      store.set(key, { ...bodyOf(visit), ...patch });
      expect(unwrapOk(await read(scope))).toEqual(blank);
      expect(unwrapOk(await call(view)).rows[0]?.current).toBe(false);
    }
    const record = C.Customers + '/' + ids.customer;
    const original = store.get(record);
    for (const patch of [
      { userId: other },
      { erasureStatus: ErasureStatus.Erasing },
    ]) {
      store.set(record, { ...original, ...patch });
      expect((await call(view)).ok).toBe(false);
      expect(unwrapOk(await call(box)).rows).toEqual([]);
    }
    store.set(record, { ...original });
    unwrapOk(
      await call({
        ...owner,
        feedbackAction: A.Delete,
        expected: published.updatedAtUtcMs,
      }),
    );
    expect(store.has(C.VisitFeedback + '/' + published.id)).toBe(false);
  });

  it('refuses stale recipients and swapped seat, supports withdrawal after approval', async () => {
    const first = rig();
    const draft = await first.request();
    expect(
      (await first.call({ ...draft, recipient: FeedbackId.of('other') })).ok,
    ).toBe(false);
    expect(
      (await first.call({ ...draft, seatId: SeatId.of('other') })).ok,
    ).toBe(false);
    expect(
      (await first.call({ ...draft, visitRevision: visit.revision + 1 })).ok,
    ).toBe(false);
    const { call, read, publish } = rig();
    const { published } = await publish();
    const hidden = unwrapOk(
      await call({
        ...owner,
        feedbackAction: A.Hide,
        expected: published.updatedAtUtcMs,
      }),
    );
    expect(hidden.rows[0]?.feedbackStatus).toBe(S.Private);
    expect(unwrapOk(await read(scope))).toEqual(blank);
  });

  it('pages all lead threads across a tied timestamp with no duplicate', async () => {
    const { store, call, submit } = rig();
    const { saved } = await submit();
    const doc = store.get(C.VisitFeedback + '/' + saved.id);
    for (let i = 0; i < FeedbackCall.PAGE; i++)
      store.set(C.VisitFeedback + '/other-' + i, { ...doc });
    const first = unwrapOk(await call(box));
    expect(first.more).toBe(true);
    const last = first.rows.at(-1);
    if (!last) throw new Error('missing cursor');
    const next = unwrapOk(
      await call({ ...box, afterId: last.id, afterStamp: last.updatedAtUtcMs }),
    );
    expect(next.more).toBe(false);
    expect(
      new Set([...first.rows, ...next.rows].map((row) => row.id)).size,
    ).toBe(FeedbackCall.PAGE + 1);
  });
});
