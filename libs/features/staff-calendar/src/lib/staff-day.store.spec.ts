import { Component, type Type, inject, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  type DetachedRouteHandle,
  RouteReuseStrategy,
  RouterOutlet,
} from '@angular/router';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULING_READ_PORTS } from '@creativo/infrastructure/ports';

import {
  AppointmentId,
  BarberId,
  CouponGrantId,
  CouponId,
  CustomerId,
  LocalDate,
  LocationId,
  PriceCents,
  Result,
  SeatId,
  type UtcEpochMs,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import {
  BarberLifecycle,
  BarberStatus,
} from '@creativo/domains/team/components';
import type { BookingCall } from '@creativo/domains/booking/components';
import { ClientIssueKind } from '@creativo/domains/customers/components';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  CouponValue,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
} from '@creativo/domains/loyalty/components';
import { ShiftSegment } from '@creativo/domains/scheduling/components';
import type { AppointmentNote } from '@creativo/domains/customers/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type { Coupon, CouponGrant } from '@creativo/domains/loyalty/entities';
import type { AppointmentNotePorts } from '@creativo/domains/customers/ports';
import type {
  AppointmentReadPorts,
  BarberDayRead,
  ObserveBarberDay,
} from '@creativo/domains/scheduling/ports';
import {
  Callables,
  type ClientIssuePorts,
  type IdPorts,
} from '@creativo/domains/contracts/ports';
import { CouponGrantSystem } from '@creativo/domains/loyalty/redemption';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  localDate,
  recordingClientIssuePorts,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import type {
  GatewayCall,
  GatewayScript,
} from '@creativo/domains/scheduling/testing';
import {
  appointmentFixture,
  at,
  barberBusyDayFixture,
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  until,
} from '@creativo/domains/booking/testing';
import { memoryCouponVoucherPorts } from '@creativo/domains/loyalty/testing';
import { ScheduleStatusFilter } from './schedule-status-filter';
import { bindRouteInputs } from './staff-dashboard/route-inputs';
import { StaffDayStore, StaffView, parseView } from './staff-day.store';
import {
  CENTER,
  CENTER_SHOP,
  IVAN,
  buildStaffDayStore as build,
  settleStaffDayStore as settle,
} from './staff-day-store.spec-support';

/*
 * THE STAFF DAY STORE, at its own edges (pass D) — the route's `?day=`,
 * `?barber=` and `?view=` read once into their brands, the zone of a shop
 * in scope and "now" per shop, the block writes' failure as a struct, and
 * the lanes carrying the roster's own wall-clock minutes. The page drives
 * all of it through the dashboard; these are the store's answers alone.
 * Clocks are pinned (`memoryClockPorts`), never the wall clock.
 */

const LONDON = LocationId.of('loc-london');
const LONDON_ZONE = unwrapOk(ZonedTimeSystem.checkZone('Europe/London'));

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('StaffDayStore — roster and appointment readiness', () => {
  it('keeps the original live listeners when the full team returns the same ordered chairs', async () => {
    const team = new Subject<Result<readonly Barber[], RepositoryError>>();
    const live = new Subject<Result<BarberDayRead, RepositoryError>>();
    const reads: BusyKey[] = [];
    const barber = barberFixture({ id: IVAN, locationIds: [CENTER] });
    const { store } = await build({
      barbers: [barber],
      observeTeamBarbers: () => team,
      barberDay: (key) => {
        reads.push(key);
        return live;
      },
    });
    const ports = TestBed.inject(SCHEDULING_READ_PORTS);
    const roster = vi.spyOn(ports, 'observeSchedule');
    const busy = vi.spyOn(ports, 'observeBusyDay');
    const departures = vi.spyOn(ports, 'observeExceptions');
    live.next(Result.ok({ appointments: [], unreadableCount: 0 }));
    await settle();
    expect(store.loading()).toBe(true);
    for (const sortOrder of [1, 2, 3]) {
      team.next(Result.ok([{ ...barber, sortOrder }]));
      await settle();
      expect(store.settled()).toBe(true);
    }
    expect(reads).toEqual([BusyKey.of(IVAN, localDate('2026-08-05'))]);
    expect(roster).not.toHaveBeenCalled();
    expect(busy).not.toHaveBeenCalled();
    expect(departures).not.toHaveBeenCalled();
    const visit = appointmentFixture({ localDate: localDate('2026-08-05') });
    live.next(Result.ok({ appointments: [visit], unreadableCount: 0 }));
    await settle();
    expect(store.lanes()[0]?.appointments).toEqual([visit]);
    live.next(Result.ok({ appointments: [], unreadableCount: 0 }));
    await settle();
    expect(store.lanes()[0]?.appointments).toEqual([]);
  });

  it('retains only matching visits and withholds gaps during a roster change', async () => {
    const team = new Subject<Result<readonly Barber[], RepositoryError>>();
    const first = new Subject<Result<BarberDayRead, RepositoryError>>();
    const next = new Subject<Result<BarberDayRead, RepositoryError>>();
    const today = localDate('2026-08-05');
    const other = BarberId.of('stefan');
    const ivan = barberFixture({ id: IVAN, locationIds: [CENTER] });
    const stefan = barberFixture({ id: other, locationIds: [CENTER] });
    const { store } = await build({
      observeTeamBarbers: () => team,
      barberDay: (key) => (key === BusyKey.of(IVAN, today) ? first : next),
    });
    const visit = appointmentFixture({ localDate: today });
    const answer = Result.ok({ appointments: [visit], unreadableCount: 0 });
    first.next(answer);
    team.next(Result.ok([ivan]));
    await settle();
    expect(store.lanes()[0]?.appointments).toEqual([visit]);
    for (const roster of [[stefan, ivan], [ivan, stefan], [ivan]]) {
      team.next(Result.ok(roster));
      await settle();
      expect(store.loading()).toBe(true);
      const current = store.lanes().find((lane) => lane.barberId === IVAN);
      expect(current).toMatchObject({
        appointments: [visit],
        rosterRead: false,
        gaps: [],
      });
      const otherLane = store.lanes().find((lane) => lane.barberId === other);
      expect(otherLane?.appointments ?? []).toEqual([]);
      if (roster.length === 1) expect(store.lanes()).toHaveLength(1);
      first.next(answer);
      next.next(Result.ok({ appointments: [], unreadableCount: 0 }));
      await settle();
      expect(store.settled()).toBe(true);
      expect(store.lanes().map((lane) => lane.barberId)).toEqual(
        roster.map((barber) => barber.id),
      );
    }
  });

  it('drops old rows immediately when the chair changes and ignores its late emissions', async () => {
    const team = new Subject<Result<readonly Barber[], RepositoryError>>();
    const first = new Subject<Result<BarberDayRead, RepositoryError>>();
    const next = new Subject<Result<BarberDayRead, RepositoryError>>();
    const today = localDate('2026-08-05');
    const other = BarberId.of('stefan');
    const { store } = await build({
      observeTeamBarbers: () => team,
      barberDay: (key) => (key === BusyKey.of(IVAN, today) ? first : next),
    });
    const visit = appointmentFixture({ localDate: today });
    first.next(Result.ok({ appointments: [visit], unreadableCount: 0 }));
    team.next(Result.ok([barberFixture({ id: IVAN, locationIds: [CENTER] })]));
    await settle();
    expect(store.lanes()[0]?.appointments).toEqual([visit]);
    team.next(Result.ok([barberFixture({ id: other, locationIds: [CENTER] })]));
    expect(store.loading()).toBe(true);
    expect(store.lanes()).toEqual([]);
    await settle();
    expect(first.observed).toBe(false);
    first.next(Result.ok({ appointments: [visit], unreadableCount: 0 }));
    expect(store.lanes()).toEqual([]);
    next.next(Result.ok({ appointments: [], unreadableCount: 0 }));
    await settle();
    expect(store.settled()).toBe(true);
    expect(store.lanes()[0]).toMatchObject({
      barberId: other,
      appointments: [],
    });
  });

  it('does not announce an empty day before the team and its actual lanes answer', async () => {
    const team = new Subject<Result<readonly Barber[], RepositoryError>>();
    const lane = new Subject<Result<BarberDayRead, RepositoryError>>();
    const { store } = await build({
      barbers: [],
      observeTeamBarbers: () => team,
      barberDay: () => lane,
    });
    expect(store.loading()).toBe(true);
    expect(store.settled()).toBe(false);
    team.next(Result.ok([barberFixture({ id: IVAN, locationIds: [CENTER] })]));
    await settle();
    expect(store.loading()).toBe(true);
    lane.next(Result.ok({ appointments: [], unreadableCount: 0 }));
    await settle();
    expect(store.loading()).toBe(false);
    expect(store.settled()).toBe(true);
    store.applyRouteDay('2026-03-01');
    expect(store.lanes()).toEqual([]);
    await settle();
    expect(store.loading()).toBe(true);
    lane.next(Result.ok({ appointments: [], unreadableCount: 0 }));
    await settle();
    expect(store.settled()).toBe(true);
  });

  it('distinguishes a rejected team read from a confirmed empty team and recovers', async () => {
    const team = new Subject<Result<readonly Barber[], RepositoryError>>();
    const { store } = await build({
      barbers: [],
      observeTeamBarbers: () => team,
    });
    team.next(Result.err(RepositoryError.readFailed('barbers', 'unavailable')));
    await settle();
    expect(store.loading()).toBe(false);
    expect(store.rosterFailed()).toBe(true);
    expect(store.settled()).toBe(false);
    team.next(Result.ok([]));
    await settle();
    expect(store.rosterFailed()).toBe(false);
    expect(store.settled()).toBe(true);
  });
});

describe('StaffDayStore — ?day= read once at its edge', () => {
  it('applies a calendar day as chosen, and states it', async () => {
    const { store, router } = await build();
    expect(store.todayKey()).toBe('2026-08-05');
    store.applyRouteDay('2026-10-25');
    expect(store.dayKey()).toBe('2026-10-25');
    expect(store.showingStaleToday()).toBe(false);
    expect(store.isToday()).toBe(false);
    expect(store.published().day).toBe('2026-10-25');
    await settle();
    expect(router.url).toContain('day=2026-10-25');
  });

  // DEP-13: the old shape check let a well-formed impossible day through —
  // chosen, published, an empty canvas. `LocalDate.parse` refuses it: the
  // page lands on today, unchosen, and the address bar stops naming it.
  it.each(['2026-02-30', '2026-13-01'])(
    'falls back to today, unchosen, on %s — and corrects the address bar',
    async (raw) => {
      const { store, router } = await build({ url: `/?day=${raw}` });
      store.applyRouteDay(raw);
      expect(store.dayKey()).toBe('2026-08-05');
      expect(store.isToday()).toBe(true);
      expect(store.showingStaleToday()).toBe(false);
      expect(store.published().day).toBeNull();
      await settle();
      expect(router.url).not.toContain('day=');
    },
  );

  it('reads an absent or empty ?day= as today, writing nothing', async () => {
    const { store, router } = await build({ url: '/?day=' });
    store.applyRouteDay('');
    store.applyRouteDay(null);
    expect(store.dayKey()).toBe('2026-08-05');
    expect(store.published().day).toBeNull();
    await settle();
    // Silence stays silence: the empty parameter is not rewritten.
    expect(router.url).toBe('/?day=');
  });

  it('keeps a sheet’s probe only for a calendar day', async () => {
    const { store } = await build();
    // A probe joins the subscription, never the anchor.
    store.probeDay('2026-02-30');
    store.probeDay('2026-08-07');
    expect(store.dayKey()).toBe('2026-08-05');
    expect(store.cellFor(localDate('2026-08-05'))).not.toBeNull();
    await settle();
    expect(store.cellFor(localDate('2026-08-07'))).not.toBeNull();
    store.probeDay('2026-08-08');
    expect(store.cellFor(localDate('2026-08-05'))).not.toBeNull();
    expect(store.cellFor(localDate('2026-08-07'))).toBeNull();
    expect(store.cellFor(localDate('2026-08-08'))).toBeNull();
    await settle();
    expect(store.cellFor(localDate('2026-08-08'))).not.toBeNull();
  });
});

describe('StaffDayStore — ?barber= read once at its edge', () => {
  it('applies a chair id as the scope, and states it', async () => {
    const { store, router } = await build();
    store.applyRouteBarber('ivan');
    expect(store.scope()).toBe('ivan');
    await settle();
    expect(router.url).toContain('barber=ivan');
  });

  // DEP-14: a value no chair id can be — one with a `/`, or blank — used to
  // stand as a scope of nobody until the catalogue's roster cleared it. It
  // is everyone at once now; the final address bar is the same (no chair).
  it.each(['a/b', ' '])(
    'reads %j as everyone at once, and the bar ends naming no chair',
    async (raw) => {
      const { store, router } = await build({
        url: `/?barber=${encodeURIComponent(raw)}`,
      });
      store.applyRouteBarber(raw);
      expect(store.scope()).toBeNull();
      await settle();
      expect(store.scope()).toBeNull();
      expect(router.url).not.toContain('barber=');
    },
  );
});

describe('StaffDayStore — ?free=1 read once (staff-analytics CUJ 2)', () => {
  it('draws free time for this visit, stores nothing, and takes the parameter out of the URL', async () => {
    const { store, router } = await build({
      url: '/?day=2026-08-07&view=agenda&barber=ivan&free=1',
    });
    const filter = TestBed.inject(ScheduleStatusFilter);
    store.applyRouteDay('2026-08-07');
    store.applyRouteBarber('ivan');
    store.applyRouteFree('1');
    expect(filter.freeTimeShown()).toBe(true);
    expect(filter.storedFreeTimeShown()).toBe(false);
    await settle();
    expect(router.url).not.toContain('free=');
    expect(router.url).toContain('day=2026-08-07');
    expect(router.url).toContain('barber=ivan');
    expect(localStorage.getItem('staff-schedule-show-free-time')).toBeNull();
  });

  it('takes any other value out of the URL too, drawing nothing more', async () => {
    const { store, router } = await build({ url: '/?free=yes' });
    store.applyRouteFree('yes');
    expect(TestBed.inject(ScheduleStatusFilter).freeTimeShown()).toBe(false);
    await settle();
    expect(router.url).not.toContain('free=');
  });

  it('asks nothing when the URL is silent', async () => {
    const { store, router } = await build({ url: '/?day=' });
    store.applyRouteFree(null);
    store.applyRouteFree(undefined);
    await settle();
    expect(router.url).toBe('/?day=');
  });

  it('ends the one-off when the schedule is left', async () => {
    const { store } = await build();
    const filter = TestBed.inject(ScheduleStatusFilter);
    store.applyRouteFree('1');
    expect(filter.freeTimeShown()).toBe(true);
    TestBed.resetTestingModule();
    expect(filter.freeTimeShown()).toBe(false);
  });
});

describe('StaffDayStore — ?searchBarber=&searchFrom= read once (team onboarding D10)', () => {
  it('opens the search on that barber from that day to the window’s edge, hands the ask to the sheet once, and takes both parameters out of the URL', async () => {
    const { store, router } = await build({
      url: '/?day=2026-08-07&searchBarber=ivan&searchFrom=2026-08-10',
    });
    store.applyRouteDay('2026-08-07');
    store.applyRouteSearch('ivan', '2026-08-10');
    expect(store.searching()).toBe(true);

    const seed = store.takeSearchSeed();
    expect(seed?.barberId).toBe('ivan');
    expect(seed?.fromLocalDate).toBe('2026-08-10');
    // To the window's far edge — the booking horizon, past the day asked.
    expect((seed?.toLocalDate ?? '') > '2026-08-10').toBe(true);
    // Handed once: a sheet opened later starts empty.
    expect(store.takeSearchSeed()).toBeNull();

    await settle();
    expect(router.url).not.toContain('searchBarber=');
    expect(router.url).not.toContain('searchFrom=');
    expect(router.url).toContain('day=2026-08-07');
  });

  it('spans a single day for a day past the window’s edge, never an end before its start', async () => {
    const { store } = await build();
    store.applyRouteSearch('ivan', '2099-01-01');
    expect(store.takeSearchSeed()).toEqual({
      barberId: 'ivan',
      fromLocalDate: '2099-01-01',
      toLocalDate: '2099-01-01',
    });
  });

  it.each([
    ['a/b', '2026-08-10'],
    ['ivan', '2026-02-30'],
    [null, '2026-08-10'],
  ])(
    'opens nothing for a link whose barber or day does not parse (%j, %j), and still clears the URL',
    async (barber, from) => {
      const { store, router } = await build({
        url: '/?searchBarber=x&searchFrom=y',
      });
      store.applyRouteSearch(barber, from);
      expect(store.searching()).toBe(false);
      expect(store.takeSearchSeed()).toBeNull();
      await settle();
      expect(router.url).not.toContain('search');
    },
  );

  it('asks nothing when the URL is silent', async () => {
    const { store, router } = await build({ url: '/?day=' });
    store.applyRouteSearch(null, null);
    store.applyRouteSearch(undefined, undefined);
    expect(store.searching()).toBe(false);
    await settle();
    expect(router.url).toBe('/?day=');
  });
});

describe('StaffDayStore — ?visit= read once (notifications §6, the spotlight)', () => {
  it('spotlights the visit a notice named and takes the parameter out of the URL, keeping the day and the chair', async () => {
    const { store, router } = await build({
      url: '/?day=2026-08-07&barber=ivan&visit=appt-1',
    });
    store.applyRouteDay('2026-08-07');
    store.applyRouteBarber('ivan');
    store.applyRouteVisit('appt-1');
    expect(store.spotlight.visit()).toBe('appt-1');
    await settle();
    expect(router.url).not.toContain('visit=');
    expect(router.url).toContain('day=2026-08-07');
    expect(router.url).toContain('barber=ivan');
    // Read once: the URL's removal asks nothing, and the light stays.
    expect(store.spotlight.visit()).toBe('appt-1');
  });

  it('lights nothing for a text that is no id, and still clears the URL', async () => {
    const { store, router } = await build({ url: '/?visit=a%2Fb' });
    store.applyRouteVisit('a/b');
    expect(store.spotlight.visit()).toBeNull();
    await settle();
    expect(router.url).not.toContain('visit=');
  });

  it.each([
    [
      'another day',
      (store: StaffDayStore) => store.goToDay(localDate('2026-08-08')),
    ],
    ['another view', (store: StaffDayStore) => store.setView(StaffView.Week)],
    ['another chair', (store: StaffDayStore) => store.setScope(null)],
  ])('ends when the reader turns to %s', async (_, turn) => {
    const { store } = await build({ url: '/?day=2026-08-07&barber=ivan' });
    store.applyRouteDay('2026-08-07');
    store.applyRouteBarber('ivan');
    store.applyRouteVisit('appt-1');
    TestBed.tick();
    expect(store.spotlight.visit()).toBe('appt-1');
    turn(store);
    TestBed.tick();
    expect(store.spotlight.visit()).toBeNull();
  });

  it('ends when asked — a tap, Escape — and asks nothing when the URL is silent', async () => {
    const { store, router } = await build({ url: '/?day=' });
    store.applyRouteVisit(null);
    store.applyRouteVisit(undefined);
    expect(store.spotlight.visit()).toBeNull();
    store.applyRouteVisit('appt-1');
    store.spotlight.end();
    expect(store.spotlight.visit()).toBeNull();
    await settle();
    expect(router.url).toBe('/');
  });
});

describe('StaffDayStore — ?view= (the contract-spelled dictionary)', () => {
  it('spells the views as the URL, the device and the page hooks do', () => {
    expect(StaffView).toEqual({
      Agenda: 'agenda',
      Day: 'day',
      ThreeDay: 'three-day',
      Week: 'week',
    });
    expect(parseView('three-day')).toBe(StaffView.ThreeDay);
    expect(parseView('month')).toBeNull();
    expect(parseView(null)).toBeNull();
    expect(parseView(undefined)).toBeNull();
  });

  // G-1 (pinned, no departure): SILENCE keeps the view the device restored
  // and states it in the address bar; an unknown name is not silence.
  it('keeps a restored week on a silent URL, and states it', async () => {
    const { store, router } = await build({ storedView: 'week' });
    expect(store.view()).toBe(StaffView.Week);
    store.applyRouteView(null);
    expect(store.view()).toBe(StaffView.Week);
    await settle();
    expect(router.url).toContain('view=week');
    expect(localStorage.getItem('staff.schedule.view')).toBe('week');
  });

  it('falls back to the agenda on a name nobody has, correcting the bar', async () => {
    const { store, router } = await build({ storedView: 'week' });
    store.applyRouteView(null);
    await settle();
    expect(router.url).toContain('view=week');
    // A pasted link names a view nobody has: the list, and the bar says so.
    await router.navigateByUrl('/?view=month');
    store.applyRouteView('month');
    expect(store.view()).toBe(StaffView.Agenda);
    await settle();
    expect(router.url).not.toContain('view=');
    expect(localStorage.getItem('staff.schedule.view')).toBe('agenda');
  });

  it('restores the agenda when the device remembers nothing it knows', async () => {
    const { store } = await build({ storedView: 'month' });
    expect(store.view()).toBe(StaffView.Agenda);
  });
});

describe('StaffDayStore — the zone of a shop, and now per shop', () => {
  const LONDON_SHOP = locationFixture({ id: LONDON, timeZone: LONDON_ZONE });

  it('reads a listed shop’s own zone, else the day’s', async () => {
    const { store } = await build({ shops: [CENTER_SHOP, LONDON_SHOP] });
    expect(store.zone()).toBe(FIXTURE_TIME_ZONE);
    expect(store.zoneAt()(LONDON)).toBe(LONDON_ZONE);
    expect(store.zoneAt()(CENTER)).toBe(FIXTURE_TIME_ZONE);
    expect(store.zoneAt()(LocationId.of('loc-unlisted'))).toBe(
      FIXTURE_TIME_ZONE,
    );
    expect(store.zoneAt()(null)).toBe(FIXTURE_TIME_ZONE);
  });

  it('judges each shop on its own clock, one ShopNow per zone per tick', async () => {
    const nowIso = '2026-08-05T00:30:00.000+03:00';
    const { store } = await build({
      nowIso,
      shops: [CENTER_SHOP, LONDON_SHOP],
    });
    const now = utcMs(nowIso);
    // 00:30 in Sofia is still the evening before in London.
    expect(store.shopNowAt()(LONDON)).toEqual(
      ZonedTimeSystem.shopNow(now, LONDON_ZONE),
    );
    expect(store.shopNowAt()(LONDON)?.localDate).toBe('2026-08-04');
    expect(store.shopNowAt()(CENTER)).toEqual(store.shopNow());
    // Two shops in one zone share the one reading.
    expect(store.shopNowAt()(CENTER)).toBe(
      store.shopNowAt()(LocationId.of('loc-unlisted')),
    );
  });

  it('knows no now before any zone is known', async () => {
    const { store } = await build({ shops: [], defaultShops: [] });
    expect(store.zone()).toBeNull();
    expect(store.todayKey()).toBeNull();
    expect(store.dayKey()).toBeNull();
    expect(store.visibleDays()).toEqual([]);
    expect(store.shopNowAt()(CENTER)).toBeNull();
  });
});

describe('StaffDayStore — the block write’s failure is a struct', () => {
  it('keeps the callable’s refusal as it answered — the server judges who may and reads the shop’s zone', async () => {
    const calls: GatewayCall[] = [];
    const refusal = PipelineError.of(
      PipelineErrorCode.InvalidRequest,
      AccessErrorCode.OwnOnly,
      null,
      null,
    );
    const { store } = await build({
      calls,
      script: {
        [Callables.SetDayExceptions]: () => Result.err(refusal),
      },
    });
    const done = await store.blockTime(
      IVAN,
      CENTER,
      [],
      localDate('2026-08-05'),
    );
    expect(done).toBe(false);
    expect(store.absenceError()).toEqual(refusal);
    expect(store.absencePending()).toBe(false);
    // ONE call, the act named: the pen and its days, no zone — the server reads it.
    expect(calls).toEqual([
      {
        callable: Callables.SetDayExceptions,
        input: {
          dayExceptionsEdit: 'BLOCK',
          barberId: IVAN,
          locationId: CENTER,
          ranges: [],
          localDates: ['2026-08-05'],
          operationId: 'operation-000000000001',
        },
      },
    ]);
  });

  it('clears the failure on a write that lands', async () => {
    const { store } = await build();
    const done = await store.blockTime(
      IVAN,
      CENTER,
      [],
      localDate('2026-08-05'),
    );
    expect(done).toBe(true);
    expect(store.absenceError()).toBeNull();
  });
});

describe('StaffDayStore — the lanes carry the roster’s own minutes', () => {
  // DEP-10: a window opening inside Sofia's spring-forward gap (03:00 →
  // 04:00 on 2026-03-29) used to be drawn from the gap's END — the store
  // walked the minute to an instant and the sheet read it back as 04:00. The
  // lane now carries the roster's stored minute: 03:30.
  it('keeps a window that opens inside the spring-forward gap at its own minute', async () => {
    const sunday = localDate('2026-03-29');
    expect(LocalDate.weekday(sunday)).toBe(Weekday.Sun);
    const { store } = await build({
      nowIso: '2026-03-29T09:00:00.000+03:00',
      schedules: [
        barberScheduleFixture({
          id: IVAN,
          versions: [
            {
              seq: 1,
              effectiveFromLocalDate: localDate('2026-01-01'),
              effectiveToLocalDate: null,
              breaks: [],
              segments: [
                ShiftSegment.of(Weekday.Sun, CENTER, at(3, 30), until(12)),
              ],
            },
          ],
        }),
      ],
    });
    expect(store.dayKey()).toBe('2026-03-29');
    const lane = store.lanes().find((entry) => entry.barberId === IVAN);
    expect(
      lane?.rostered.map((range) => [range.startMinutes, range.endMinutes]),
    ).toEqual([[210, 720]]);
    expect(lane?.blocks).toEqual([]);
    // The hole is the system's, WHOLE whatever the shop's clock (09:00 —
    // owner, 2026-11-05); what opens from it starts at now's tick.
    expect(lane?.gaps.map((gap) => [gap.startMinutes, gap.endMinutes])).toEqual(
      [[210, 720]],
    );
    expect(lane?.gaps[0]?.openFromMinutes).toBe(540);
  });
});

describe('StaffDayStore — a chair whose day was not read in full (OR-2)', () => {
  /** Ivan rostered 09:00–18:00 on the fixture's Wednesday. */
  const ROSTERED = [
    barberScheduleFixture({
      id: IVAN,
      versions: [
        {
          seq: 1,
          effectiveFromLocalDate: localDate('2026-01-01'),
          effectiveToLocalDate: null,
          breaks: [],
          segments: [ShiftSegment.of(Weekday.Wed, CENTER, at(9), until(18))],
        },
      ],
    }),
  ];
  const failing: ObserveBarberDay = () =>
    of(Result.err(RepositoryError.malformed('appointments/bad', 'seats[0]')));

  it('carries the count of visits the read could not show — 1 of 3 dropped', async () => {
    const kept = [
      appointmentFixture({ id: AppointmentId.of('apt-1') }),
      appointmentFixture({ id: AppointmentId.of('apt-2') }),
    ];
    const { store } = await build({
      barberDay: () =>
        of(Result.ok({ appointments: kept, unreadableCount: 1 })),
    });
    const lane = store.lanes().find((entry) => entry.barberId === IVAN);
    expect(lane?.unreadable).toBe(1);
    expect(lane?.failed).toBe(false);
    expect(lane?.appointments).toBe(kept);
  });

  it('reads a clean day as nothing unread', async () => {
    const { store } = await build({ schedules: ROSTERED });
    const lane = store.lanes().find((entry) => entry.barberId === IVAN);
    expect(lane?.unreadable).toBe(0);
    expect(lane?.failed).toBe(false);
    // The contrast for the failed case below: a clean rostered day has holes.
    expect(lane?.gaps.length).toBeGreaterThan(0);
  });

  it('draws no gap on a failed chair — a hole from a list never read would sell held time', async () => {
    const { store } = await build({ schedules: ROSTERED, barberDay: failing });
    const lane = store.lanes().find((entry) => entry.barberId === IVAN);
    expect(lane?.failed).toBe(true);
    expect(lane?.unreadable).toBe(0);
    expect(lane?.appointments).toEqual([]);
    expect(lane?.rostered.length).toBeGreaterThan(0);
    expect(lane?.gaps).toEqual([]);
  });

  it('never lists a failed chair as off — an unrostered chair that read cleanly still is', async () => {
    const clean = await build();
    expect(clean.store.offToday()).toEqual([IVAN]);
    TestBed.resetTestingModule();
    const { store } = await build({ barberDay: failing });
    expect(store.lanes()[0]?.failed).toBe(true);
    expect(store.offToday()).toEqual([]);
  });
});

describe('StaffDayStore — a barber who has left keeps a column on the days they are still booked (team onboarding D10)', () => {
  const STEFAN = BarberId.of('stefan');
  /** The harness's today, a Wednesday. */
  const TODAY = localDate('2026-08-05');
  const FRIDAY = localDate('2026-08-07');
  /** Stefan, who left: the last day he worked was the Saturday before. */
  const left = (last: string) =>
    barberFixture(
      {
        id: STEFAN,
        locationIds: [CENTER],
        barberLastWorkingLocalDate: localDate(last),
      },
      BarberLifecycle.depart(
        utcMs('2026-08-02T09:00:00.000+03:00'),
        null,
        BarberStatus.Public,
      ),
    );
  const ivan = barberFixture({ id: IVAN, locationIds: [CENTER] });
  const stefan = left('2026-08-01');
  /** A visit still booked with Stefan on `day`. */
  const visitOn = (day: LocalDate) =>
    appointmentFixture({
      id: AppointmentId.of(`apt-left-${day}`),
      localDate: day,
      barberIds: [STEFAN],
      busyKeys: [BusyKey.of(STEFAN, day)],
    });
  /** Stefan's chair holds a visit on `day`; every other chair's day is empty. */
  const bookedOn =
    (day: LocalDate): ObserveBarberDay =>
    (key) =>
      of(
        Result.ok({
          appointments: key === BusyKey.of(STEFAN, day) ? [visitOn(day)] : [],
          unreadableCount: 0,
        }),
      );
  const busyOn = (day: LocalDate) =>
    barberBusyDayFixture({ barberId: STEFAN, localDate: day });
  const chairs = (store: StaffDayStore) =>
    store.lanes().map((lane) => lane.barberId);

  it('draws the leaver’s column on a day they are booked on, after the working chairs — their days read once, from the day after the last', async () => {
    const aheadAsked: { barberId: BarberId; fromLocalDate: string }[] = [];
    const { store } = await build({
      barbers: [ivan, stefan],
      busyDays: [busyOn(TODAY)],
      barberDay: bookedOn(TODAY),
      aheadAsked,
    });

    expect(chairs(store)).toEqual([IVAN, STEFAN]);
    // A column is drawn for whoever holds a visit: Stefan's, though he has
    // no hours any more.
    expect(store.workingLanes().map((lane) => lane.barberId)).toEqual([STEFAN]);
    expect(
      store.workingLanes()[0]?.appointments.map((visit) => visit.id),
    ).toEqual([`apt-left-${TODAY}`]);
    expect(aheadAsked).toEqual([
      { barberId: STEFAN, fromLocalDate: '2026-08-02' },
    ]);
  });

  it('draws no column for them on a day they hold nothing — and never calls them off — until the day shown is one they are booked on', async () => {
    const aheadAsked: { barberId: BarberId; fromLocalDate: string }[] = [];
    const { store } = await build({
      barbers: [ivan, stefan],
      busyDays: [busyOn(FRIDAY)],
      barberDay: bookedOn(FRIDAY),
      aheadAsked,
    });
    expect(chairs(store)).toEqual([IVAN]);
    // Ivan is rostered nowhere today: he rests. Stefan is simply not here.
    expect(store.offToday()).toEqual([IVAN]);

    store.goToDay(FRIDAY);
    await settle();

    expect(chairs(store)).toEqual([IVAN, STEFAN]);
    expect(store.offToday()).toEqual([IVAN]);
    // Moving through the days reads nothing more about who has left.
    expect(aheadAsked).toHaveLength(1);
  });

  it('once their last visit of the day is gone, the column is not drawn and they are not called off', async () => {
    const { store } = await build({
      barbers: [ivan, stefan],
      // The projection still names the day: the visit was moved since.
      busyDays: [busyOn(TODAY)],
    });
    expect(chairs(store)).toEqual([IVAN, STEFAN]);
    expect(store.workingLanes()).toEqual([]);
    expect(store.offToday()).toEqual([IVAN]);
  });

  it('reads nothing about someone who left longer ago than anybody is booked ahead', async () => {
    const aheadAsked: { barberId: BarberId; fromLocalDate: string }[] = [];
    const { store } = await build({
      barbers: [ivan, left('2025-06-30')],
      busyDays: [busyOn(TODAY)],
      aheadAsked,
    });
    expect(chairs(store)).toEqual([IVAN]);
    expect(aheadAsked).toEqual([]);
  });

  it('draws no leaver’s column when their days cannot be read', async () => {
    const { store } = await build({
      barbers: [ivan, stefan],
      busyDays: [busyOn(TODAY)],
      barberDay: bookedOn(TODAY),
      aheadFails: true,
    });
    expect(chairs(store)).toEqual([IVAN]);
  });

  it('a link that names the leaver stays on their chair — and one that names nobody still falls back to everyone', async () => {
    const { store, router } = await build({
      barbers: [ivan, stefan],
      busyDays: [busyOn(TODAY)],
      barberDay: bookedOn(TODAY),
      url: '/?barber=stefan',
    });
    store.applyRouteBarber('stefan');
    await settle();

    expect(store.scope()).toBe(STEFAN);
    expect(chairs(store)).toEqual([STEFAN]);
    expect(router.url).toContain('barber=stefan');

    store.applyRouteBarber('nobody');
    await settle();
    expect(store.scope()).toBeNull();
    expect(chairs(store)).toEqual([IVAN, STEFAN]);
  });
});

describe('StaffDayStore — the open visit’s saved bill grants (OR-13)', () => {
  const GEORGI = CustomerId.of('cus_georgi');
  const COUPON: Coupon = {
    id: CouponId.of('coupon-free-cut'),
    name: 'Безплатно подстригване',
    code: null,
    combinability: Combinability.Exclusive,
    usageLimit: null,
    couponStatus: CouponStatus.Enabled,
    couponOccasion: null,
    ...unwrapOk(CouponValue.percentOff(100)),
    ...CouponExpiryRule.never(),
  };
  const grant = (id: string): CouponGrant => ({
    id: CouponGrantId.of(id),
    customerId: GEORGI,
    holderUserId: null,
    couponId: COUPON.id,
    grantedAtUtcMs: utcMs('2026-08-01T09:00:00.000+03:00'),
    ...CouponValue.sliceOf(COUPON),
    ...GrantLifecycle.active(
      GrantCapacityTerms.singleUse(),
      GrantExpiryTerms.none(),
    ),
  });
  /** The grant a save burned — `USED`, so the usable list no longer holds it. */
  const SPENT = unwrapOk(
    CouponGrantSystem.burn(
      grant('grant-spent'),
      utcMs('2026-08-04T10:00:00.000+03:00'),
      'appointment:apt-1',
    ),
  );
  const HELD = grant('grant-held');

  it('offers the usable grants and the ones the saved bill already spent', async () => {
    expect(SPENT.grantStatus).toBe(GrantStatus.Used);
    const { store } = await build({
      couponsVouchers: memoryCouponVoucherPorts({
        grants: [SPENT, HELD],
        coupons: [COUPON],
      }),
    });
    store.probeGrants(GEORGI);
    await settle();
    expect(store.grants().map((option) => option.grantId)).toEqual([
      'grant-held',
    ]);
    // The open visit's bill names the burned grant: it shows on its card.
    store.probeGrants(GEORGI, [SPENT.id]);
    await settle();
    expect(store.grants().map((option) => option.grantId)).toEqual([
      'grant-held',
      'grant-spent',
    ]);
    store.probeGrants(null);
    await settle();
    expect(store.grants()).toEqual([]);
  });
});

describe('StaffDayStore — the team note’s append, one transaction', () => {
  const VISIT = AppointmentId.of('appointment-1');

  /**
   * A note bundle whose append transaction lands — deciding over no stored
   * note — or, with a `failure`, refuses without deciding anything.
   */
  function notesFailing(failure: RepositoryError | null) {
    const decided: (AppointmentNote | null)[] = [];
    const notes: AppointmentNotePorts = {
      observeAppointmentNote: () => of(Result.ok(null)),
      saveAppointmentNote: async () => Result.ok(undefined),
      updateAppointmentNote: async (_appointmentId, decide) => {
        if (failure !== null) return Result.err(failure);
        const next = decide(null);
        decided.push(next);
        return Result.ok(next);
      },
    };
    return { notes, decided };
  }

  it('answers true once the line is appended through the transaction', async () => {
    const world = notesFailing(null);
    const { store } = await build({ notes: world.notes });
    expect(await store.appendTeamNote(VISIT, '  наводнение ')).toBe(true);
    expect(world.decided.map((note) => note?.text)).toEqual(['наводнение']);
  });

  it('answers false when the transaction cannot reach the server — the sheet says so', async () => {
    const world = notesFailing(
      RepositoryError.writeFailed(
        'appointmentNotes/appointment-1',
        'unavailable',
      ),
    );
    const { store } = await build({ notes: world.notes });
    expect(await store.appendTeamNote(VISIT, 'наводнение')).toBe(false);
    expect(world.decided).toEqual([]);
  });
});

/*
 * WS-4.1 — every act the day sends goes out NAMED: an arrival, its undo, a
 * transition and a tip each carry an `operationId` minted here, per call (a
 * second tap is a second act: no unsettled-name memory for these verbs,
 * unlike the staff edit's), and a minted name the wire cannot carry is
 * refused on the row before anything goes out.
 */
describe('StaffDayStore — each act goes out named (WS-4.1)', () => {
  const VISIT = AppointmentId.of('appointment-1');
  const SEAT = SeatId.of('seat-1');

  /** A counted id source: `operation-000000000001`, `-…2`, … in call order. */
  function countedIds(): IdPorts {
    let n = 0;
    return { nextId: () => `operation-${String((n += 1)).padStart(12, '0')}` };
  }

  /** The four acts, each sent once for `appointment-1`. */
  const acts: readonly (readonly [
    string,
    (store: StaffDayStore) => Promise<boolean>,
    Record<string, unknown>,
  ])[] = [
    [
      Callables.MarkArrived,
      (store) => store.markArrived(VISIT),
      { appointmentId: VISIT },
    ],
    [
      Callables.ClearArrival,
      (store) => store.clearArrival(VISIT),
      { appointmentId: VISIT },
    ],
    [
      Callables.TransitionAppointment,
      (store) =>
        store.transition({
          repeatSeriesId: null,
          expectedVersion: null,
          appointmentId: VISIT,
          toBookingStatus: BookingStatus.NoShow,
          cancellationReason: null,
          seatId: SEAT,
        }),
      {
        repeatSeriesId: null,
        expectedVersion: null,
        appointmentId: VISIT,
        toBookingStatus: BookingStatus.NoShow,
        cancellationReason: null,
        seatId: SEAT,
      },
    ],
    [
      Callables.RecordSeatTip,
      (store) =>
        store.recordTip({
          appointmentId: VISIT,
          seatId: SEAT,
          amountCents: unwrapOk(PriceCents.of(500)),
        }),
      { appointmentId: VISIT, seatId: SEAT, amountCents: 500 },
    ],
  ];

  it.each(acts)(
    '%s carries its intent and a freshly minted operationId — a second tap a new one',
    async (callable, send, intent) => {
      const calls: GatewayCall[] = [];
      const { store } = await build({ ids: countedIds(), calls });

      // The scripted gateway answers PIPELINE_UNKNOWN: refused, or lost.
      expect(await send(store)).toBe(false);
      expect(await send(store)).toBe(false);

      expect(calls).toEqual([
        {
          callable,
          input: { ...intent, operationId: 'operation-000000000001' },
        },
        {
          callable,
          input: { ...intent, operationId: 'operation-000000000002' },
        },
      ]);
    },
  );

  it.each(acts)(
    '%s refuses a minted name the call cannot carry — nothing goes out, the row says why',
    async (_callable, send) => {
      const calls: GatewayCall[] = [];
      const { store } = await build({ ids: { nextId: () => 'short' }, calls });

      expect(await send(store)).toBe(false);

      expect(calls).toEqual([]);
      expect(store.errorFor(VISIT)).toEqual(
        PipelineError.bare(PipelineErrorCode.InvalidRequest),
      );
      expect(store.isPending(VISIT)).toBe(false);
    },
  );
});

describe('StaffDayStore — the search window reaches the horizon and stays fresh', () => {
  const EPOCH = utcMs('2026-08-05T09:00:00.000+03:00');

  /** A store whose clock the spec moves and whose window reads are counted. */
  async function windowed(
    options: {
      readonly answer?: Awaited<
        ReturnType<AppointmentReadPorts['searchAppointmentWindow']>
      >;
      readonly script?: GatewayScript;
      readonly issues?: ClientIssuePorts;
    } = {},
  ) {
    const reads: {
      from: UtcEpochMs;
      to: UtcEpochMs;
      now: UtcEpochMs;
      cap: number;
    }[] = [];
    let now = EPOCH;
    let answer =
      options.answer ?? Result.ok({ appointments: [], capped: false });
    const harness = await build({
      script: options.script,
      issues: options.issues,
      clock: { nowUtcMs: () => now },
      searchWindow: async (from, to, at, cap) => {
        reads.push({ from, to, now: at, cap });
        return answer;
      },
    });
    return {
      ...harness,
      reads,
      advanceMinutes: (minutes: number) => {
        now = utcMs(
          new Date(EPOCH + (now - EPOCH) + minutes * 60_000).toISOString(),
        );
      },
      answerWith: (next: typeof answer) => {
        answer = next;
      },
    };
  }

  it('opens the live editor without waiting for a document snapshot or the search window', async () => {
    const { store } = await windowed();
    const previous = Object.getOwnPropertyDescriptor(
      document,
      'startViewTransition',
    );
    const snapshot = vi.fn(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: snapshot,
    });
    try {
      const read = store.openSearch();
      expect(store.searching()).toBe(true);
      expect(store.searchLoading()).toBe(true);
      expect(snapshot).not.toHaveBeenCalled();
      await read;
      expect(store.searchLoading()).toBe(false);
    } finally {
      if (previous)
        Object.defineProperty(document, 'startViewTransition', previous);
      else Reflect.deleteProperty(document, 'startViewTransition');
    }
  });

  it('reads the range once on the first opening: 60 days back to the end of the two-month horizon, in the shop’s zone', async () => {
    const { store, reads } = await windowed();

    await store.openSearch();

    expect(reads).toHaveLength(1);
    expect(reads[0]).toEqual({
      from: utcMs('2026-06-06T00:00:00+03:00'),
      to: utcMs('2026-10-31T23:59:59.999+02:00'),
      now: EPOCH,
      cap: 3000,
    });
  });

  it('reads nothing when it is reopened inside 15 minutes with no visit written here', async () => {
    const { store, reads, advanceMinutes } = await windowed();

    await store.openSearch();
    store.closeSearch();
    advanceMinutes(14);
    await store.openSearch();
    await store.ensureWindow();

    expect(reads).toHaveLength(1);
  });

  it('reads again after 15 minutes, keeping the old window on screen meanwhile', async () => {
    const first = [appointmentFixture()];
    const { store, reads, advanceMinutes, answerWith } = await windowed({
      answer: Result.ok({ appointments: first, capped: false }),
    });
    await store.openSearch();
    advanceMinutes(15);
    answerWith(Result.ok({ appointments: [], capped: false }));

    const reloading = store.openSearch();
    expect(store.pool()).toEqual(first);
    await reloading;

    expect(reads).toHaveLength(2);
    expect(store.pool()).toEqual([]);
  });

  it('reads again after invalidateSearchWindow, once', async () => {
    const { store, reads } = await windowed();
    await store.openSearch();

    store.invalidateSearchWindow();
    await store.openSearch();
    await store.openSearch();

    expect(reads).toHaveLength(2);
  });

  const intent = {
    appointmentId: AppointmentId.of('visit-1'),
  } as unknown as BookingCall.TransitionIntent;

  it('does not invalidate on a refused transition', async () => {
    const { store, reads } = await windowed();
    await store.openSearch();

    await store.transition(intent);
    await store.openSearch();

    expect(reads).toHaveLength(1);
  });

  it('invalidates on a landed transition', async () => {
    const { store, reads } = await windowed({
      script: {
        [Callables.TransitionAppointment]: () => Result.ok(undefined as never),
      },
    });
    await store.openSearch();

    await store.transition(intent);
    await store.openSearch();

    expect(reads).toHaveLength(2);
  });

  it('reads again at once when a visit is written while the search is open, so the results say it', async () => {
    const before = [appointmentFixture()];
    const after = [appointmentFixture({ id: AppointmentId.of('visit-2') })];
    const { store, reads, answerWith } = await windowed({
      answer: Result.ok({ appointments: before, capped: false }),
      script: {
        [Callables.TransitionAppointment]: () => Result.ok(undefined as never),
      },
    });
    await store.openSearch();
    answerWith(Result.ok({ appointments: after, capped: false }));

    await store.transition(intent);
    await vi.waitFor(() => expect(store.pool()).toEqual(after));

    expect(reads).toHaveLength(2);
  });

  it('only marks the window when a visit is written with the search closed', async () => {
    const { store, reads } = await windowed({
      script: {
        [Callables.TransitionAppointment]: () => Result.ok(undefined as never),
      },
    });
    await store.openSearch();
    store.closeSearch();

    await store.transition(intent);
    expect(reads).toHaveLength(1);
    await store.openSearch();
    expect(reads).toHaveLength(2);
  });

  it('keeps the window and says it may be out of date when a refresh fails', async () => {
    const first = [appointmentFixture()];
    const { store, advanceMinutes, answerWith } = await windowed({
      answer: Result.ok({ appointments: first, capped: false }),
    });
    await store.openSearch();
    advanceMinutes(20);
    answerWith(Result.err(RepositoryError.readFailed('appointments', null)));

    await store.openSearch();

    expect(store.pool()).toEqual(first);
    expect(store.searchStale()).toBe(true);
  });

  it('clears the out-of-date note when the next refresh lands', async () => {
    const { store, advanceMinutes, answerWith } = await windowed();
    await store.openSearch();
    advanceMinutes(20);
    answerWith(Result.err(RepositoryError.readFailed('appointments', null)));
    await store.openSearch();
    answerWith(Result.ok({ appointments: [], capped: false }));

    await store.openSearch();

    expect(store.searchStale()).toBe(false);
  });

  it('carries the cap flag of the window it read', async () => {
    const { store } = await windowed({
      answer: Result.ok({ appointments: [], capped: true }),
    });

    await store.openSearch();

    expect(store.searchCapped()).toBe(true);
  });

  it('reports a capped window once as a SEARCH_WINDOW_CAPPED issue that names no person and no document', async () => {
    const { ports, reported } = recordingClientIssuePorts();
    const { store } = await windowed({
      answer: Result.ok({ appointments: [], capped: true }),
      issues: ports,
    });

    await store.openSearch();

    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({
      clientIssueKind: ClientIssueKind.SearchWindowCapped,
      occurrences: 1,
      documentPath: null,
      fieldName: null,
      scrubbedMessage: null,
      topFrame: null,
    });
  });

  it('reports nothing when the window was read whole', async () => {
    const { ports, reported } = recordingClientIssuePorts();
    const { store } = await windowed({ issues: ports });

    await store.openSearch();

    expect(reported).toHaveLength(0);
  });

  it('keeps the window it read when the issue sink throws', async () => {
    const first = [appointmentFixture()];
    const { store } = await windowed({
      answer: Result.ok({ appointments: first, capped: true }),
      issues: {
        reportClientIssues: () => {
          throw new Error('sink down');
        },
      },
    });

    await store.openSearch();

    expect(store.pool()).toEqual(first);
    expect(store.searchStale()).toBe(false);
  });

  it('shares one read between two callers that open it together', async () => {
    const { store, reads } = await windowed();

    await Promise.all([store.openSearch(), store.ensureWindow()]);

    expect(reads).toHaveLength(1);
  });
});

/** The schedule reduced to its wiring: its own store, fed by the real route binder. */
@Component({ template: '', providers: [StaffDayStore] })
class SchedulePageStub {
  readonly store = inject(StaffDayStore);
  readonly day = input<string | null>(null);
  readonly view = input<string | null>(null);
  readonly barber = input<string | null>(null);
  readonly free = input<string | null>(null);
  readonly searchBarber = input<string | null>(null);
  readonly searchFrom = input<string | null>(null);
  readonly visit = input<string | null>(null);

  constructor() {
    bindRouteInputs(this, this.store);
  }
}

@Component({ template: '' })
class AnalyticsStub {}

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class AppStub {}

/** The app parks the schedule on leaving it (`ScheduleReuseStrategy`, apps/web): alive, its route gone. */
class ParkingStub extends BaseRouteReuseStrategy {
  private handle: DetachedRouteHandle | null = null;
  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return route.routeConfig?.path === 'staff/schedule';
  }
  override store(
    route: ActivatedRouteSnapshot,
    handle: DetachedRouteHandle | null,
  ): void {
    if (this.shouldDetach(route)) this.handle = handle;
  }
  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return this.shouldDetach(route) && this.handle !== null;
  }
  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return this.shouldDetach(route) ? this.handle : null;
  }
}

/** A promise the spec settles by hand. */
function held<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('StaffDayStore — a tap that leaves outranks the URL write', () => {
  /** The app on `/staff/schedule`, a view switch's write queued, and the «Анализи» chunk held until the spec answers it. */
  async function openSchedule() {
    const chunk = held<Type<unknown>>();
    TestBed.configureTestingModule({
      providers: [{ provide: RouteReuseStrategy, useClass: ParkingStub }],
    });
    const { router } = await build({
      routes: [
        { path: 'staff/schedule', component: SchedulePageStub },
        { path: 'staff/analytics', loadComponent: () => chunk.promise },
      ],
    });
    const app = TestBed.createComponent(AppStub);
    await router.navigateByUrl('/staff/schedule');
    await settle();
    expect(router.url).toBe('/staff/schedule');
    const { store } = app.debugElement.query(
      (node) => node.componentInstance instanceof SchedulePageStub,
    ).componentInstance as SchedulePageStub;
    store.setView(StaffView.Week);
    /** The «Анализи» tab, tapped: whether the person arrives. */
    const tapAnalytics = () =>
      router.navigateByUrl('/staff/analytics').catch(() => false);
    return { router, chunk, store, tapAnalytics };
  }

  it('a tab tapped while a write is queued is reached, and the parked schedule never takes the person back', async () => {
    const { router, chunk, store, tapAnalytics } = await openSchedule();
    const tap = tapAnalytics();
    await settle();
    chunk.resolve(AnalyticsStub);
    expect(await tap).toBe(true);
    await settle();
    expect(router.url).toBe('/staff/analytics');
    // A pick the parked store still records waits for the schedule too.
    store.setView(StaffView.ThreeDay);
    await settle();
    expect(router.url).toBe('/staff/analytics');
    // Back on the schedule, the bar states what it shows.
    await router.navigateByUrl('/staff/schedule');
    await settle();
    expect(store.view()).toBe(StaffView.ThreeDay);
    expect(router.url).toBe('/staff/schedule?view=three-day');
  });

  it('the write held back for a tap is made once the tap fails and the person stays', async () => {
    const { router, chunk, tapAnalytics } = await openSchedule();
    const tap = tapAnalytics();
    await settle();
    expect(router.url).toBe('/staff/schedule');
    chunk.reject(new Error('offline'));
    expect(await tap).toBe(false);
    await settle();
    expect(router.url).toBe('/staff/schedule?view=week');
  });
});
