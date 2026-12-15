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
import { firstValueFrom, of } from 'rxjs';
import { BookingLifecycle } from '@core/components';
import { Callables } from '@core/ports';
import { ANALYTICS_FIXTURE_BARBERS, at, sequentialIds } from '@core/testing';
import { appRoutes } from '@creativo/features/app/routes';
import { CATALOG } from '@showcase/catalog/catalog';
import { appRoutes as showcaseRoutes } from '../app.routes';
import { frameWorld } from './frame/frame.config';
import { type FrameShop, openFrameShop } from './frame/frame-shop';
import { JOURNEYS, actsUpTo, journeyPath } from './journeys';
import { SCREENS, screenOf, screenPath } from './screens';
import { DataState, FrameSettings, Persona } from './world/frame-settings';
import { SHOP_ACTS, type ShopAct, actsNamed } from './world/shop-acts';
import { SHOP_SERVER } from './world/shop-server';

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

/** A phone's shop, as the frame opens it: the acts before it replayed, its saves kept to itself. */
function shopFor(
  persona: Persona,
  data: DataState,
  before: readonly ShopAct[] = [],
): Promise<FrameShop> {
  return openFrameShop(
    { ...FrameSettings.DEFAULT, persona, data },
    {
      before,
      ids: { nextId: sequentialIds('spec-call-operation') },
      journal: null,
    },
  );
}

/** The router of the app over the world of `settings`, as the frame boots it. */
async function boot(
  url: string,
  persona: Persona,
  data: DataState,
  before: readonly ShopAct[] = [],
): Promise<{ landed: string; harness: RouterTestingHarness }> {
  const settings = { ...FrameSettings.DEFAULT, persona, data };
  const shop = await shopFor(persona, data, before);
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
      ...frameWorld(settings, shop),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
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
            screen.url,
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
          const { landed, harness } = await boot(screen.url, persona, data);
          expect(landed.split('?')[0]).toBe(screen.url);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );
    },
  );
});

describe('the shop keeps what the app saves', () => {
  const book = SHOP_ACTS['petar-books-a-fade'];

  it('says why of every callable it does not perform', () => {
    expect(
      Object.entries(SHOP_SERVER)
        .filter(
          ([, entry]) =>
            typeof entry !== 'function' && entry.notKept.trim() === '',
        )
        .map(([callable]) => callable),
    ).toEqual([]);
  });

  it('books through the server, and the next read has the visit, its chair taken', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn);
    const ticks: number[] = [];
    shop.changes.subscribe((tick) => ticks.push(tick));
    if (book.callable !== Callables.CommitBooking) throw new Error('a book');

    const answer = await shop.call(book.callable, book.input);

    expect(answer.ok).toBe(true);
    const visit = shop.tables.visits.find(
      (entry) => entry.id === 'journey-petar-books-a-fade',
    );
    expect(visit?.localDate).toBe('2026-09-29');
    expect(visit?.contactName).toBe('Petar Ivanov');
    expect(visit?.startMinutes).toBe(at(15));
    expect(visit !== undefined && BookingLifecycle.isLive(visit)).toBe(true);
    const busy = shop.tables.busyDays.find(
      (day) =>
        day.barberId === ANALYTICS_FIXTURE_BARBERS.ivan &&
        day.localDate === visit?.localDate,
    );
    expect(busy?.blocks.some((block) => block.startMinutes === at(15))).toBe(
      true,
    );
    expect(ticks).toEqual([0, 1]);
    shop.close();
  });

  it('refuses the same chair twice and writes nothing', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn, [book]);
    if (book.callable !== Callables.CommitBooking) throw new Error('a book');
    const before = new Map(shop.store);

    const answer = await shop.call(book.callable, {
      ...book.input,
      attemptId: 'journey-petar-books-again' as typeof book.input.attemptId,
    });

    expect(answer.ok).toBe(false);
    expect(new Map(shop.store)).toEqual(before);
    shop.close();
  });

  it('frees the chair when the client cancels', async () => {
    const shop = await shopFor(
      Persona.Barber,
      DataState.LivedIn,
      actsNamed(['petar-books-a-fade', 'petar-cancels-the-fade']),
    );
    const visit = shop.tables.visits.find(
      (entry) => entry.id === 'journey-petar-books-a-fade',
    );
    expect(visit !== undefined && BookingLifecycle.isLive(visit)).toBe(false);
    const tuesday = shop.tables.busyDays.find(
      (day) =>
        day.barberId === ANALYTICS_FIXTURE_BARBERS.ivan &&
        day.localDate === visit?.localDate,
    );
    expect(
      tuesday?.blocks.some((block) => block.startMinutes === at(15)) ?? false,
    ).toBe(false);
  });

  it('replays an act sent through JSON as the act itself', async () => {
    const acts = actsNamed(['petar-books-a-fade', 'petar-cancels-the-fade']);
    const direct = await shopFor(Persona.Barber, DataState.LivedIn, acts);
    const parsed = await shopFor(
      Persona.Barber,
      DataState.LivedIn,
      JSON.parse(JSON.stringify(acts)) as ShopAct[],
    );
    expect(parsed.refused).toEqual([]);
    expect([...parsed.store]).toEqual([...direct.store]);
  });

  it('reads the profile a save changed', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn);
    const answer = await shop.call(Callables.UpdateProfile, {
      firstName: 'Pétar',
      lastName: null,
      birthDate: null,
    });
    expect(answer.ok).toBe(true);
    expect(
      shop.tables.users.find((user) => user.id === 'u-petar')?.firstName,
    ).toBe('Pétar');
    expect(await firstValueFrom(shop.changes)).toBe(1);
  });
});

describe('the app’s journeys', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('names screens and acts that exist, each journey once', () => {
    const slugs = JOURNEYS.map((journey) => journey.slug);
    expect(slugs.filter((slug, at) => slugs.indexOf(slug) !== at)).toEqual([]);
    expect(
      JOURNEYS.flatMap((journey) =>
        journey.steps
          .filter(
            (step) =>
              screenOf(step.screen) === null ||
              step.acts.some((name) => !(name in SHOP_ACTS)),
          )
          .map(() => journey.slug),
      ),
    ).toEqual([]);
  });

  it('lists every journey in the catalogue, each with its showcase route', () => {
    const listed = (
      CATALOG.find((group) => group.id === 'screens')?.entries ?? []
    ).map((entry) => entry.path);
    const routed = showcaseRoutes.map((route) => `/${route.path ?? ''}`);
    expect(
      JOURNEYS.map((journey) => journeyPath(journey.slug)).filter(
        (path) => !listed.includes(path) || !routed.includes(path),
      ),
    ).toEqual([]);
  });

  describe.each(JOURNEYS.map((journey) => [journey.slug, journey] as const))(
    '%s',
    (_slug, journey) => {
      it('lands every act on the shop the steps before it left', async () => {
        const shop = await shopFor(
          Persona.Visitor,
          DataState.LivedIn,
          actsNamed(actsUpTo(journey, journey.steps.length - 1)),
        );
        expect(
          shop.refused.map(({ act, error }) => ({
            act: act.operationId,
            error: error.serverErrorCode ?? error.errorCode,
          })),
        ).toEqual([]);
      });

      it.each(
        journey.steps.map((step, index) => [index + 1, step, index] as const),
      )(
        'opens step %i for its person',
        async (_n, step, index) => {
          const screen = screenOf(step.screen);
          if (screen === null) throw new Error(`no screen ${step.screen}`);
          const url = step.url ?? screen.url;
          const { landed, harness } = await boot(
            url,
            step.persona,
            DataState.LivedIn,
            actsNamed(actsUpTo(journey, index)),
          );
          expect(landed.split('?')[0]).toBe(url.split('?')[0]);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );
    },
  );
});
