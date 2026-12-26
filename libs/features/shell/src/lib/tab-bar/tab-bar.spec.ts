import {
  Component,
  EnvironmentProviders,
  Injectable,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import { Role } from '@creativo/domains/identity/components';
import { UserId } from '@creativo/domains/foundation/primitives';
import { principalFixture } from '@creativo/domains/identity/testing';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { AppTabs } from '../tabs/app-tabs.service';
import { AppTab } from '../tabs/app-tab';
import { TabBar } from './tab-bar';

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({
      tabs: {
        label: 'Основна навигация',
        home: 'Начало',
        visits: 'Часове',
        schedule: 'График',
        analytics: 'Анализи',
        analyticsPending: 'Анализи, {{count}} за решаване',
        profile: 'Профил',
      },
    });
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg'],
      defaultLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

@Component({ template: '' })
class Page {}

/** Who is signed in: a client unless a flag says otherwise. */
type Reach = {
  readonly worksTheBook?: boolean;
  readonly readsAnalytics?: boolean;
};

async function render(
  section: AppTab,
  url: string,
  reach: Reach = {},
): Promise<ComponentFixture<TabBar>> {
  await TestBed.configureTestingModule({
    imports: [TabBar],
    providers: [
      provideRouter(
        [
          'account',
          'account/appointments',
          'account/notifications',
          'account/profile',
          'staff/schedule',
          'staff/analytics',
        ].map((path) => ({ path, component: Page })),
      ),
      ...provideTestI18n(),
      {
        provide: AccountStateService,
        useValue: {
          principal: signal(
            reach.worksTheBook
              ? principalFixture.staff(UserId.of('ivan'), [Role.Barber])
              : principalFixture.client(),
          ),
        },
      },
      {
        provide: StaffAccessService,
        useValue: { opens: () => reach.readsAnalytics ?? false },
      },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(TabBar);
  fixture.componentRef.setInput('section', section);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

const tabsOf = (host: HTMLElement): HTMLAnchorElement[] =>
  Array.from(host.querySelectorAll('a'));
const wordsOf = (host: HTMLElement) =>
  tabsOf(host).map((tab) => [
    tab.getAttribute('href'),
    tab.querySelector('.ui-tab-bar__word')?.textContent?.trim(),
  ]);
const litOf = (host: HTMLElement) =>
  tabsOf(host).map((tab) => tab.hasAttribute('data-selected'));

describe('TabBar', () => {
  it('is a named navigation of a client’s three places, each with its word', async () => {
    const fixture = await render(AppTab.Home, '/account');
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe(
      'Основна навигация',
    );
    expect(wordsOf(host)).toEqual([
      ['/account', 'Начало'],
      ['/account/appointments', 'Часове'],
      ['/account/profile', 'Профил'],
    ]);
  });

  it('gives whoever works the book the shop’s places, «Анализи» to a reader of the figures', async () => {
    const reader = await render(AppTab.Schedule, '/staff/schedule', {
      worksTheBook: true,
      readsAnalytics: true,
    });
    expect(wordsOf(reader.nativeElement)).toEqual([
      ['/staff/schedule', 'График'],
      ['/staff/analytics', 'Анализи'],
      ['/account/profile', 'Профил'],
    ]);
    TestBed.resetTestingModule();

    const frontDesk = await render(AppTab.Schedule, '/staff/schedule', {
      worksTheBook: true,
    });
    expect(wordsOf(frontDesk.nativeElement)).toEqual([
      ['/staff/schedule', 'График'],
      ['/account/profile', 'Профил'],
    ]);
  });

  it('marks the tab of the page on screen, and says so to a screen reader', async () => {
    const fixture = await render(AppTab.Visits, '/account/appointments');
    const tabs = tabsOf(fixture.nativeElement);

    expect(litOf(fixture.nativeElement)).toEqual([false, true, false]);
    expect(tabs.map((tab) => tab.getAttribute('aria-current'))).toEqual([
      null,
      'page',
      null,
    ]);
  });

  it('calls the tab the current page whatever its query holds — the schedule on one chair', async () => {
    const fixture = await render(
      AppTab.Schedule,
      '/staff/schedule?barber=ivan',
      {
        worksTheBook: true,
      },
    );
    const schedule = tabsOf(fixture.nativeElement)[0];

    expect(schedule?.getAttribute('aria-current')).toBe('page');
  });

  it('keeps a child page’s section lit without calling it the current page', async () => {
    const fixture = await render(AppTab.Profile, '/account/notifications');
    const profile = tabsOf(fixture.nativeElement)[2];

    expect(profile?.hasAttribute('data-selected')).toBe(true);
    expect(profile?.getAttribute('aria-current')).toBeNull();
  });

  it('lights «Профил» on a page whose tab the person has not — a staff member’s own visits', async () => {
    const fixture = await render(AppTab.Visits, '/account/appointments', {
      worksTheBook: true,
      readsAnalytics: true,
    });

    expect(litOf(fixture.nativeElement)).toEqual([false, false, true]);
  });

  it('carries the count «Анализи» opens with, in the tab’s name too', async () => {
    const fixture = await render(AppTab.Schedule, '/staff/schedule', {
      worksTheBook: true,
      readsAnalytics: true,
    });
    const host: HTMLElement = fixture.nativeElement;
    const analytics = () => host.querySelector('[data-testid="tab-analytics"]');
    const count = () => host.querySelector('[data-testid="ui-tab-count"]');
    expect(count()).toBeNull();
    expect(analytics()?.hasAttribute('aria-label')).toBe(false);

    TestBed.inject(AppTabs).reportAnalyticsPending(2);
    fixture.detectChanges();

    expect(count()?.textContent?.trim()).toBe('2');
    expect(count()?.getAttribute('aria-hidden')).toBe('true');
    expect(analytics()?.getAttribute('aria-label')).toBe(
      'Анализи, 2 за решаване',
    );
    // The other tabs carry none.
    expect(host.querySelectorAll('.ui-badge[data-corner]')).toHaveLength(1);
  });

  it('goes back to the top when the tab you are on is tapped, and only then', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      // jsdom scrolls nothing.
    });
    try {
      const fixture = await render(AppTab.Home, '/account');
      const [home, visits] = tabsOf(fixture.nativeElement);

      visits?.click();
      expect(scrollTo).not.toHaveBeenCalled();
      home?.click();
      expect(scrollTo).toHaveBeenCalledTimes(1);
    } finally {
      scrollTo.mockRestore();
    }
  });
});
