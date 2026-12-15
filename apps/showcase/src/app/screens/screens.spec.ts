import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Route,
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  type Translation,
  type TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { appRoutes } from '@creativo/features/app/routes';
import { CATALOG } from '@showcase/catalog/catalog';
import { appRoutes as showcaseRoutes } from '../app.routes';
import { frameWorld } from './frame/frame.config';
import { SCREENS, type Screen, screenPath } from './screens';
import { DataState, FrameSettings, type Persona } from './world/frame-settings';

/**
 * EVERY PAGE OF THE APP HAS ITS SCREEN — the app's pages held to the
 * showcase the way its elements are (`pnpm ui:index:check`). A route that
 * loads a page owes a row in `screens.ts`; the row must still name a
 * route, open for every person it lists, and stand in the catalogue.
 */

/** The app's routes that load a page: not a redirect, not the `admin` door. The `**` catch-all is one: the not-found page. */
const PAGE_ROUTES: readonly Route[] = appRoutes.filter(
  (route) => route.loadComponent !== undefined || route.component !== undefined,
);

const pathsOf = (routes: readonly Route[]) =>
  routes.map((route) => route.path ?? '');

/**
 * Whether `url` is an address of the route `path` (`staff/analytics/:card`).
 * The catch-all `**` owns only an address no other page route answers, so
 * its sample cannot quietly be a real page's.
 */
function opens(path: string, url: string): boolean {
  if (path === '**') {
    return PAGE_ROUTES.every(
      (route) => route.path === '**' || !opens(route.path ?? '', url),
    );
  }
  const wanted = path === '' ? [] : path.split('/');
  const given = url.split('?')[0]?.split('/').filter(Boolean) ?? [];
  return (
    wanted.length === given.length &&
    wanted.every(
      (segment, at) => segment.startsWith(':') || segment === given[at],
    )
  );
}

/** Words are not under test here: every key reads as itself. */
@Injectable()
class NoWords implements TranslocoLoader {
  getTranslation(): ReturnType<TranslocoLoader['getTranslation']> {
    return of({} as Translation);
  }
}

/** The router of the app over the world of `settings`, as the frame boots it. */
async function boot(
  screen: Screen,
  persona: Persona,
  data: DataState,
): Promise<{ landed: string; harness: RouterTestingHarness }> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(appRoutes, withComponentInputBinding()),
      ...provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: NoWords,
      }),
      ...frameWorld({ ...FrameSettings.DEFAULT, persona, data }),
    ],
  });
  const harness = await RouterTestingHarness.create(screen.url);
  return { landed: TestBed.inject(Router).url, harness };
}

describe('the app’s screens', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('gives every page of the app a screen', () => {
    expect(
      pathsOf(PAGE_ROUTES).filter(
        (path) => !SCREENS.some((screen) => screen.route === path),
      ),
    ).toEqual([]);
  });

  it('names only routes that load a page, each once', () => {
    const routes = pathsOf(PAGE_ROUTES);
    expect(
      SCREENS.filter((screen) => !routes.includes(screen.route)).map(
        (screen) => screen.slug,
      ),
    ).toEqual([]);
    const named = SCREENS.map((screen) => screen.route);
    expect(named.filter((route, at) => named.indexOf(route) !== at)).toEqual(
      [],
    );
    const slugs = SCREENS.map((screen) => screen.slug);
    expect(slugs.filter((slug, at) => slugs.indexOf(slug) !== at)).toEqual([]);
  });

  it('opens each screen at an address of its own route, for someone, in some state', () => {
    expect(
      SCREENS.filter(
        (screen) =>
          !opens(screen.route, screen.url) ||
          screen.personas.length === 0 ||
          screen.data.length === 0,
      ).map((screen) => screen.slug),
    ).toEqual([]);
  });

  it('lists every screen in the catalogue, each with its showcase route', () => {
    const listed = (
      CATALOG.find((group) => group.id === 'screens')?.entries ?? []
    ).map((entry) => entry.path);
    const routed = showcaseRoutes.map((route) => `/${route.path ?? ''}`);
    expect(
      SCREENS.map((screen) => screenPath(screen.slug)).filter(
        (path) => !listed.includes(path) || !routed.includes(path),
      ),
    ).toEqual([]);
  });

  /*
   * Each screen as every person it lists: the route's real guards let
   * them through (a person the gates refuse would land somewhere else),
   * and the page renders over the lived-in shop without an error.
   */
  describe.each(SCREENS.map((screen) => [screen.slug, screen] as const))(
    '%s',
    (_slug, screen) => {
      it.each(screen.personas.map((persona) => [persona]))(
        'opens for %s',
        async (persona) => {
          const { landed, harness } = await boot(
            screen,
            persona,
            screen.data[0] ?? DataState.LivedIn,
          );
          expect(landed.split('?')[0]).toBe(screen.url);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );

      it.each(screen.data.slice(1).map((data) => [data]))(
        'draws the %s shop',
        async (data) => {
          const persona = screen.personas[0];
          if (persona === undefined) throw new Error('a screen for nobody');
          const { landed, harness } = await boot(screen, persona, data);
          expect(landed.split('?')[0]).toBe(screen.url);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );
    },
  );
});
