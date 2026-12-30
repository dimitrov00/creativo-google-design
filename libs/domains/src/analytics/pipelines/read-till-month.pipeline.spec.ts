import { describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  BookingLifecycle,
  SeatOutcome,
  TillAction,
} from '@creativo/domains/booking/components';
import { TillSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  ClientOperationId,
  LocalDate,
  LocationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  blockedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { readTillMonth } from './read-till-month.pipeline';

const owner = UserId.of('owner');
const shop = locationFixture();
const monthStart = TillMonthCall.months(FIXTURE_TODAY)[0]!;
const request = { callerUserId: owner, locationId: shop.id, monthStart };
const seat = seatFixture({ outcome: SeatOutcome.worked(now) });
const visit = appointmentFixture({
  localDate: monthStart,
  lifecycle: BookingLifecycle.complete(now),
  seats: [seat],
});

function setup() {
  const store = memoryStore([
    {
      path: [Collections.Users, owner],
      body: bodyOf(registeredUserFixture({ id: owner, roles: [Role.Admin] })),
    },
    { path: [Collections.Locations, shop.id], body: bodyOf(shop) },
    { path: [Collections.Appointments, visit.id], body: bodyOf(visit) },
    {
      path: [Collections.TillRecords, visit.id],
      body: {
        ...TillSystem.price(visit)!,
        recordedBy: owner,
        utcEpochMs: now,
        tillAction: TillAction.Cash,
        previousId: null,
        operationId: unwrapOk(ClientOperationId.parse('month-cash-00000001')),
      },
    },
  ]);
  const ports = memoryTxPorts(store);
  return { store, ports, read: readTillMonth(ports) };
}

describe('readTillMonth', () => {
  it('queries a whole service month, reads current tender heads and writes nothing', async () => {
    const { store, ports, read } = setup();
    const next = LocalDate.addMonths(monthStart, 1);
    for (const [id, locationId, localDate] of [
      ['other-location', LocationId.of('elsewhere'), monthStart],
      ['previous', shop.id, LocalDate.addDays(monthStart, -1)],
      ['boundary', shop.id, next],
      ['last', shop.id, LocalDate.addDays(next, -1)],
    ] as const) {
      store.set(
        Collections.Appointments + '/' + AppointmentId.of(id),
        bodyOf({ ...visit, localDate, locationId }),
      );
    }
    const result = unwrapOk(await read(request));
    expect(result.days).toHaveLength(2);
    expect(result.days[0]).toMatchObject({
      localDate: monthStart,
      cashCents: seat.priceCents,
    });
    expect(result.days[1]).toMatchObject({
      localDate: LocalDate.addDays(next, -1),
      missing: 1,
    });
    expect(ports.plans.at(-1)).toEqual([]);
    expect(Object.keys(result).sort()).toEqual([
      'chairs',
      'days',
      'locationId',
      'monthStart',
    ]);
    expect(result.chairs).toMatchObject([
      {
        barberId: seat.barberId,
        chairSettlement: TillMonthCall.settlement.Cleared,
      },
      {
        barberId: seat.barberId,
        chairSettlement: TillMonthCall.settlement.Missing,
      },
    ]);
  });

  it('requires an active stored shop admin, an existing location and one of twelve complete local months', async () => {
    const { store, read } = setup();
    for (const start of [
      FIXTURE_TODAY,
      LocalDate.startOfMonth(FIXTURE_TODAY),
      LocalDate.addMonths(monthStart, -12),
      LocalDate.addDays(monthStart, 1),
    ]) {
      expect((await read({ ...request, monthStart: start })).ok).toBe(false);
    }
    expect(
      (
        await read({
          ...request,
          monthStart: LocalDate.addMonths(monthStart, -11),
        })
      ).ok,
    ).toBe(true);
    expect(
      (await read({ ...request, locationId: LocationId.of('missing') })).ok,
    ).toBe(false);
    for (const roles of [
      [Role.Receptionist],
      [Role.Barber],
      [Role.Client],
      [Role.Sysadmin, Role.Admin],
    ]) {
      store.set(
        Collections.Users + '/' + owner,
        bodyOf(registeredUserFixture({ id: owner, roles })),
      );
      expect((await read(request)).ok).toBe(false);
    }
    store.set(
      Collections.Users + '/' + owner,
      bodyOf(blockedUserFixture({ id: owner, roles: [Role.Admin] })),
    );
    expect((await read(request)).ok).toBe(false);
  });
});
