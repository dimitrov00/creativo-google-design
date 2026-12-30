import { describe, expect, it } from 'vitest';
import { Role } from '@creativo/domains/identity/components';
import { decodeReadTillMonth } from './till-month.wire';

describe('readTillMonth boundary', () => {
  const auth = { uid: 'user', token: { roles: [Role.Admin] } };
  const data = { locationId: 'shop', monthStart: '2026-01-01' };
  it('accepts one whole calendar month from a signed-in shop admin', () => {
    expect(decodeReadTillMonth({ data, auth })).toEqual({
      ok: true,
      value: { ...data, callerUserId: auth.uid },
    });
    expect(decodeReadTillMonth({ data }).ok).toBe(false);
    for (const roles of [
      [Role.Receptionist],
      [Role.Barber],
      [Role.Sysadmin, Role.Admin],
      [],
    ]) {
      expect(
        decodeReadTillMonth({ data, auth: { uid: auth.uid, token: { roles } } })
          .ok,
      ).toBe(false);
    }
  });
  it('never accepts external counts, sensitive context or partial periods', () => {
    for (const extra of [
      { countedCashCents: 500 },
      { customerId: 'name' },
      { monthStart: '2026-01-02' },
      { monthStart: '2026-13-01' },
      { locationId: '' },
    ]) {
      expect(
        decodeReadTillMonth({ data: { ...data, ...extra }, auth }).ok,
      ).toBe(false);
    }
  });
});
