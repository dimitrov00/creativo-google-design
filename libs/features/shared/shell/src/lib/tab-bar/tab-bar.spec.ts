import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
import { Role } from '@core/components';
import { UserId } from '@core/primitives';
import { principalFixture } from '@core/testing';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/client/account-state';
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

/*
 * THE INSET IS THE BAR'S TOP EDGE (≙ the safe area a `TabView`'s bar adds
 * to its pages). The app's `--cr-tab-bar-inset` (apps/web/src/styles.css)
 * is what pages pad their end by and what the toast's clearance is cut
 * from, so it must be the bar's own height over the floor this host stands
 * it on — with no home indicator and with one. A flat 4.5rem plus the safe
 * area counted the compact floor where the safe area replaces it: 2px high
 * without one, 10px with a 34px one. Read from the three sheets, so a change
 * to the bar's figures fails here until the inset follows.
 */
describe('the app’s tab bar inset', () => {
  const ROOT = resolve(__dirname, '../../../../../../..');
  const sheet = (path: string) =>
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed paths to the repo's own sheets.
    readFileSync(resolve(ROOT, path), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
  /** The body of the first rule whose selector is exactly `selector`. */
  const rule = (css: string, selector: string): string => {
    const at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no rule ${selector}`);
    const open = css.indexOf('{', at);
    return css.slice(open + 1, css.indexOf('}', open));
  };
  /** The value of the first `property:` declared in `css`. */
  const declared = (css: string, property: string): string => {
    const at = css
      .split(/[;{}]/)
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${property}:`));
    if (at === undefined) throw new Error(`no ${property}`);
    return at.slice(property.length + 1).trim();
  };

  it('is the bar’s height over the floor the shell stands it on', () => {
    const bar = sheet('libs/ui/controls/src/lib/tab-bar/tab-bar.css');
    const capsule = rule(bar, '.ui-tab-bar');
    const tab = declared(rule(bar, '.ui-tab-bar__tab'), 'min-block-size');
    const padding = declared(capsule, '--ui-tab-bar-inset');
    expect(declared(capsule, 'padding')).toBe('var(--ui-tab-bar-inset)');
    const hairline = /^(\d+px) solid /.exec(declared(capsule, 'border'))?.[1];
    expect(hairline).toBeDefined();

    const host = sheet(
      'libs/features/shared/shell/src/lib/tab-bar/tab-bar.css',
    );
    const floor = declared(
      host.slice(host.indexOf('@media (max-width: 760px)')),
      'inset-block-end',
    );

    const app = sheet('apps/web/src/styles.css');
    const tabs = app.slice(app.indexOf(':root:has(cr-tab-bar) {'));
    expect(declared(tabs, '--cr-tab-bar-inset')).toBe(
      `calc(${tab} + 2 * ${padding} + 2 * ${hairline} + ${floor})`,
    );
    // The toast stands on the safe-area strip itself (toast.css), so its
    // clearance is the inset without it: the bar's height and its floor
    // above the strip, the same distance under the bar on every phone.
    expect(declared(tabs, '--ui-toast-clearance')).toBe(
      'max(0px, var(--cr-tab-bar-inset, 0px) - env(safe-area-inset-bottom, 0px))',
    );
  });
});
