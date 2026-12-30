import { describe, it, expect } from 'vitest';
import {
  FeedbackAction as A,
  FeedbackDecision,
} from '@creativo/domains/customers/components';
import { Role } from '@creativo/domains/identity/components';
import { decodeReadServiceRatings, decodeVisitFeedback } from './feedback.wire';

const auth = { uid: 'served', token: { roles: [Role.Client] } };
const draft = {
  feedbackAction: A.Save,
  appointmentId: 'visit',
  recipient: 'token',
  seatId: 'mine',
  expected: null,
  visitRevision: 3,
  rating: 4,
  message: 'Private',
};
const review = {
  feedbackAction: A.Review,
  id: 'receipt',
  expected: 1234,
  decision: FeedbackDecision.Approve,
  text: null,
};

describe('verified feedback wire', () => {
  it('binds only the signed-in actor and never accepts a bundled publication decision', () => {
    expect(decodeVisitFeedback({ data: draft }).ok).toBe(false);
    expect(decodeVisitFeedback({ data: draft, auth })).toEqual({
      ok: true,
      value: {
        ...draft,
        callerUserId: auth.uid,
        callerRoles: auth.token.roles,
      },
    });
    for (const patch of [
      { rating: 6 },
      { rating: 0 },
      { rating: 1.5 },
      { message: ' ' },
      { message: 'x'.repeat(501) },
      { visitRevision: -1 },
      { recipient: null },
      { seatId: 'a/b' },
      { appointmentId: '' },
      { leadUserId: 'admin' },
      { publish: true },
      { callerUserId: 'other' },
    ]) {
      expect(
        decodeVisitFeedback({ data: { ...draft, ...patch }, auth }).ok,
      ).toBe(false);
    }
    expect(
      decodeVisitFeedback({
        data: { feedbackAction: A.Request, appointmentId: 'v', expected: null },
        auth,
      }).ok,
    ).toBe(false);
    expect(
      decodeVisitFeedback({
        data: { feedbackAction: A.Request, appointmentId: 'v', expected: 12 },
        auth,
      }).ok,
    ).toBe(true);
  });
  it('requires an administrator with access to private words and a complete inbox cursor', () => {
    const admin = { uid: 'lead', token: { roles: [Role.Admin] } };
    expect(decodeVisitFeedback({ data: review, auth: admin }).ok).toBe(true);
    for (const roles of [
      [Role.Barber],
      [Role.Client],
      [Role.Admin, Role.Sysadmin],
      [],
    ]) {
      expect(
        decodeVisitFeedback({
          data: review,
          auth: { ...admin, token: { roles } },
        }).ok,
      ).toBe(false);
    }
    for (const afterId of [null, 'id']) {
      expect(
        decodeVisitFeedback({
          auth: admin,
          data: { feedbackAction: A.Inbox, afterId, afterStamp: 123 },
        }).ok,
      ).toBe(afterId !== null);
    }
  });
  it('keeps the public read limited to service and optional performer', () => {
    const input = { serviceId: 'beard', barberId: null };
    expect(decodeReadServiceRatings({ data: input })).toEqual({
      ok: true,
      value: input,
    });
    expect(
      decodeReadServiceRatings({ data: { ...input, appointmentId: 'v' } }).ok,
    ).toBe(false);
    expect(
      decodeReadServiceRatings({ data: { ...input, barberId: 'bad/id' } }).ok,
    ).toBe(false);
  });
});
