import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  BarberId,
  LocalDate,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { barberFixture } from '@creativo/domains/booking/testing';
import { localDate } from '@creativo/domains/contracts/testing';
import { principalFixture } from '@creativo/domains/identity/testing';
import type { Barber } from '@creativo/domains/team/entities';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { TeamCatalogService } from '@creativo/features/shared/catalog';
import { AppTabs } from '@creativo/features/shared/shell';
import { StaffDayStore } from '../staff-day.store';
import { AnalyticsEntry } from './analytics-entry';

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

  it('puts the count on the «Анализи» tab, once it is an answer', () => {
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
