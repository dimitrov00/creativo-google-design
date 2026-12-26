import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Principal,
  Role,
  RouteCapabilities,
} from '@creativo/domains/identity/components';
import { UserId } from '@creativo/domains/foundation/primitives';
import { principalFixture } from '@creativo/domains/identity/testing';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { AppTab } from './app-tab';
import { AppTabs } from './app-tabs.service';

const CLIENT = principalFixture.client();
const BARBER = principalFixture.staff(UserId.of('ivan'), [Role.Barber]);

function tabsFor(reach: { principal: Principal; readsAnalytics: boolean }) {
  const principal = signal<Principal>(reach.principal);
  const asked: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AccountStateService, useValue: { principal } },
      {
        provide: StaffAccessService,
        useValue: {
          opens: (capabilities: unknown) => {
            asked.push(capabilities);
            return reach.readsAnalytics;
          },
        },
      },
    ],
  });
  return { tabs: TestBed.inject(AppTabs), principal, asked };
}

describe('AppTabs', () => {
  it('follows the session: a role granted mid-session changes the bar', () => {
    const { tabs, principal } = tabsFor({
      principal: CLIENT,
      readsAnalytics: false,
    });
    expect(tabs.holds(AppTab.Visits)).toBe(true);
    expect(tabs.holds(AppTab.Schedule)).toBe(false);

    principal.set(BARBER);
    expect(tabs.tabs()).toEqual([AppTab.Schedule, AppTab.Profile]);
    expect(tabs.holds(AppTab.Visits)).toBe(false);
  });

  it('gives «Анализи» to whoever may open its page', () => {
    const { tabs, asked } = tabsFor({
      principal: BARBER,
      readsAnalytics: true,
    });
    expect(tabs.tabs()).toEqual([
      AppTab.Schedule,
      AppTab.Analytics,
      AppTab.Profile,
    ]);
    expect(asked).toContainEqual(RouteCapabilities.Analytics);
  });

  it('holds the count «Анализи» opens with, as last reported', () => {
    const { tabs } = tabsFor({ principal: BARBER, readsAnalytics: true });
    expect(tabs.analyticsPending()).toBe(0);
    tabs.reportAnalyticsPending(3);
    expect(tabs.analyticsPending()).toBe(3);
  });
});
