import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BookingCart } from '@creativo/domains/booking/components';
import { DayWindows } from '@creativo/domains/scheduling/components';
import {
  ImpersonationScope,
  type Principal,
  Role,
} from '@creativo/domains/identity/components';
import type { ReadAsClaims } from '@creativo/domains/governance/components';
import { Email } from '@creativo/domains/foundation/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { ScheduleWaitlistPorts } from '@creativo/domains/scheduling/ports';
import {
  LocalDate,
  ImpersonationSessionId,
  Result,
  SeatKeyText,
  ServiceId,
  UserId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import {
  customerFixture,
  principalFixture,
} from '@creativo/domains/identity/testing';
import {
  localDate,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { CatalogWording } from '@creativo/features/catalog-browser';
import { visitLookupOf } from '@creativo/features/visit-browser';
import {
  CUSTOMER_PORTS,
  READ_AS_SESSION_PORTS,
  SCHEDULE_WAITLIST_PORTS,
} from '@creativo/infrastructure/ports';
import { StaffDayStore } from '../staff-day.store';
import { createDashboardWaitlist } from './dashboard-waitlist';

const today = localDate('2030-01-15');
const next = LocalDate.addDays(today, 1);
const time = utcMs('2030-01-14T22:00:00Z');
const owner = UserId.of('petar');
const staff = principalFixture.staff(UserId.of('desk'), [Role.Receptionist]);
const request: WaitlistRequest = {
  id: WaitlistRequestId.of('wl-cut'),
  offerLocationId: null,
  offerLocalDate: null,
  offerExpiresAtUtcMs: null,
  offerSeats: [],
  ownerUserId: owner,
  locationId: null,
  localDates: [today, next],
  flexibleDays: [DayWindows.wholeDay(today), DayWindows.wholeDay(next)],
  utcEpochMs: time,
  createdAtUtcMs: time,
  ...WaitlistLifecycle.open(time),
  ...unwrapOk(
    BookingCart.addLine(BookingCart.empty(), SeatKeyText.of('self'), {
      serviceId: ServiceId.of('cut'),
      variantId: null,
      barberId: null,
      locationId: null,
    }),
  ),
};

function setup() {
  const maySearch = signal(true);
  const support = new BehaviorSubject<ReadAsClaims | null>(null);
  const principal = signal<Principal>(staff);
  const visibleDays = signal<readonly LocalDate[]>([
    LocalDate.addDays(today, -1),
    today,
    next,
  ]);
  const streams: Subject<
    Result<readonly WaitlistRequest[], RepositoryError>
  >[] = [];
  const observeScheduleWaitlist = vi.fn<
    ScheduleWaitlistPorts['observeScheduleWaitlist']
  >(() => {
    const stream = new Subject<
      Result<readonly WaitlistRequest[], RepositoryError>
    >();
    streams.push(stream);
    return stream;
  });
  const loadCustomerForUser = vi.fn(async () =>
    Result.ok(customerFixture({ userId: owner, displayName: 'Petar' })),
  );
  TestBed.configureTestingModule({
    providers: [
      {
        provide: StaffDayStore,
        useValue: {
          visibleDays,
          todayKey: signal(today),
          nowUtcMs: signal(time),
        },
      },
      { provide: CatalogWording, useValue: { locale: () => 'en' } },
      {
        provide: TranslocoService,
        useValue: {
          selectTranslation: () => of({}),
          translate: (key: string) => key,
        },
      },
      { provide: CUSTOMER_PORTS, useValue: { loadCustomerForUser } },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: { observeReadAs: () => support },
      },
      {
        provide: SCHEDULE_WAITLIST_PORTS,
        useValue: { observeScheduleWaitlist },
      },
    ],
  });
  const lookup = signal(
    visitLookupOf({
      findService: () => undefined,
      barbers: [],
      locations: [],
      text: () => '',
    }),
  );
  const waiting = TestBed.runInInjectionContext(() =>
    createDashboardWaitlist(principal, lookup, maySearch),
  );
  TestBed.tick();
  return {
    principal,
    maySearch,
    support,
    visibleDays,
    streams,
    waiting,
    observeScheduleWaitlist,
    loadCustomerForUser,
  };
}

describe('the schedule waitlist', () => {
  it('uses the visible dates, hides stale results immediately and detaches on loss of access', () => {
    const {
      principal,
      visibleDays,
      streams,
      waiting,
      observeScheduleWaitlist,
    } = setup();
    expect(observeScheduleWaitlist).toHaveBeenCalledWith([today, next]);
    streams[0]?.next(Result.ok([request]));
    expect(waiting.count()).toBe(1);
    visibleDays.set([next]);
    expect(waiting.count()).toBe(0);
    TestBed.tick();
    expect(streams[0]?.observed).toBe(false);
    streams[1]?.next(Result.ok([request]));
    expect(waiting.count()).toBe(1);
    waiting.open.set(true);
    principal.set(
      principalFixture.staff(UserId.of('author'), [Role.ContentManager]),
    );
    expect(waiting.count()).toBe(0);
    TestBed.tick();
    expect(waiting.open()).toBe(false);
    expect(streams[1]?.observed).toBe(false);
    principal.set(principalFixture.client());
    TestBed.tick();
    expect(observeScheduleWaitlist).toHaveBeenCalledTimes(2);
  });

  it('distinguishes an unreadable list from an empty one and retries the same dates', () => {
    const { streams, waiting, observeScheduleWaitlist } = setup();
    streams[0]?.next(
      Result.err(RepositoryError.readFailed('waitlistRequests', null)),
    );
    expect(waiting.failed()).toBe(true);
    waiting.open.set(true);
    waiting.retry();
    expect(waiting.result()).toBeUndefined();
    TestBed.tick();
    expect(observeScheduleWaitlist).toHaveBeenLastCalledWith([today, next]);
    streams[1]?.next(Result.ok([]));
    expect(waiting.failed()).toBe(false);
    expect(waiting.result()?.days).toEqual([]);
  });

  it('opens two days for one client, reads one name on demand and drops a live withdrawal', async () => {
    const { streams, waiting, loadCustomerForUser } = setup();
    streams[0]?.next(Result.ok([request]));
    TestBed.tick();
    expect(loadCustomerForUser).not.toHaveBeenCalled();
    waiting.open.set(true);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(waiting.days().map((group) => group.entries[0]?.name)).toEqual([
      'Petar',
      'Petar',
    ]);
    expect(loadCustomerForUser).toHaveBeenCalledExactlyOnceWith(owner);
    expect(waiting.timedOffers).toBe(false);
    expect(waiting.days()[0]?.entries[0]?.phoneHref).toBe('tel:+359888123456');
    streams[0]?.next(Result.ok([]));
    expect(waiting.days()).toEqual([]);
    expect(waiting.count()).toBe(0);
  });

  it('lets reception contact an email-only client and removes contact actions during read-as', async () => {
    const { streams, waiting, support, loadCustomerForUser } = setup();
    loadCustomerForUser.mockResolvedValue(
      Result.ok(
        customerFixture({
          userId: owner,
          phone: null,
          email: Email.of('petar+visit@example.test'),
        }),
      ),
    );
    streams[0]?.next(Result.ok([request]));
    waiting.open.set(true);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(waiting.canContact()).toBe(true);
    expect(waiting.days()[0]?.entries[0]).toMatchObject({
      phoneHref: null,
      emailHref: 'mailto:petar%2Bvisit@example.test',
    });
    support.next({
      readAsSessionId: ImpersonationSessionId.of('imp-1'),
      readAsByUserId: UserId.of('support'),
      readAsScope: ImpersonationScope.Read,
      readAsExpiresAtUtcMs: time,
    });
    expect(waiting.canContact()).toBe(false);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(waiting.days()[0]?.entries[0]?.emailHref).toBeNull();
  });

  it('requires client search and a shop desk role, including after a role change', async () => {
    const { waiting, streams, principal, maySearch, loadCustomerForUser } =
      setup();
    maySearch.set(false);
    streams[0]?.next(Result.ok([request]));
    waiting.open.set(true);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(waiting.canContact()).toBe(false);
    expect(loadCustomerForUser).not.toHaveBeenCalled();
    maySearch.set(true);
    expect(waiting.canContact()).toBe(true);
    for (const roles of [[Role.Barber], [Role.Sysadmin, Role.Receptionist]]) {
      principal.set(principalFixture.staff(UserId.of('desk'), roles));
      expect(waiting.canContact()).toBe(false);
    }
  });
});
