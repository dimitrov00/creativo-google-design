import { describe, it, expect } from 'vitest';
import { RebookAction } from '@creativo/domains/analytics/components';
import { Role } from '@creativo/domains/identity/components';
import {
  decodeRebookReminder,
  decodeReadRebookReport,
} from './rebook-trial.wire';
const auth = { uid: 'member', token: { roles: [Role.Client] } };
const data = { rebookAction: RebookAction.Enable, revision: 0 };
describe('reminder boundary', () => {
  it('only accepts the session owner and a known action with a revision', () => {
    expect(decodeRebookReminder({ auth, data })).toEqual({
      ok: true,
      value: { ...data, callerUserId: auth.uid },
    });
    expect(decodeRebookReminder({ data }).ok).toBe(false);
    for (const extra of [
      { userId: 'other' },
      { revision: -1 },
      { rebookAction: 'EMAIL' },
      { delayed: false },
    ]) {
      expect(
        decodeRebookReminder({ auth, data: { ...data, ...extra } }).ok,
      ).toBe(false);
    }
  });
  it('rejects delegated users and personal filters on the shop report', () => {
    expect(decodeReadRebookReport({ auth, data: {} }).ok).toBe(false);
    const support = {
      uid: 'support',
      token: { roles: [Role.Admin, Role.Sysadmin] },
    };
    expect(decodeReadRebookReport({ auth: support, data: {} }).ok).toBe(false);
    const admin = { uid: 'owner', token: { roles: [Role.Admin] } };
    expect(decodeReadRebookReport({ auth: admin, data: {} }).ok).toBe(true);
    expect(
      decodeReadRebookReport({ auth: admin, data: { customerId: 'someone' } })
        .ok,
    ).toBe(false);
  });
});
