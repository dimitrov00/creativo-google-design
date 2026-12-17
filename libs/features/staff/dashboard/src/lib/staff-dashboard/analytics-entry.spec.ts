import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AccessScope, BarberId, LocalDate, UserId } from '@core/primitives';
import {
  barberFixture,
  localDate,
  principalFixture,
  unwrapOk,
} from '@core/testing';
import type { Barber } from '@core/entities';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/client/account-state';
import { TeamCatalogService } from '@creativo/features/shared/catalog';
import { AppTabs } from '@creativo/features/shared/shell';
import { StaffDayStore } from '../staff-day.store';
import { AnalyticsEntry, analyticsEntryQueryOf } from './analytics-entry';

const DAY = unwrapOk(LocalDate.parse('2026-08-05'));
const IVAN = BarberId.of('ivan');

describe('analyticsEntryQueryOf', () => {
  it('a reader of the shop’s viewing one chair opens that barber’s day', () => {
    expect(analyticsEntryQueryOf(true, IVAN, DAY)).toEqual({
      span: 'DAY',
      from: DAY,
      barber: IVAN,
    });
  });

  it('a reader of the shop’s viewing every chair opens the shop (no barber)', () => {
    expect(analyticsEntryQueryOf(true, null, DAY)).toEqual({
      span: 'DAY',
      from: DAY,
    });
  });

  it('a reader of their own opens their own, whatever chair the book shows', () => {
    expect(analyticsEntryQueryOf(false, IVAN, DAY)).toEqual({
      span: 'DAY',
      from: DAY,
    });
    expect(analyticsEntryQueryOf(false, null, DAY)).toEqual({
      span: 'DAY',
      from: DAY,
    });
  });
});

/*
 * THE BADGE (owner ruling 2026-11-25, Q2): how many decisions «Анализи»
 * opens with — the team's last days within the week, for whoever may
 * extend them, the same answer `lib-analytics-reminders` lists.
 */
describe('AnalyticsEntry.pending', () => {
  const TODAY = localDate('2026-11-16');
  const ending = (id: string, days: number): Barber =>
    barberFixture({
      id: BarberId.of(id),
      barberStartsLocalDate: localDate('2026-01-01'),
      barberLastWorkingLocalDate: LocalDate.addDays(TODAY, days),
    });

  function entry(options: {
    readonly barbers: readonly Barber[];
    readonly reads?: boolean;
    readonly teamManage?: AccessScope;
    readonly teamKnown?: boolean;
    readonly today?: LocalDate | null;
  }): AnalyticsEntry {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        AnalyticsEntry,
        {
          // The tab bar's own read of who is signed in (`AppTabs`).
          provide: AccountStateService,
          useValue: {
            principal: signal(principalFixture.staff(UserId.of('ivan'))),
          },
        },
        {
          provide: StaffAccessService,
          useValue: {
            opens: () => options.reads ?? true,
            scopeOf: () => options.teamManage ?? AccessScope.All,
          },
        },
        {
          provide: TeamCatalogService,
          useValue: {
            teamKnown: signal(options.teamKnown ?? true),
            teamBarbers: signal(options.barbers),
          },
        },
        {
          provide: StaffDayStore,
          useValue: {
            todayKey: signal(
              options.today === undefined ? TODAY : options.today,
            ),
          },
        },
      ],
    });
    return TestBed.inject(AnalyticsEntry);
  }

  it('counts the last days within the week, never one further off nor an open period', () => {
    const team = [
      ending('georgi', 0),
      ending('martin', 3),
      ending('far', 20),
      barberFixture({ id: BarberId.of('open') }),
    ];
    expect(entry({ barbers: team }).pending()).toBe(2);
  });

  it('is 0 for someone who may not extend them, or who cannot open «Анализи»', () => {
    const team = [ending('georgi', 3)];
    expect(
      entry({ barbers: team, teamManage: AccessScope.None }).pending(),
    ).toBe(0);
    expect(entry({ barbers: team, reads: false }).pending()).toBe(0);
  });

  it('is 0 until the team stream and the shop’s today are known', () => {
    const team = [ending('georgi', 3)];
    expect(entry({ barbers: team, teamKnown: false }).pending()).toBe(0);
    expect(entry({ barbers: team, today: null }).pending()).toBe(0);
  });

  it('stands on the bar for a reader, and never on a phone, where the tab stands in for it', () => {
    const team = [ending('georgi', 3)];
    expect(entry({ barbers: team }).shown()).toBe(true);
    expect(entry({ barbers: team, reads: false }).shown()).toBe(false);
    // A phone's window (the tab bar's own breakpoint, read by `AppTabs`).
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      expect(entry({ barbers: team }).shown()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('puts the count on the phone’s «Анализи» tab, once it is an answer', () => {
    const team = [ending('georgi', 0), ending('martin', 3)];
    entry({ barbers: team });
    const tabs = TestBed.inject(AppTabs);
    TestBed.tick();
    expect(tabs.analyticsPending()).toBe(2);

    // The 0 before the team and the shop's today are known is no answer:
    // the tab keeps what it last heard.
    tabs.reportAnalyticsPending(5);
    entry({ barbers: team, teamKnown: false });
    const unknown = TestBed.inject(AppTabs);
    unknown.reportAnalyticsPending(5);
    TestBed.tick();
    expect(unknown.analyticsPending()).toBe(5);
  });
});
