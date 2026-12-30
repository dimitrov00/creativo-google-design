import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  BookingLifecycle,
  DepositCall,
  DepositProvider,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  cents,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_IDS as ids,
} from '@creativo/domains/contracts/testing';
import { Currency, UserId } from '@creativo/domains/foundation/primitives';
import { DepositSystem as S } from './deposit.system';

const seat = {
  ...seatFixture({ tipCents: cents(700) }),
  priceCents: cents(1004),
};
const visit = appointmentFixture({ seats: [seat] });
const owner = registeredUserFixture({ id: ids.client });
const admin = registeredUserFixture({
  id: UserId.of('desk'),
  roles: [Role.Admin],
});

describe('deposit terms', () => {
  it('quotes only EUR for the sole account holder, rounding service principal down without tips', () => {
    const copy = structuredClone(visit);
    const q = S.quote(visit);
    expect(q).toMatchObject({
      amountCents: 200,
      principalCents: 1004,
      currency: Currency.EUR,
    });
    expect(S.quote(visit)).toEqual(q);
    expect(visit).toEqual(copy);
    for (const v of [
      null,
      { ...visit, seats: [] },
      { ...visit, seats: [seat, seat] },
      { ...visit, ownerUserId: admin.id },
      { ...visit, attachmentsClosed: true },
      { ...visit, seats: [{ ...seat, currency: Currency.USD }] },
      { ...visit, seats: [{ ...seat, priceCents: cents(249) }] },
    ])
      expect(S.quote(v)).toBeNull();
    expect(
      S.quote({ ...visit, seats: [{ ...seat, priceCents: cents(250) }] })
        ?.amountCents,
    ).toBe(50);
  });

  it('checks both role sources and refuses erased, suspended and support accounts', () => {
    expect(S.access(visit, owner, [], now)).toEqual({
      owner: true,
      admin: false,
    });
    expect(S.access(visit, admin, [Role.Admin], now)).toEqual({
      owner: false,
      admin: true,
    });
    const ownAdmin = { ...admin, id: owner.id };
    expect(S.access(visit, ownAdmin, [Role.Admin], now)?.admin).toBe(false);
    expect(S.access(visit, admin, [Role.Client], now)).toBeNull();
    for (const caller of [
      null,
      { ...admin, roles: [Role.Receptionist] },
      { ...owner, roles: [Role.Sysadmin] },
      { ...owner, ...AccountLifecycle.erase(now) },
      { ...admin, ...AccountLifecycle.block(BlockReason.Manual, null) },
    ])
      expect(S.access(visit, caller, [Role.Admin], now)).toBeNull();
    expect(
      S.access(visit, owner, [Role.Client, Role.Sysadmin], now),
    ).toBeNull();
  });

  it('closes the offer at the appointment boundary and never forges an amount from a redirect', () => {
    const who = S.access(visit, owner, [], now);
    const view = S.view(
      visit,
      null,
      null,
      now,
      DepositProvider.Simulator,
      who,
      'https://checkout.stripe.com/x',
    );
    expect(view).toMatchObject({
      depositState: DepositCall.state.Ready,
      canStart: true,
      canRefund: false,
      amountCents: 200,
      dueCents: 1004,
      checkoutUrl: null,
      revision: visit.revision,
    });
    expect(
      S.view(
        visit,
        null,
        null,
        visit.utcEpochMs,
        DepositProvider.Simulator,
        who,
        null,
      ).canStart,
    ).toBe(false);
    const missed = appointmentFixture({
      lifecycle: BookingLifecycle.noShow(now),
    });
    expect(
      S.view(missed, null, null, now, DepositProvider.Simulator, who, null),
    ).toMatchObject({ canStart: false, dueCents: 0 });
  });
});
