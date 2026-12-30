import { Location } from '@angular/common';
import {
  Component,
  type Type,
  type WritableSignal,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  Router,
  RouterOutlet,
  type Routes,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type AnalyticsCall,
  AnalyticsPeriod,
  type AnalyticsReport,
  AnalyticsComparison,
  AnalyticsSpan,
  SetAnalyticsGoalCall,
} from '@creativo/domains/analytics/components';
import { Principal, Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { AnalyticsCallPorts } from '@creativo/domains/analytics/ports';
import {
  AnalyticsGoalKey,
  type BarberId,
  LocalDate,
  type PriceCents,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccessScope,
  type StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
} from '@creativo/domains/contracts/testing';
import {
  analyticsReportFixture,
  memoryAnalyticsCachePorts,
  shopReportFixture,
} from '@creativo/domains/analytics/testing';
import { principalFixture } from '@creativo/domains/identity/testing';
import {
  ANALYTICS_CACHE_PORTS,
  ANALYTICS_CALL_PORTS,
  CLOCK_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import { StaffAccessService } from '@creativo/features/session';
import { SessionIdentityService } from '@creativo/features/shell';
import {
  CatalogContentService,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import { IVAN, NIKO } from '../testing/analytics.fixtures';
import {
  AnalyticsGoalRefusal,
  AnalyticsGoalSave,
  AnalyticsLoad,
} from './analytics.vm';
import { bindAnalyticsRouteInputs } from './staff-analytics-page/route-inputs';
import {
  type AnalyticsAddress,
  StaffAnalyticsStore,
} from './staff-analytics.store';

const BARBER_UID = UserId.of('dev-staff-ivan');
const ADMIN_UID = UserId.of('dev-admin');
const SEPTEMBER = AnalyticsPeriod.monthOf(FIXTURE_TODAY);

type Answer = Result<AnalyticsReport, PipelineError>;

type GoalAnswer = Result<SetAnalyticsGoalCall.Set, PipelineError>;

/** The callable, answered by hand: each request waits until the spec says. */
function heldCalls() {
  const calls: AnalyticsCall[] = [];
  const goals: SetAnalyticsGoalCall[] = [];
  const pending: ((answer: Answer) => void)[] = [];
  const pendingGoals: ((answer: GoalAnswer) => void)[] = [];
  const ports: AnalyticsCallPorts = {
    requestReport: (call) => {
      calls.push(call);
      return new Promise<Answer>((resolve) => pending.push(resolve));
    },
    setAnalyticsGoal: (call) => {
      goals.push(call);
      return new Promise<GoalAnswer>((resolve) => pendingGoals.push(resolve));
    },
  };
  return {
    ports,
    calls,
    goals,
    /** Answers the oldest goal write still waiting, then lets the store settle. */
    answerGoal: async (answer: GoalAnswer) => {
      pendingGoals.shift()?.(answer);
      await Promise.resolve();
      await Promise.resolve();
      TestBed.tick();
    },
    /** Answers the oldest request still waiting, then lets the store settle. */
    answer: async (answer: Answer) => {
      pending.shift()?.(answer);
      await Promise.resolve();
      await Promise.resolve();
      TestBed.tick();
    },
  };
}

function refusal(errorCode: string, status = 'permission-denied') {
  return Result.err(
    PipelineError.fromWire(`functions/${status}`, { errorCode }),
  );
}

/** An address that says nothing: `/staff/analytics` with no query. */
const SILENT: AnalyticsAddress = {
  span: null,
  from: null,
  to: null,
  barber: null,
  location: null,
};

/** Lets the deferred URL write (`setTimeout(0)`) and the router run to rest. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  TestBed.tick();
}

type WorldOptions = {
  readonly principal: Principal;
  readonly linkedBarberId?: BarberId | null;
  readonly cache?: ReturnType<typeof memoryAnalyticsCachePorts>;
  /** The clock the store reads; pinned at `FIXTURE_NOW_UTC_MS` by default. */
  readonly nowUtcMs?: () => UtcEpochMs;
  /** The router's table — none by default: the store alone, at `/`. */
  readonly routes?: Routes;
};

/** The store's ports and services, in memory. */
function configure(options: WorldOptions) {
  const principal = signal<Principal>(options.principal);
  const permissions = signal(StaffPermissions.UNSET);
  const storedRoles = computed(() => {
    const user = principal();
    return Principal.isActive(user) ? user.roles : [];
  });
  const linked: WritableSignal<BarberId | null> = signal(
    options.linkedBarberId ?? null,
  );
  const calls = heldCalls();
  const cache = options.cache ?? memoryAnalyticsCachePorts();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(options.routes ?? [], withComponentInputBinding()),
      StaffAnalyticsStore,
      { provide: ANALYTICS_CALL_PORTS, useValue: calls.ports },
      { provide: ANALYTICS_CACHE_PORTS, useValue: cache },
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: options.nowUtcMs ?? (() => FIXTURE_NOW_UTC_MS) },
      },
      {
        provide: ShopZoneService,
        useValue: {
          defaultZone: () => signal(FIXTURE_TIME_ZONE),
          defaultZoneFailed: () => signal(false),
          retryDefaultZone: () => undefined,
        },
      },
      {
        provide: SessionIdentityService,
        useValue: {
          principal,
          userId: computed(() => {
            const held = principal();
            return 'userId' in held ? held.userId : null;
          }),
          linkedBarberId: linked,
        },
      },
      {
        // The owner's cells on the standard, asked with the session's roles.
        provide: StaffAccessService,
        useValue: {
          settled: () => true,
          storedRoles,
          scopeOf: (staffCapability: StaffCapability) => {
            return StaffAccessSystem.scopeOf(
              permissions(),
              staffCapability,
              storedRoles(),
            );
          },
        },
      },
      {
        provide: CatalogContentService,
        useValue: {
          barbers: signal([{ id: IVAN }, { id: NIKO }]),
          locations: signal([]),
        },
      },
      {
        // The whole team's read (team onboarding D3): everyone who worked.
        provide: TeamCatalogService,
        useValue: {
          workedBarbers: signal([{ id: IVAN }, { id: NIKO }]),
          watchTeam: () => undefined,
        },
      },
    ],
  });
  return { calls, cache, linked, permissions, principal };
}

function build(
  options: WorldOptions & {
    /** What the URL says on arrival — silent where the spec names nothing. */
    readonly route?: Partial<AnalyticsAddress>;
  },
) {
  const world = configure(options);
  const store = TestBed.inject(StaffAnalyticsStore);
  TestBed.tick();
  // The page's binder, in its first activation.
  store.applyRoute({ ...SILENT, ...options.route });
  TestBed.tick();
  return { store, ...world, router: TestBed.inject(Router) };
}

const barber = () => principalFixture.staff(BARBER_UID, [Role.Barber]);
const admin = () => principalFixture.staff(ADMIN_UID, [Role.Admin]);

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('StaffAnalyticsStore — access changes while a report is open', () => {
  it('clears shop results, exports, goals and cache on ALL → OWN → NONE despite identical wire scopes', async () => {
    const { store, calls, cache, permissions } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    const setScope = (barberAnalyticsScope: AccessScope) =>
      permissions.set({ ...StaffPermissions.UNSET, barberAnalyticsScope });
    setScope(AccessScope.All);
    TestBed.tick();
    await calls.answer(Result.ok(analyticsReportFixture()));
    await calls.answer(Result.ok(shopReportFixture()));
    expect(store.report()?.reportScopeBarberId).toBeNull();
    expect(cache.state.entries.size).toBe(1);
    store.openGoal();
    store.goalLow.set(150_000);
    setScope(AccessScope.Own);
    expect(store.report()).toBeNull();
    expect(store.pageReports().every((report) => report === null)).toBe(true);
    expect(store.seatRowsHeld()).toBe(false);
    TestBed.tick();
    expect(store.shapeReport()).toBeNull();
    expect(store.goalOpen()).toBe(false);
    expect(store.goalLow()).toBeNull();
    expect(cache.state.entries.size).toBe(0);
    expect(calls.calls).toHaveLength(3);
    expect(calls.calls[1]).toEqual(calls.calls[2]);
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.report()?.reportScopeBarberId).toBe(IVAN);
    setScope(AccessScope.None);
    TestBed.tick();
    store.retry();
    expect(store.report()).toBeNull();
    expect(store.shapeReport()).toBeNull();
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refused);
    expect(store.refusal()?.serverErrorCode).toBe('ACCESS_DENIED');
    expect(cache.state.entries.size).toBe(0);
    expect(calls.calls).toHaveLength(3);
  });

  it('discards an outstanding shop response after demotion and a chair response after relinking', async () => {
    const { store, calls, cache, principal, linked } = build({
      principal: admin(),
      linkedBarberId: IVAN,
    });
    principal.set(principalFixture.staff(ADMIN_UID, [Role.Barber]));
    TestBed.tick();
    await calls.answer(Result.ok(shopReportFixture()));
    expect(store.report()).toBeNull();
    expect(cache.state.writes).toHaveLength(0);
    linked.set(NIKO);
    TestBed.tick();
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.report()).toBeNull();
    expect(cache.state.writes).toHaveLength(0);
    await calls.answer(
      Result.ok(
        analyticsReportFixture({
          reportScopeBarberId: NIKO,
          reportScopeBarberIds: [NIKO],
        }),
      ),
    );
    expect(store.report()?.reportScopeBarberId).toBe(NIKO);
    expect(cache.state.writes).toHaveLength(1);
  });

  it('rejects a late answer on sign-out before the next change detection cycle', async () => {
    const { store, calls, cache, principal } = build({ principal: admin() });
    principal.set(principalFixture.anonymous());
    await calls.answer(Result.ok(shopReportFixture()));
    expect(store.report()).toBeNull();
    expect(cache.state.writes).toHaveLength(0);
    expect(store.shopReportAdmin()).toEqual([]);
  });

  it('accepts a matching answer as the chair link arrives before the next effect', async () => {
    const { store, calls, linked } = build({ principal: barber() });
    linked.set(IVAN);
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Ready);
    expect(store.report()?.reportScopeBarberId).toBe(IVAN);
    expect(calls.calls).toHaveLength(1);
  });

  it('rejects another chair’s answer even if the request preceded link resolution', async () => {
    const { store, calls, linked, cache } = build({ principal: barber() });
    linked.set(NIKO);
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refused);
    expect(store.report()).toBeNull();
    expect(cache.state.writes).toHaveLength(0);
    expect(calls.calls).toHaveLength(1);
    store.retry();
    expect(calls.calls).toHaveLength(2);
    await calls.answer(
      Result.ok(
        analyticsReportFixture({
          reportScopeBarberId: NIKO,
          reportScopeBarberIds: [NIKO],
        }),
      ),
    );
    expect(store.report()?.reportScopeBarberId).toBe(NIKO);
  });
});

describe('StaffAnalyticsStore — a barber', () => {
  it('opens on this month, sends no scope, and paints the cached report at once', async () => {
    const cached = analyticsReportFixture({
      reportTakingsCents: 1000 as PriceCents,
      reportSeatRows: [],
    });
    const cache = memoryAnalyticsCachePorts([
      [
        {
          userId: BARBER_UID,
          scopeBarberIds: [IVAN],
          scopeLocationIds: [],
          analyticsSpan: AnalyticsSpan.Month,
          toLocalDate: null,
          analyticsComparison: AnalyticsComparison.Previous,
          fromLocalDate: SEPTEMBER.fromLocalDate,
        },
        cached,
      ],
    ]);
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      cache,
    });

    expect(store.period()).toEqual(SEPTEMBER);
    expect(store.readsShop()).toBe(false);
    expect(store.scopeMenu()).toBeNull();
    // The first frame: the cached figures, the request out.
    expect(store.report()).toBe(cached);
    expect(store.seatRowsHeld()).toBe(false);
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refreshing);
    expect(calls.calls).toEqual([
      {
        scopeBarberIds: [],
        scopeLocationIds: [],
        fromLocalDate: SEPTEMBER.fromLocalDate,
        analyticsSpan: AnalyticsSpan.Month,
        toLocalDate: null,
        analyticsComparison: AnalyticsComparison.Previous,
      },
    ]);
    expect(store.scheduleBarberId()).toBe(IVAN);

    const fresh = analyticsReportFixture();
    await calls.answer(Result.ok(fresh));

    expect(store.report()).toBe(fresh);
    expect(store.seatRowsHeld()).toBe(true);
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Ready);
    // Cached again under the report's own scope; the double drops seat rows as the adapter does.
    expect(cache.state.writes.at(-1)?.key).toEqual({
      userId: BARBER_UID,
      scopeBarberIds: [IVAN],
      scopeLocationIds: [],
      analyticsSpan: AnalyticsSpan.Month,
      toLocalDate: null,
      analyticsComparison: AnalyticsComparison.Previous,
      fromLocalDate: SEPTEMBER.fromLocalDate,
    });
  });

  it('with nothing cached, shows the placeholder state until the answer', async () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    expect(store.report()).toBeNull();
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Loading);
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Ready);
  });

  it('a link that arrives late paints from the cache without asking again', () => {
    const cached = analyticsReportFixture({ reportSeatRows: [] });
    const cache = memoryAnalyticsCachePorts([
      [
        {
          userId: BARBER_UID,
          scopeBarberIds: [IVAN],
          scopeLocationIds: [],
          analyticsSpan: AnalyticsSpan.Month,
          toLocalDate: null,
          analyticsComparison: AnalyticsComparison.Previous,
          fromLocalDate: SEPTEMBER.fromLocalDate,
        },
        cached,
      ],
    ]);
    const { store, calls, linked } = build({ principal: barber(), cache });
    expect(store.report()).toBeNull();
    linked.set(IVAN);
    TestBed.tick();
    expect(store.report()).toBe(cached);
    expect(calls.calls).toHaveLength(1);
  });

  it('a refusal (not linked) deletes the account’s cache and says why', async () => {
    const cache = memoryAnalyticsCachePorts([
      [
        {
          userId: BARBER_UID,
          scopeBarberIds: [IVAN],
          scopeLocationIds: [],
          analyticsSpan: AnalyticsSpan.Month,
          toLocalDate: null,
          analyticsComparison: AnalyticsComparison.Previous,
          fromLocalDate: SEPTEMBER.fromLocalDate,
        },
        analyticsReportFixture(),
      ],
    ]);
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      cache,
    });
    await calls.answer(
      refusal('ANALYTICS_BARBER_NOT_LINKED', 'failed-precondition'),
    );
    expect(cache.state.clears).toBe(1);
    expect(cache.state.entries.size).toBe(0);
    expect(store.report()).toBeNull();
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refused);
    expect(store.refusal()?.serverErrorCode).toBe(
      'ANALYTICS_BARBER_NOT_LINKED',
    );
  });

  it.each(['ACCESS_DENIED', 'ACCESS_OWN_ONLY', 'ACCESS_NOT_STAFF'])(
    '%s is a refusal too: who may read the numbers is the server’s to say (staff permissions P6)',
    async (code) => {
      const { store, calls, cache } = build({
        principal: barber(),
        linkedBarberId: IVAN,
      });
      await calls.answer(refusal(code));
      expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refused);
      expect(store.refusal()?.serverErrorCode).toBe(code);
      expect(store.report()).toBeNull();
      expect(cache.state.clears).toBe(1);
    },
  );

  it('a call that fails keeps the cached figures on screen, and retries', async () => {
    const cached = analyticsReportFixture({ reportSeatRows: [] });
    const cache = memoryAnalyticsCachePorts([
      [
        {
          userId: BARBER_UID,
          scopeBarberIds: [IVAN],
          scopeLocationIds: [],
          analyticsSpan: AnalyticsSpan.Month,
          toLocalDate: null,
          analyticsComparison: AnalyticsComparison.Previous,
          fromLocalDate: SEPTEMBER.fromLocalDate,
        },
        cached,
      ],
    ]);
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      cache,
    });
    await calls.answer(
      Result.err(PipelineError.bare(PipelineErrorCode.Unknown)),
    );
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Failed);
    expect(store.report()).toBe(cached);
    expect(cache.state.clears).toBe(0);

    store.retry();
    expect(calls.calls).toHaveLength(2);
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refreshing);
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Ready);
  });

  it('a signed-out answer sends the caller to sign in, and back here after', async () => {
    const { calls } = build({ principal: barber(), linkedBarberId: IVAN });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    await calls.answer(refusal('ANALYTICS_UNAUTHENTICATED', 'unauthenticated'));
    expect(navigate).toHaveBeenCalledWith(['/auth'], {
      queryParams: { redirect: '/staff/analytics' },
    });
  });

  it('steps back, never forward past today, and switches span on the same data', () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    store.step('next');
    expect(store.period()).toEqual(SEPTEMBER);
    store.step('previous');
    TestBed.tick();
    expect(store.period()?.fromLocalDate).toBe('2026-08-01');
    store.pickSpan(AnalyticsSpan.Week);
    TestBed.tick();
    // A past month switches to its last week.
    expect(store.period()?.fromLocalDate).toBe('2026-08-31');
    expect(store.period()?.analyticsSpan).toBe(AnalyticsSpan.Week);
    expect(calls.calls.map((call) => call.analyticsSpan)).toEqual([
      'MONTH',
      'MONTH',
      'WEEK',
    ]);
  });

  it('drops an answer to a request that was replaced', async () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    store.step('previous');
    TestBed.tick();
    // The September answer arrives after August was asked for.
    await calls.answer(Result.ok(analyticsReportFixture()));
    expect(store.report()).toBeNull();
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Loading);
  });

  it('a barber cannot pick another scope', () => {
    const { store } = build({ principal: barber(), linkedBarberId: IVAN });
    store.pickBarber(NIKO);
    store.toggleBarber(NIKO);
    expect(store.scopeBarberIds()).toEqual([]);
  });
});

describe('StaffAnalyticsStore — the month’s goal (staff-analytics-v2 CUJ 6)', () => {
  it('opens the sheet on the stored goal, refuses an empty or an inverted range, admits one in cents', async () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    await calls.answer(
      Result.ok(
        analyticsReportFixture({
          reportGoalLowCents: 100_000 as PriceCents,
          reportGoalHighCents: 150_000 as PriceCents,
        }),
      ),
    );
    store.openGoal();
    expect(store.goalOpen()).toBe(true);
    expect(store.goalLow()).toBe(100_000);
    expect(store.goalHigh()).toBe(150_000);
    expect(store.goalCheck().goalRefusal).toBeNull();

    store.goalHigh.set(null);
    expect(store.goalCheck().goalRefusal).toBe(AnalyticsGoalRefusal.Incomplete);
    store.goalHigh.set(50_000);
    expect(store.goalCheck().goalRefusal).toBe(
      AnalyticsGoalRefusal.InvalidRange,
    );
    store.goalLow.set(0);
    store.goalHigh.set(50_000);
    expect(store.goalCheck().goalRefusal).toBe(
      AnalyticsGoalRefusal.InvalidRange,
    );
    store.goalLow.set(180_000);
    store.goalHigh.set(220_000);
    expect(store.goalCheck()).toEqual({
      goalRefusal: null,
      goalLowCents: 180_000,
      goalHighCents: 220_000,
    });
    store.closeGoal();
    expect(store.goalOpen()).toBe(false);
  });

  it('saves the range for the period’s month and the request’s scope, closes the sheet and asks for the report again', async () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    const first = analyticsReportFixture();
    await calls.answer(Result.ok(first));
    store.openGoal();
    expect(store.goalCheck().goalRefusal).toBe(AnalyticsGoalRefusal.Incomplete);
    // A refused range is not sent.
    store.saveGoal();
    expect(calls.goals).toEqual([]);

    store.goalLow.set(180_000);
    store.goalHigh.set(220_000);
    store.saveGoal();
    expect(store.goalSave()).toBe(AnalyticsGoalSave.Saving);
    // A second «Запази» while the first is out sends nothing.
    store.saveGoal();
    expect(calls.goals).toEqual([
      {
        scopeBarberId: null,
        goalMonth: '2026-09',
        goalLowCents: 180_000,
        goalHighCents: 220_000,
      },
    ]);
    await calls.answerGoal(
      Result.ok({
        goalKey: AnalyticsGoalKey.of(
          IVAN,
          LocalDate.monthKey(SEPTEMBER.fromLocalDate),
        ),
        goalSetAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    );
    expect(store.goalSave()).toBe(AnalyticsGoalSave.Idle);
    expect(store.goalOpen()).toBe(false);
    // The report is asked for again, kept on screen meanwhile.
    expect(calls.calls).toHaveLength(2);
    expect(store.report()).toBe(first);
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Refreshing);
    const second = analyticsReportFixture({
      reportGoalLowCents: 180_000 as PriceCents,
      reportGoalHighCents: 220_000 as PriceCents,
    });
    await calls.answer(Result.ok(second));
    expect(store.report()).toBe(second);
    expect(store.analyticsLoad()).toBe(AnalyticsLoad.Ready);
  });

  it('a refused or failed save keeps the sheet up and says so; the next attempt clears it', async () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    await calls.answer(Result.ok(analyticsReportFixture()));
    store.openGoal();
    store.goalLow.set(180_000);
    store.goalHigh.set(220_000);
    store.saveGoal();
    await calls.answerGoal(
      refusal('ANALYTICS_GOAL_INVALID_RANGE', 'invalid-argument'),
    );
    expect(store.goalSave()).toBe(AnalyticsGoalSave.Failed);
    expect(store.goalOpen()).toBe(true);
    expect(calls.calls).toHaveLength(1);
    store.saveGoal();
    expect(store.goalSave()).toBe(AnalyticsGoalSave.Saving);
    expect(calls.goals).toHaveLength(2);
  });

  it('the admin’s save names the scope on screen', async () => {
    const { store, calls } = build({ principal: admin() });
    await calls.answer(Result.ok(shopReportFixture()));
    store.pickBarber(NIKO);
    await calls.answer(Result.ok(analyticsReportFixture()));
    store.openGoal();
    store.goalLow.set(100_000);
    store.goalHigh.set(100_000);
    store.saveGoal();
    expect(calls.goals.at(-1)?.scopeBarberId).toBe(NIKO);
  });
});

describe('StaffAnalyticsStore — the admin', () => {
  it('opens on the shop, its menu «Аз» then the barbers; from the whole team a box names that barber alone, the last off is the whole team', async () => {
    const { store, calls, cache } = build({
      principal: admin(),
      linkedBarberId: NIKO,
    });
    expect(store.readsShop()).toBe(true);
    expect(store.scopeMenu()).toEqual({
      locationIds: [],
      barbers: [
        { barberId: NIKO, scopeMine: true },
        { barberId: IVAN, scopeMine: false },
      ],
    });
    expect(calls.calls[0]?.scopeBarberIds).toEqual([]);
    await calls.answer(Result.ok(shopReportFixture()));
    expect(cache.state.writes[0]?.key.scopeBarberIds).toEqual([]);

    // From the whole team, Ivan's box names him alone: his report.
    store.toggleBarber(IVAN);
    TestBed.tick();
    expect(calls.calls[1]?.scopeBarberIds).toEqual([IVAN]);
    expect(store.scopeBarberId()).toBe(IVAN);
    expect(store.scheduleBarberId()).toBe(IVAN);
    // Ivan's box off — the last one — is the whole team again.
    store.toggleBarber(IVAN);
    expect(store.scopeBarberIds()).toEqual([]);
    // Every box ticked is the whole team too.
    store.toggleBarber(IVAN);
    store.toggleBarber(NIKO);
    TestBed.tick();
    expect(store.scopeBarberIds()).toEqual([]);
    store.pickBarber(NIKO);
    store.pickAllBarbers();
    expect(store.scopeBarberIds()).toEqual([]);
  });

  it('a barber who no longer exists falls back to the shop and says so', async () => {
    const { store, calls } = build({ principal: admin() });
    await calls.answer(Result.ok(shopReportFixture()));
    store.pickBarber(IVAN);
    TestBed.tick();
    await calls.answer(refusal('ANALYTICS_SCOPE_UNKNOWN', 'not-found'));
    TestBed.tick();
    expect(store.scopeBarberIds()).toEqual([]);
    expect(store.scopeGone()).toBe(true);
    expect(calls.calls.at(-1)?.scopeBarberIds).toEqual([]);
  });
});

describe('StaffAnalyticsStore — the URL (staff-analytics-v2, State and URL)', () => {
  it('?span=WEEK&from=<day> opens on the week that holds the day, with ONE call', () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      route: { span: 'WEEK', from: '2026-09-30' },
    });
    expect(store.period()).toEqual(AnalyticsPeriod.weekOf(FIXTURE_TODAY));
    expect(store.period()?.fromLocalDate).toBe('2026-09-28');
    // Not this month first and the week after: nothing stands before the URL has spoken.
    expect(calls.calls).toEqual([
      {
        scopeBarberIds: [],
        scopeLocationIds: [],
        fromLocalDate: '2026-09-28',
        analyticsSpan: AnalyticsSpan.Week,
        toLocalDate: null,
        analyticsComparison: AnalyticsComparison.Previous,
      },
    ]);
  });

  it('?span=MONTH&from=<day> is the month that holds the day', () => {
    const { store } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      route: { span: 'MONTH', from: '2026-08-14' },
    });
    expect(store.period()?.fromLocalDate).toBe('2026-08-01');
    expect(store.period()?.analyticsSpan).toBe(AnalyticsSpan.Month);
  });

  it.each(['QUARTER', 'CUSTOM', 'week', ''])(
    'an unknown span (%s) reads as a month; absent from is this one',
    (span) => {
      const { store } = build({
        principal: barber(),
        linkedBarberId: IVAN,
        route: { span },
      });
      expect(store.period()).toEqual(SEPTEMBER);
    },
  );

  it.each(['2026-02-30', 'yesterday', '2027-01-05', '2020-01-01'])(
    'a from that names no reachable day (%s) is this month',
    (from) => {
      const { store } = build({
        principal: barber(),
        linkedBarberId: IVAN,
        route: { from },
      });
      expect(store.period()).toEqual(SEPTEMBER);
    },
  );

  it('?to= is accepted and ignored in this PR', () => {
    const { store } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      route: { to: '2026-09-15' },
    });
    expect(store.period()).toEqual(SEPTEMBER);
  });

  it('a barber’s ?barber= is ignored: their own figures, no scope sent', () => {
    const { store, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      route: { barber: 'niko' },
    });
    expect(store.scopeBarberId()).toBeNull();
    expect(calls.calls).toHaveLength(1);
    expect(calls.calls[0]?.scopeBarberIds).toEqual([]);
  });

  it('an admin’s ?barber= is the scope, asked for ONCE; one that names no id is the shop', () => {
    const { store, calls } = build({
      principal: admin(),
      linkedBarberId: NIKO,
      route: { barber: 'ivan' },
    });
    expect(store.scopeBarberId()).toBe(IVAN);
    expect(calls.calls).toEqual([
      {
        scopeBarberIds: [IVAN],
        scopeLocationIds: [],
        fromLocalDate: SEPTEMBER.fromLocalDate,
        analyticsSpan: AnalyticsSpan.Month,
        toLocalDate: null,
        analyticsComparison: AnalyticsComparison.Previous,
      },
    ]);
    TestBed.resetTestingModule();
    const blank = build({ principal: admin(), route: { barber: ' ' } });
    expect(blank.store.scopeBarberId()).toBeNull();
  });

  it('the first write-back states the period’s first day, the span and, for an admin, the scope', async () => {
    const { store, router } = build({
      principal: admin(),
      linkedBarberId: NIKO,
      route: { span: 'WEEK', from: '2026-09-30', barber: 'ivan' },
    });
    // Recorded at once, so the echo of the write compares equal…
    expect(store.published()).toEqual({
      span: AnalyticsSpan.Week,
      from: '2026-09-28',
      to: null,
      barber: 'ivan',
      location: null,
    });
    // …and written on the next task, never inside the activation.
    expect(router.url).toBe('/');
    await settle();
    expect(router.url).toBe('/?span=WEEK&from=2026-09-28&barber=ivan');
  });

  it('an address that already states the reading is not written again', async () => {
    const { store, router } = build({
      principal: admin(),
      linkedBarberId: NIKO,
      route: { span: 'WEEK', from: '2026-09-28', barber: 'ivan' },
    });
    const navigate = vi.spyOn(router, 'navigate');
    await settle();
    expect(store.period()?.fromLocalDate).toBe('2026-09-28');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a barber’s write-back names no barber', async () => {
    const { store, router } = build({
      principal: barber(),
      linkedBarberId: IVAN,
      route: { barber: 'niko' },
    });
    expect(store.published()).toEqual({
      span: AnalyticsSpan.Month,
      from: '2026-09-01',
      to: null,
      barber: null,
      location: null,
    });
    await settle();
    expect(router.url).toBe('/?span=MONTH&from=2026-09-01');
  });

  it('nothing is written before a request stands', async () => {
    // No account yet: the request is null, the URL stays as it was.
    const { store, router } = build({
      principal: principalFixture.anonymous(),
      route: { span: 'WEEK' },
    });
    const navigate = vi.spyOn(router, 'navigate');
    // The record is what the address says, and no more.
    expect(store.published()).toEqual({ ...SILENT, span: 'WEEK' });
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/');
  });

  it('each pick replaces the URL (replaceUrl, merge) with the period’s first day', async () => {
    const { store, router } = build({
      principal: admin(),
      linkedBarberId: NIKO,
    });
    await settle();
    const navigate = vi.spyOn(router, 'navigate');
    store.step('previous');
    expect(store.published()?.from).toBe('2026-08-01');
    store.pickSpan(AnalyticsSpan.Week);
    await settle();
    // Two picks in one task: one navigation with the final record.
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          span: 'WEEK',
          from: '2026-08-31',
          to: null,
          barber: null,
          location: null,
        },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }),
    );
    expect(router.url).toBe('/?span=WEEK&from=2026-08-31');

    store.pickBarber(IVAN);
    await settle();
    expect(router.url).toBe('/?span=WEEK&from=2026-08-31&barber=ivan');
    // Ticking the other box too is every box: the whole team, no parameter.
    store.toggleBarber(NIKO);
    await settle();
    expect(router.url).toBe('/?span=WEEK&from=2026-08-31');
  });

  it('the echo guard: what the URL says after a write is what the store published', async () => {
    const { store, router, calls } = build({
      principal: barber(),
      linkedBarberId: IVAN,
    });
    store.step('previous');
    await settle();
    const params = router.parseUrl(router.url).queryParams;
    expect(params).toEqual({ span: 'MONTH', from: '2026-08-01' });
    // The store compares the URL's text against the record and reads no
    // ask in it; a route request would have cleared the pick.
    expect(params['span']).toBe(store.published()?.span);
    expect(params['from']).toBe(store.published()?.from);
    expect(store.period()?.fromLocalDate).toBe('2026-08-01');
    expect(calls.calls).toHaveLength(2);
  });

  it('a new route request outranks the pick', () => {
    const { store } = build({ principal: barber(), linkedBarberId: IVAN });
    store.step('previous');
    TestBed.tick();
    expect(store.period()?.fromLocalDate).toBe('2026-08-01');
    store.applyRoute({ ...SILENT, span: 'WEEK', from: '2026-09-15' });
    TestBed.tick();
    expect(store.period()?.fromLocalDate).toBe('2026-09-14');
  });

  it('re-reads now every 60 s while attached, and stops on destroy', () => {
    vi.useFakeTimers();
    try {
      let now = FIXTURE_NOW_UTC_MS;
      const { store } = build({
        principal: barber(),
        linkedBarberId: IVAN,
        nowUtcMs: () => now,
      });
      expect(store.now()).toBe(FIXTURE_NOW_UTC_MS);
      now = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 5 * 60_000);
      vi.advanceTimersByTime(59_000);
      expect(store.now()).toBe(FIXTURE_NOW_UTC_MS);
      vi.advanceTimersByTime(1_000);
      expect(store.now()).toBe(now);
      // "Today" is read once, at the open.
      expect(store.today()).toBe(FIXTURE_TODAY);

      TestBed.resetTestingModule();
      now = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 10 * 60_000);
      vi.advanceTimersByTime(60_000);
      expect(store.now()).not.toBe(now);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** The page reduced to its wiring: its own store, fed by the real route binder. */
@Component({ template: '', providers: [StaffAnalyticsStore] })
class AnalyticsPageStub {
  readonly store = inject(StaffAnalyticsStore);
  readonly span = input<string | undefined>();
  readonly from = input<string | undefined>();
  readonly to = input<string | undefined>();
  readonly barber = input<string | undefined>();
  readonly location = input<string | undefined>();

  constructor() {
    bindAnalyticsRouteInputs(this, this.store);
  }
}

@Component({ template: '' })
class ProfileStub {}

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class AppStub {}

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

/** The app on `/staff/analytics`, its first write queued, and the Profile tab's chunk held until the spec answers it. */
async function openPage(principal: Principal = barber()) {
  const chunk = held<Type<unknown>>();
  configure({
    principal,
    linkedBarberId: IVAN,
    routes: [
      { path: 'staff/analytics', component: AnalyticsPageStub },
      { path: 'account/profile', loadComponent: () => chunk.promise },
    ],
  });
  const router = TestBed.inject(Router);
  // The router hears the browser's Back.
  router.setUpLocationChangeListener();
  const app = TestBed.createComponent(AppStub);
  await router.navigateByUrl('/staff/analytics');
  TestBed.tick();
  const { store } = app.debugElement.query(
    (node) => node.componentInstance instanceof AnalyticsPageStub,
  ).componentInstance as AnalyticsPageStub;
  // The first write-back is recorded and queued, not yet in the URL.
  expect(store.published()?.span).toBe(AnalyticsSpan.Month);
  expect(router.url).toBe('/staff/analytics');
  /** The Profile tab, tapped: whether the person arrives. */
  const tapProfile = () =>
    router.navigateByUrl('/account/profile').catch(() => false);
  /** The «Анализи» tab, tapped again: its link names no reading. */
  const tapAnalytics = async () => {
    await router.navigateByUrl('/staff/analytics');
    await settle();
  };
  const goBack = async () => {
    TestBed.inject(Location).back();
    await settle();
  };
  return { router, chunk, store, tapProfile, tapAnalytics, goBack };
}

describe('StaffAnalyticsStore — a tap that leaves outranks the URL write', () => {
  it('a tab tapped right after the page opens is reached, though its chunk is still loading when the write is due', async () => {
    const { router, chunk, tapProfile } = await openPage();
    const tap = tapProfile();
    await settle();
    chunk.resolve(ProfileStub);
    expect(await tap).toBe(true);
    await settle();
    expect(router.url).toBe('/account/profile');
  });

  it('the write held back for a tap is made once the tap fails and the person stays', async () => {
    const { router, chunk, tapProfile } = await openPage();
    const tap = tapProfile();
    await settle();
    expect(router.url).toBe('/staff/analytics');
    chunk.reject(new Error('offline'));
    expect(await tap).toBe(false);
    await settle();
    expect(router.url).toBe('/staff/analytics?span=MONTH&from=2026-09-01');
  });

  it('a pick made while the tap is under way joins the held write: one navigation, the last record', async () => {
    const { router, chunk, store, tapProfile } = await openPage();
    const navigate = vi.spyOn(router, 'navigate');
    const tap = tapProfile();
    await settle();
    store.step('previous');
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    chunk.reject(new Error('offline'));
    await tap;
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/staff/analytics?span=MONTH&from=2026-08-01');
  });

  it('a pick held back for a tap gives way to the page asked for anew: the pick is not written over it', async () => {
    const { router, chunk, store, tapProfile } = await openPage();
    await settle();
    const tap = tapProfile();
    await settle();
    store.step('previous');
    await settle();
    // The person changes their mind: «Анализи» again, before Profile arrives.
    await router.navigateByUrl('/staff/analytics');
    chunk.resolve(ProfileStub);
    expect(await tap).toBe(false);
    await settle();
    expect(store.period()?.fromLocalDate).toBe('2026-09-01');
    expect(router.url).toBe('/staff/analytics');
  });
});

describe('StaffAnalyticsStore — the record follows the address', () => {
  it('Back after the tab is tapped again shows the period the address names', async () => {
    const { router, store, tapAnalytics, goBack } = await openPage();
    await settle();
    store.step('previous');
    await settle();
    expect(router.url).toBe('/staff/analytics?span=MONTH&from=2026-08-01');

    await tapAnalytics();
    expect(store.period()?.fromLocalDate).toBe('2026-09-01');
    // Recorded, never written: the store picked nothing here.
    expect(router.url).toBe('/staff/analytics');

    await goBack();
    expect(router.url).toBe('/staff/analytics?span=MONTH&from=2026-08-01');
    expect(store.period()?.fromLocalDate).toBe('2026-08-01');
  });

  it('a barber picked after the tab is tapped again is written with the period on screen', async () => {
    const { router, store, tapAnalytics } = await openPage(admin());
    await settle();
    store.step('previous');
    await settle();
    await tapAnalytics();

    store.pickBarber(IVAN);
    await settle();
    expect(store.period()?.fromLocalDate).toBe('2026-09-01');
    expect(router.url).toBe(
      '/staff/analytics?span=MONTH&from=2026-09-01&barber=ivan',
    );
  });

  it('Back to an address that shares its span with the one left reads the whole address', async () => {
    const { router, store, tapAnalytics, goBack } = await openPage();
    await settle();
    store.step('previous');
    store.pickSpan(AnalyticsSpan.Week);
    await settle();
    expect(router.url).toBe('/staff/analytics?span=WEEK&from=2026-08-31');

    await tapAnalytics();
    store.pickSpan(AnalyticsSpan.Week);
    await settle();
    expect(router.url).toBe('/staff/analytics?span=WEEK&from=2026-09-28');

    await goBack();
    expect(router.url).toBe('/staff/analytics?span=WEEK&from=2026-08-31');
    expect(store.period()).toMatchObject({
      analyticsSpan: AnalyticsSpan.Week,
      fromLocalDate: '2026-08-31',
    });
  });

  it('Back to a barber’s address asks for that barber again', async () => {
    const { router, store, tapAnalytics, goBack } = await openPage(admin());
    await settle();
    store.pickBarber(NIKO);
    await settle();
    await tapAnalytics();
    expect(store.scopeBarberId()).toBeNull();

    await goBack();
    expect(router.url).toBe(
      '/staff/analytics?span=MONTH&from=2026-09-01&barber=niko',
    );
    expect(store.scopeBarberId()).toBe(NIKO);
  });
});
