import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import {
  CATALOG_PORTS,
  MEDIA_RESOLVE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import type { MediaRef } from '@creativo/domains/contracts/components';
import type { CatalogReadPorts } from '@creativo/domains/catalog/ports';
import type {
  MediaResolvePorts,
  MediaVariant,
} from '@creativo/domains/contracts/ports';
import type { Barber } from '@creativo/domains/team/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  BarberId,
  LocationId,
  MediaRefId,
  Result,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  MediaError,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import {
  barberFixture,
  locationFixture,
  serviceFixture,
  FIXTURE_TERMS,
} from '@creativo/domains/booking/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import {
  CatalogContentService,
  DEFAULT_MEDIA_RETRY_POLICY,
} from '@creativo/features/shared/catalog';
import { LanguageService } from '@creativo/features/shared/shell';
import { LandingContentService } from './landing-content.service';

/** The Storage objects the fixtures point at — what the media reader is asked for. */
const cover = { path: 'services/fade.jpg', width: 1200 } as const;
const avatar = { path: 'barbers/ivan.jpg', width: 1200 } as const;

const fade: Service = serviceFixture({
  id: ServiceId.of('svc-fade'),
  name: { en: 'Skin fade', bg: 'Фейд' },
  sortOrder: 1,
  coverMediaId: MediaRefId.of('media-fade'),
  coverMediaPath: cover.path,
  coverMediaWidth: cover.width,
  coverMediaHeight: 1500,
  // Performed by the listed Ivan below — a public catalogue keeps only
  // listed performers' offerings (team onboarding D3).
  offerings: [
    { barberId: BarberId.of('ivan'), overrides: [], ...FIXTURE_TERMS },
  ],
});

const ivan: Barber = barberFixture({
  id: BarberId.of('ivan'),
  sortOrder: 1,
  avatarMediaId: MediaRefId.of('media-barber-ivan'),
  avatarMediaPath: avatar.path,
  avatarMediaWidth: avatar.width,
  avatarMediaHeight: 1500,
});

const urlOf = (ref: { readonly path: string }) =>
  `https://cdn.test/${ref.path}`;

/** What one resolve answers: a URL, a transient failure, or a permanent one. */
type Step = 'ok' | 'transient' | 'reject' | 'missing' | 'forbidden';

/** What one resolve answers, as the media port types it. */
type MediaAnswer = Result<readonly MediaVariant[], MediaError>;

/** The media port playing a script per path (the last step repeats), counting every call. */
type ScriptedMedia = MediaResolvePorts & {
  readonly calls: readonly string[];
  callsFor(ref: { readonly path: string }): number;
};

function scriptedMedia(
  script: Readonly<Record<string, Step[]>>,
): ScriptedMedia {
  const calls: string[] = [];
  const callsFor = (ref: { readonly path: string }): number =>
    calls.filter((path) => path === ref.path).length;
  return {
    calls,
    callsFor,
    resolveMedia: (ref: MediaRef): Promise<MediaAnswer> => {
      const path = ref.mediaPath;
      calls.push(path);
      const steps = script[path] ?? ['ok'];
      const step =
        steps[Math.min(callsFor({ path }), steps.length) - 1] ?? 'ok';
      switch (step) {
        case 'ok':
          return Promise.resolve(
            Result.ok([{ width: ref.mediaWidth, url: urlOf({ path }) }]),
          );
        case 'transient':
          return Promise.resolve(Result.err(MediaError.transient(path)));
        case 'reject':
          return Promise.reject(new Error('network'));
        case 'missing':
          return Promise.resolve(Result.err(MediaError.notFound(path)));
        case 'forbidden':
          return Promise.resolve(Result.err(MediaError.forbidden(path)));
      }
    },
  };
}

/** The longest wait the default policy can pick after `failures` failures. */
const longestBackoff = (failures: number) =>
  Math.min(30_000, 2_000 * 4 ** (failures - 1));

describe('LandingContentService — media', () => {
  let services: BehaviorSubject<Result<readonly Service[], RepositoryError>>;
  /** How many times the services were subscribed to, across every surface. */
  let catalogueReads: number;

  beforeEach(() => {
    catalogueReads = 0;
    vi.useFakeTimers();
    services = new BehaviorSubject<Result<readonly Service[], RepositoryError>>(
      Result.ok([fade]),
    );
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  function setUp(reader: MediaResolvePorts): LandingContentService {
    TestBed.configureTestingModule({
      providers: [
        { provide: LanguageService, useValue: { activeLang: signal('bg') } },
        {
          // The double, its services stream wrapped: re-emitted by the
          // spec, and every subscription counted.
          provide: CATALOG_PORTS,
          useValue: {
            ...memoryCatalogReadPorts({ barbers: [ivan] }),
            observeServices: () => {
              catalogueReads++;
              return services.asObservable();
            },
          } satisfies CatalogReadPorts,
        },
        { provide: MEDIA_RESOLVE_PORTS, useValue: reader },
      ],
    });
    const content = TestBed.inject(LandingContentService);
    TestBed.tick();
    return content;
  }

  /** The catalogue re-emits the same snapshot (a live query does, often). */
  function reEmit(): void {
    services.next(Result.ok([fade]));
    TestBed.tick();
  }

  const coverSrc = (content: LandingContentService) =>
    content.allServices()[0]?.coverSrc;
  const avatarSrc = (content: LandingContentService) =>
    content.barbers()[0]?.avatarSrc;

  it('resolves each cover and avatar once and maps them into the view models', async () => {
    const reader = scriptedMedia({});
    const content = setUp(reader);
    await vi.advanceTimersByTimeAsync(0);

    expect(coverSrc(content)).toBe(urlOf(cover));
    expect(content.singleServices()[0]?.coverSrc).toBe(urlOf(cover));
    expect(avatarSrc(content)).toBe(urlOf(avatar));

    reEmit();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reader.calls).toEqual([cover.path, avatar.path]);
  });

  it.each<Step>(['transient', 'reject'])(
    'recovers a cover whose first resolve failed (%s), without a request per re-emit',
    async (firstStep) => {
      const reader = scriptedMedia({
        [cover.path]: [firstStep, 'ok'],
        [avatar.path]: [firstStep, 'ok'],
      });
      const content = setUp(reader);
      await vi.advanceTimersByTimeAsync(0);
      expect(coverSrc(content)).toBeUndefined();
      expect(avatarSrc(content)).toBe('');
      // No URL yet is not "no portrait": Ivan's is stored, so his team
      // disc keeps its canvas instead of the person placeholder.
      expect(content.barbers()[0]?.hasAvatar).toBe(true);

      // The catalogue re-emits while the retry waits: nothing new is asked.
      reEmit();
      await vi.advanceTimersByTimeAsync(0);
      expect(reader.callsFor(cover)).toBe(1);

      await vi.advanceTimersByTimeAsync(longestBackoff(1));
      expect(reader.callsFor(cover)).toBe(2);
      expect(coverSrc(content)).toBe(urlOf(cover));
      expect(avatarSrc(content)).toBe(urlOf(avatar));
    },
  );

  it('gives a failure that never clears a bounded number of attempts', async () => {
    const reader = scriptedMedia({ [cover.path]: ['transient'] });
    const content = setUp(reader);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    reEmit();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(reader.callsFor(cover)).toBe(DEFAULT_MEDIA_RETRY_POLICY.maxAttempts);
    expect(coverSrc(content)).toBeUndefined();
  });

  it.each<Step>(['missing', 'forbidden'])(
    'asks once about a %s object and leaves it on its placeholder',
    async (step) => {
      const reader = scriptedMedia({
        [cover.path]: [step],
        [avatar.path]: [step],
      });
      const content = setUp(reader);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      reEmit();
      await vi.advanceTimersByTimeAsync(10 * 60_000);

      expect(reader.callsFor(cover)).toBe(1);
      expect(reader.callsFor(avatar)).toBe(1);
      expect(coverSrc(content)).toBeUndefined();
      expect(avatarSrc(content)).toBe('');
    },
  );

  it('shares the session’s one catalogue read and media cache with /book', async () => {
    // A visitor lands, then books: the landing's grid and the booking
    // flow's (`CatalogContentService`) must not resolve a cover twice, nor
    // ask twice about one that is missing.
    const reader = scriptedMedia({ [avatar.path]: ['missing'] });
    const landing = setUp(reader);
    await vi.advanceTimersByTimeAsync(0);
    const booking = TestBed.inject(CatalogContentService);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(booking.serviceVms()[0]?.coverSrc).toBe(urlOf(cover));
    expect(booking.coverUrl(ServiceId.of('svc-fade'))).toBe(urlOf(cover));
    expect(coverSrc(landing)).toBe(urlOf(cover));
    expect(reader.callsFor(cover)).toBe(1);
    expect(reader.callsFor(avatar)).toBe(1);
    expect(catalogueReads).toBe(1);
    // The very view models, not a second mapping of the same data.
    expect(landing.allServices()).toBe(booking.serviceVms());
    expect(landing.barbers()).toBe(booking.barberVms());
  });

  it('stops retrying when its injector is destroyed', async () => {
    const reader = scriptedMedia({ [cover.path]: ['transient'] });
    setUp(reader);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(reader.callsFor(cover)).toBe(1);
  });
});

/**
 * What the page draws: a section of the shop's own only with something
 * stored for it, and only once its read has answered.
 */
describe('LandingContentService — what is drawn', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setUp(catalog: CatalogReadPorts): LandingContentService {
    TestBed.configureTestingModule({
      providers: [
        { provide: LanguageService, useValue: { activeLang: signal('bg') } },
        { provide: CATALOG_PORTS, useValue: catalog },
        {
          provide: MEDIA_RESOLVE_PORTS,
          useValue: scriptedMedia({}),
        },
      ],
    });
    return TestBed.inject(LandingContentService);
  }

  it('draws nothing of the shop’s own for a fresh project — and no work strip without the shop’s own photos', () => {
    const landing = setUp(memoryCatalogReadPorts());

    expect(landing.showsWork).toBe(false);
    expect(landing.showsServices()).toBe(false);
    expect(landing.showsTeam()).toBe(false);
    expect(landing.showsShops()).toBe(false);
    expect(landing.flagship()).toBeNull();
  });

  it('draws the team, the shelf and the shops once each is stored, the flagship the first shop by sortOrder', () => {
    const second = locationFixture({
      id: LocationId.of('loc-second'),
      sortOrder: 2,
    });
    const first = locationFixture({ sortOrder: 1 });
    const landing = setUp(
      memoryCatalogReadPorts({
        barbers: [ivan],
        services: [fade],
        locations: [second, first],
      }),
    );

    expect(landing.showsTeam()).toBe(true);
    expect(landing.showsServices()).toBe(true);
    expect(landing.showsShops()).toBe(true);
    expect(landing.flagship()?.id).toBe(first.id);
  });

  it('names the public barbers with no portrait stored', () => {
    const niko = barberFixture({ id: BarberId.of('niko'), sortOrder: 2 });
    const landing = setUp(memoryCatalogReadPorts({ barbers: [ivan, niko] }));

    expect(
      landing.barbers().filter((barber) => !barber.hasAvatar),
    ).toMatchObject([{ id: niko.id }]);
  });

  it('keeps the shelf hidden while only barbers off the public list perform its services', () => {
    const landing = setUp(memoryCatalogReadPorts({ services: [fade] }));

    expect(landing.showsTeam()).toBe(false);
    expect(landing.showsServices()).toBe(false);
  });
});
