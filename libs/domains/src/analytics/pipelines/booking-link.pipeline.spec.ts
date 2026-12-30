import { describe, expect, it } from 'vitest';
import {
  BookingLinkCall,
  BookingLinkChannel,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import {
  BookingLifecycle,
  Placement,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  barberFixture,
  locationFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  bodyOf,
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY as today,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  LocalDate,
  Result,
  ServiceId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  blockedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  readBookingLinkReport,
  trackBookingLink,
  type TrackBookingLinkCommand,
} from './booking-link.pipeline';

const owner = UserId.of('shop-owner');
const period = { callerUserId: owner, startDate: today, endDate: today };
const open: TrackBookingLinkCommand = {
  callerUserId: null,
  appointmentId: null,
  event: BookingLinkEvent.Open,
  serviceId: ids.service,
  barberId: ids.barber,
  attemptId: unwrapOk(ClientOperationId.parse('g07-tab-one-000000')),
};
const secondAttempt = unwrapOk(ClientOperationId.parse('g07-tab-two-000000'));
const confirm: TrackBookingLinkCommand = {
  ...open,
  event: BookingLinkEvent.Confirmed,
  callerUserId: ids.client,
  appointmentId: ids.appointment,
};

function setup() {
  let clock = now;
  const shop = locationFixture();
  const visit = appointmentFixture({
    revision: 0,
    bookedAtUtcMs: now,
    lifecycle: BookingLifecycle.confirm(now),
  });
  const store = memoryStore([
    {
      path: [Collections.Users, owner],
      body: bodyOf(registeredUserFixture({ id: owner, roles: [Role.Admin] })),
    },
    { path: [Collections.Locations, shop.id], body: bodyOf(shop) },
    {
      path: [Collections.Services, ids.service],
      body: bodyOf(serviceFixture()),
    },
    { path: [Collections.Barbers, ids.barber], body: bodyOf(barberFixture()) },
    { path: [Collections.Appointments, ids.appointment], body: bodyOf(visit) },
  ]);
  const ports = {
    ...memoryTxPorts(store, { nowUtcMs: () => clock }),
    defaultLocationId: shop.id,
    loadLocation: async () => Result.ok(shop),
  };
  return {
    store,
    ports,
    visit,
    setNow: (stamp: UtcEpochMs) => {
      clock = stamp;
    },
    track: trackBookingLink(ports),
    read: readBookingLinkReport(ports),
  };
}

const yes = Result.ok({ accepted: true });
const no = Result.ok({ accepted: false });

describe('booking links', () => {
  it('attributes one booking to one original opening across retries and rival attempts', async () => {
    const { track, read, store, ports } = setup();
    expect(await track(confirm)).toEqual(no);
    expect(await track(open)).toEqual(yes);
    expect(await track(open)).toEqual(yes);
    expect(await track({ ...open, barberId: null })).toEqual(no);
    expect(await track({ ...open, event: BookingLinkEvent.Stale })).toEqual(no);
    expect(await track({ ...confirm, callerUserId: owner })).toEqual(no);
    expect(await track({ ...confirm, barberId: null })).toEqual(no);
    expect(await track(confirm)).toEqual(yes);
    expect(ports.plans.at(-1)).toHaveLength(3);
    expect(await track(confirm)).toEqual(yes);
    expect(ports.plans.at(-1)).toEqual([]);
    expect(await track({ ...open, attemptId: secondAttempt })).toEqual(yes);
    expect(await track({ ...confirm, attemptId: secondAttempt })).toEqual(no);
    const report = unwrapOk(await read(period));
    expect(
      report.channels.find((row) => row.channel === BookingLinkChannel.Both),
    ).toEqual({
      channel: BookingLinkChannel.Both,
      opens: 2,
      stale: 0,
      confirmed: 1,
    });
    const data = [...store].filter(([key]) => key.startsWith('bookingLink'));
    for (const [path, body] of data) {
      const [group, id] = path.split('/');
      const guard = StoredDocumentSystem.guardOf(group ?? '');
      expect(guard?.({ id: id ?? '', ...body }).ok).toBe(true);
    }
    for (const value of [
      ids.appointment,
      ids.client,
      ids.barber,
      ids.service,
      open.attemptId,
      'Maria',
    ]) {
      expect(JSON.stringify({ data, report })).not.toContain(value);
    }
  });

  it('counts genuine unavailable links separately, including after the catalog changes', async () => {
    const { track, store, read } = setup();
    const stale = { ...open, event: BookingLinkEvent.Stale };
    expect(await track(stale)).toEqual(no);
    store.delete(Collections.Services + '/' + ids.service);
    expect(await track(open)).toEqual(no);
    expect(await track(stale)).toEqual(yes);
    store.set(
      Collections.Services + '/' + ids.service,
      bodyOf(serviceFixture()),
    );
    expect(await track(stale)).toEqual(yes);
    expect(await track(open)).toEqual(no);
    expect(await track(confirm)).toEqual(no);
    const report = unwrapOk(await read(period));
    expect(BookingLinkCall.empty(report)).toBe(false);
    expect(report.channels).toContainEqual({
      channel: BookingLinkChannel.Both,
      opens: 0,
      stale: 1,
      confirmed: 0,
    });
  });

  it('credits the opening day when a booking crosses midnight, never at the 24-hour boundary', async () => {
    const { track, read, setNow, store, visit } = setup();
    expect(await track(open)).toEqual(yes);
    const later = UtcEpochMs.plusHours(now, 17);
    setNow(later);
    store.set(Collections.Appointments + '/' + ids.appointment, {
      ...bodyOf(visit),
      bookedAtUtcMs: later,
    });
    expect(await track(confirm)).toEqual(yes);
    expect(unwrapOk(await read(period)).channels).toContainEqual({
      channel: BookingLinkChannel.Both,
      opens: 1,
      stale: 0,
      confirmed: 1,
    });
    const tomorrow = LocalDate.addDays(today, 1);
    expect(
      BookingLinkCall.empty(
        unwrapOk(
          await read({ ...period, startDate: tomorrow, endDate: tomorrow }),
        ),
      ),
    ).toBe(true);
    setNow(UtcEpochMs.plusDays(now, 1));
    expect(await track(confirm)).toEqual(no);
    expect(await track(open)).toEqual(no);
  });

  it('rejects pre-existing, edited, staff or unrelated appointments and joins on the same seat', async () => {
    const { track, store, visit } = setup();
    expect(await track(open)).toEqual(yes);
    for (const patch of [
      { revision: 1 },
      { placement: Placement.Staff },
      { bookedAtUtcMs: UtcEpochMs.plusMs(now, -1) },
      { bookedAtUtcMs: null },
      { bookedAtUtcMs: UtcEpochMs.plusMs(now, 1) },
      { bookedFromAppointmentId: AppointmentId.of('earlier') },
      {
        seats: [
          seatFixture({ serviceId: ServiceId.of('other') }),
          seatFixture({ barberId: BarberId.of('another') }),
        ],
      },
    ]) {
      store.set(Collections.Appointments + '/' + ids.appointment, {
        ...bodyOf(visit),
        ...patch,
      });
      expect(await track(confirm)).toEqual(no);
    }
    expect((await track({ ...confirm, callerUserId: null })).ok).toBe(false);
    expect((await track({ ...open, serviceId: null, barberId: null })).ok).toBe(
      false,
    );
  });

  it('limits the read to the active shop admin and never returns a truncated window', async () => {
    const { store, read, ports } = setup();
    expect(
      (await read({ ...period, startDate: LocalDate.addDays(today, -31) })).ok,
    ).toBe(false);
    expect(
      (await read({ ...period, endDate: LocalDate.addDays(today, 1) })).ok,
    ).toBe(false);
    expect(ports.transactions).toHaveLength(0);
    for (const user of [
      registeredUserFixture({ roles: [Role.Client] }),
      registeredUserFixture({ roles: [Role.Sysadmin] }),
      registeredUserFixture({ roles: [Role.Receptionist] }),
      blockedUserFixture({ roles: [Role.Admin] }),
    ]) {
      store.set(Collections.Users + '/' + owner, bodyOf(user));
      expect((await read(period)).ok).toBe(false);
      expect(
        ports.transactions
          .at(-1)
          ?.reads.some(([group]) => group === Collections.BookingLinkDays),
      ).toBe(false);
    }
  });

  it('counts a service-only or barber-only link independently', async () => {
    const { track, read } = setup();
    expect(await track({ ...open, barberId: null })).toEqual(yes);
    expect(
      await track({ ...open, serviceId: null, attemptId: secondAttempt }),
    ).toEqual(yes);
    expect(
      await track({ ...confirm, serviceId: null, attemptId: secondAttempt }),
    ).toEqual(yes);
    expect(unwrapOk(await read(period)).channels).toEqual([
      { channel: BookingLinkChannel.Service, opens: 1, confirmed: 0, stale: 0 },
      { channel: BookingLinkChannel.Barber, opens: 1, confirmed: 1, stale: 0 },
      { channel: BookingLinkChannel.Both, opens: 0, confirmed: 0, stale: 0 },
    ]);
  });
});
