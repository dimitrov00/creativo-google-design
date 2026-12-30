import { describe, expect, it } from 'vitest';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { BookingPolicyCall } from '@creativo/domains/team/components';
import { deepFreeze, unwrapOk } from '@creativo/domains/contracts/testing';
import { BookingPolicyEditSystem } from './booking-policy-edit.system';

describe('BookingPolicyEditSystem', () => {
  const before = deepFreeze({ ...BookingPolicy.DEFAULT, autoConfirm: false });
  const input = deepFreeze({
    maxPartySize: 4,
    minLeadMinutes: 0,
    horizonMonths: 6,
    cancellationWindowHours: 12,
  });

  it('previews only editable fields without touching the supplied policy', () => {
    const preview = () =>
      unwrapOk(BookingPolicyEditSystem.preview(before, input));
    expect(preview()).toEqual({ ...before, ...input });
    expect(preview()).toEqual(preview());
    const cmd = deepFreeze(BookingPolicyCall.request(before, preview()));
    expect(BookingPolicyCall.read(cmd)).toEqual(cmd);
    expect(BookingPolicyCall.read({ ...cmd, maxPartySize: '5' })).toBeNull();
    expect(BookingPolicyCall.read({ ...cmd, minLeadMinutes: -1 })).toBeNull();
    expect(BookingPolicyCall.decodeSaved({ stale: null }).ok).toBe(false);
    expect(unwrapOk(BookingPolicyCall.decodeSaved({ stale: false }))).toEqual({
      stale: false,
    });
    expect(BookingPolicyEditSystem.plan(before, cmd)).toEqual(
      BookingPolicyEditSystem.plan(before, cmd),
    );
  });

  it.each([
    { cancellationWindowHours: -1 },
    { cancellationWindowHours: 1.5 },
    { cancellationWindowHours: 169 },
    { maxPartySize: 0 },
    { maxPartySize: 1.5 },
    { maxPartySize: 13 },
    { minLeadMinutes: -1 },
    { minLeadMinutes: 1441 },
    { horizonMonths: NaN },
    { horizonMonths: 0 },
    { horizonMonths: 13 },
  ])('refuses invalid drafts %o', (patch) => {
    expect(
      BookingPolicyEditSystem.preview(before, { ...input, ...patch }).ok,
    ).toBe(false);
  });
});
