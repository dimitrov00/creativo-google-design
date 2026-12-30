import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injectable, type Provider, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import {
  type Translation,
  type TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { NEVER, type Observable, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CATALOG_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  LOCATION_LOAD_PORTS,
  READ_AS_SESSION_PORTS,
  STREAK_DEFINITION_PORTS,
  STREAK_PUBLISH_PORTS,
} from '@creativo/infrastructure/ports';
import { provideFlags } from '@creativo/infrastructure/ports/providers';
import { Role } from '@creativo/domains/identity/components';
import {
  impersonationSessionFixture,
  principalFixture,
} from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import { LoadState } from '@creativo/shared/view-state';
import { ClientStats } from '@creativo/domains/customers/components';
import { CompositionKind } from '@creativo/domains/catalog/components';
import {
  PolicyPassStamp,
  type ReadAsClaims,
} from '@creativo/domains/governance/components';
import {
  CompanionAction,
  CompanionMode,
  CompanionStyle,
  StreakInterval,
  StreakIntervalRule,
  StreakQualifierRule,
  StreakRule,
  StreakTransition,
} from '@creativo/domains/loyalty/components';
import type {
  StreakDefinitionPorts,
  StreakPublishGatewayPorts,
} from '@creativo/domains/loyalty/ports';
import type { ClientStatsRecord } from '@creativo/domains/customers/entities';
import type {
  Service,
  ServiceCategory,
} from '@creativo/domains/catalog/entities';
import {
  AppointmentId,
  CustomerId,
  LocalDate,
  type MinuteOfDay,
  PublishRequestId,
  Result,
  ServiceCategoryId,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { StreakPublishError } from '@creativo/domains/loyalty/errors';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  minute,
  textFixture,
  unwrapOk,
  utcMs,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import {
  type StreakWorld,
  memoryStreakDefinitionPorts,
  memoryStreakPublishGatewayPorts,
  memoryStreakWorld,
  streakDefinitionFixture,
  streakDefinitionVersionFixture,
} from '@creativo/domains/loyalty/testing';
import {
  locationFixture,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import {
  memoryClientStatsReadPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { AdminRhythmStore } from '../admin-rhythm.store';
import {
  type RhythmRecorder,
  rhythmRecorder,
} from '../testing/rhythm-recorder';
import { AdminRhythm } from './admin-rhythm';

// ── The app's own words ──────────────────────────────────────────────────

function catalogue(lang: 'bg' | 'en'): Translation {
  return JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
      ),
      'utf8',
    ),
  ) as Translation;
}

@Injectable()
class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(catalogue(lang === 'en' ? 'en' : 'bg'));
  }
}

// ── The shop ─────────────────────────────────────────────────────────────

/** Monday 28 September 2026, 12:40 in Sofia. */
const NOW = '2026-09-28T12:40:00';
const TODAY = '2026-09-28';

/** A visit on the shop's wall clock — the day and minute the statistics hold (Law 7.3). */
interface Reading {
  readonly localDate: LocalDate;
  readonly startMinutes: MinuteOfDay;
}

/** Noon in Sofia, that many days before today, as the statistics hold a visit. */
function daysAgo(days: number): Reading {
  return {
    localDate: LocalDate.addDays(unwrapOk(LocalDate.parse(TODAY)), -days),
    startMinutes: minute(12 * 60),
  };
}

/** A client's statistics as stored: `clientStats/{customerId}`, the flat body (Law 5). */
function statsOf(id: string, visits: readonly Reading[]): ClientStatsRecord {
  const customerId = CustomerId.of(id);
  const first = visits[0] ?? null;
  return {
    ...ClientStats.empty(),
    lifetimeVisitsCompleted: visits.length,
    last365VisitsCompleted: visits.map((visit, index) => ({
      appointmentId: AppointmentId.of(`appt-${id}-${index}`),
      localDate: visit.localDate,
      startMinutes: visit.startMinutes,
      startUtcMs: FIXTURE_NOW_UTC_MS,
    })),
    firstVisitLocalDate: first?.localDate ?? null,
    firstVisitStartMinutes: first?.startMinutes ?? null,
    id: customerId,
    customerId,
    version: 1,
    updatedAtUtcMs: utcMs(`${TODAY}T06:00:00+00:00`),
    ...PolicyPassStamp.NONE,
  };
}

function shop(): ClientStatsRecord[] {
  return [
    statsOf('steady', [daysAgo(94), daysAgo(66), daysAgo(38), daysAgo(10)]),
    statsOf('six-weeks', [daysAgo(82), daysAgo(40)]),
    statsOf('late', [daysAgo(120), daysAgo(60)]),
    statsOf('gone', [daysAgo(200)]),
  ];
}

const SERVICES: readonly Service[] = [
  serviceFixture({
    id: ServiceId.of('fade'),
    name: textFixture('Skin fade', 'Фейд'),
    description: textFixture('Skin fade', 'Фейд'),
    categoryId: ServiceCategoryId.of('hair'),
    ...termsFixture(2800, 30),
    offerings: [],
    locationIds: [],
    compositionKind: CompositionKind.Single,
    sortOrder: 0,
  }),
];
const CATEGORIES: readonly ServiceCategory[] = [
  {
    id: ServiceCategoryId.of('hair'),
    name: textFixture('Hair', 'Коса'),
    sortOrder: 0,
  },
];

// ── The rig ──────────────────────────────────────────────────────────────

/** The rule's two bundles over one world, recorded; `gateway` publishes as somebody else. */
type Rules = RhythmRecorder & { readonly gateway: StreakPublishGatewayPorts };

/** The head stream and the gateway over the real publish pipeline (the server's clock on the fixtures' day). */
function rulesOver(world: StreakWorld): Rules {
  const gateway = memoryStreakPublishGatewayPorts(world);
  return Object.assign(
    rhythmRecorder(memoryStreakDefinitionPorts(world), gateway),
    { gateway },
  );
}

/** The fixtures' rule, with the history the seed gives it. */
const seeded = (): Rules =>
  rulesOver(
    memoryStreakWorld({
      heads: [streakDefinitionFixture()],
      versions: [
        {
          streakId: StreakRule.DEFAULT_DEFINITION_ID,
          version: streakDefinitionVersionFixture(),
        },
      ],
    }),
  );

/** A shop that has published no rule yet. */
const unpublished = (): Rules => rulesOver(memoryStreakWorld());

interface RigOptions {
  readonly providers?: readonly Provider[];
  readonly rules?: Rules;
  /** What is bound to both rule tokens in place of `rules`. */
  readonly port?: StreakDefinitionPorts & StreakPublishGatewayPorts;
  readonly flags?: Readonly<Record<string, boolean>>;
  readonly catalog?: boolean;
}

async function rig(options: RigOptions = {}) {
  let issued = 0;
  const rulePorts = options.port ?? (options.rules ?? seeded()).ports;
  TestBed.configureTestingModule({
    imports: [AdminRhythm],
    providers: [
      provideRouter([]),
      provideFlags(options.flags ?? { 'loyalty.streaks': true }),
      ...(options.providers ?? []),
      ...provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          fallbackLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: CatalogueLoader,
      }),
      {
        provide: CLOCK_PORTS,
        useValue: {
          nowUtcMs: () =>
            unwrapOk(ZonedTimeSystem.parseIsoIn(NOW, FIXTURE_TIME_ZONE)),
        },
      },
      {
        provide: ID_PORTS,
        useValue: {
          nextId: () => `request-${String((issued += 1)).padStart(6, '0')}`,
        },
      },
      // The shop's zone: the default location's, the fixture centre shop's.
      {
        provide: LOCATION_LOAD_PORTS,
        useValue: memoryLocationLoadPorts(
          memoryProgramsWorld({ locations: [locationFixture()] }),
        ),
      },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
      {
        provide: STREAK_DEFINITION_PORTS,
        useValue: rulePorts,
      },
      {
        provide: STREAK_PUBLISH_PORTS,
        useValue: rulePorts,
      },
      {
        provide: CLIENT_STATS_READ_PORTS,
        useValue: memoryClientStatsReadPorts({ stats: shop() }),
      },
      ...(options.catalog === false
        ? []
        : [
            {
              provide: CATALOG_PORTS,
              useValue: memoryCatalogReadPorts({
                services: SERVICES,
                categories: CATEGORIES,
              }),
            },
          ]),
    ],
  });
  const fixture = TestBed.createComponent(AdminRhythm);
  await settle(fixture);
  const store = fixture.debugElement.injector.get(AdminRhythmStore);
  return { fixture, store, host: fixture.nativeElement as HTMLElement };
}

/** Lets every pending read answer and the view follow (real timers). */
async function settle(fixture: ComponentFixture<unknown>, rounds = 12) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((done) => setTimeout(done, 0));
    fixture.detectChanges();
  }
  await fixture.whenStable();
  fixture.detectChanges();
}

/** Waits for the preview's pause (600 ms) and whatever follows it. */
async function wait(fixture: ComponentFixture<unknown>, ms: number) {
  await new Promise((done) => setTimeout(done, ms));
  await settle(fixture, 3);
}

const byId = (host: HTMLElement, id: string) =>
  host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const text = (host: HTMLElement, id: string) =>
  byId(host, id)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

function click(host: HTMLElement, id: string): void {
  const el = byId(host, id);
  if (el === null) throw new Error(`no element ${id}`);
  el.click();
}

/** Moves a ruler: the native range under the drawn one. */
function slide(host: HTMLElement, id: string, value: number): void {
  const input = byId(host, id) as HTMLInputElement | null;
  if (input === null) throw new Error(`no ruler ${id}`);
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Types a figure into a unit field and leaves it. */
function type(host: HTMLElement, id: string, value: string): void {
  const input = byId(host, id) as HTMLInputElement | null;
  if (input === null) throw new Error(`no field ${id}`);
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const alertActions = () =>
  [...document.querySelectorAll<HTMLElement>('.ui-alert__action')].map((a) =>
    a.textContent?.trim(),
  );

const alertOpen = () =>
  document.querySelector('.ui-alert__dialog[open]') !== null;

afterEach(() => {
  TestBed.resetTestingModule();
});

// ── The page at rest ─────────────────────────────────────────────────────

describe('«Ритъм», at rest', () => {
  it('names itself once, and prints the rule in force as the client card does', async () => {
    const { host } = await rig();
    expect(host.querySelectorAll('h1')).toHaveLength(1);
    expect(text(host, 'admin-rhythm-title')).toBe('Ритъм');
    expect(text(host, 'admin-rhythm-lede')).toBe(
      'Кога едно посещение пази ритъма на клиента.',
    );
    expect(text(host, 'admin-rhythm-sentence')).toBe(
      'Посещение на всеки 6 седмици пази ритъма.',
    );
    // The digest, not the rule's clauses: grace · protections · excuses.
    expect(text(host, 'admin-rhythm-digest')).toBe(
      'гратис 7 дни · защити до 2 в запас · извинения 3 от 4',
    );
    expect(byId(host, 'admin-rhythm-details')).toBeNull();
    expect(text(host, 'admin-rhythm-in-force')).toMatch(/^В сила от /);
    expect(byId(host, 'admin-rhythm-sample')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-empty')).toBeNull();
    expect(byId(host, 'admin-rhythm-flag-off')).toBeNull();
  });

  it('draws the sample run as an illustration: a captioned figure, the track’s sentence, no count of its own', async () => {
    const { host } = await rig();
    const figure = byId(host, 'admin-rhythm-sample')?.closest('figure');
    expect(figure).not.toBeNull();
    expect(figure?.firstElementChild?.tagName).toBe('FIGCAPTION');
    expect(text(host, 'admin-rhythm-sample-caption')).toBe('Пример');
    expect(
      byId(host, 'admin-rhythm-sample')
        ?.querySelector('[role="img"]')
        ?.getAttribute('aria-label'),
    ).toMatch(/^\d+ посещения в ритъм$/);
    // The page's one live count is the preview's: nothing else on the
    // page prints «в ритъм» as a figure's caption.
    expect(
      [...host.querySelectorAll('.ui-metric__caption')].filter(
        (caption) =>
          caption.closest('[data-testid="admin-rhythm-sample"]') === null,
      ),
    ).toHaveLength(0);
  });

  it('draws the DS pieces the spec names: elevated cards, grouped rows, rulers, title3 headings', async () => {
    const { host } = await rig();
    expect(byId(host, 'admin-rhythm-rule')?.getAttribute('data-tone')).toBe(
      'elevated',
    );
    expect(byId(host, 'admin-rhythm-rule')?.getAttribute('data-padding')).toBe(
      'comfortable',
    );
    expect(
      host.querySelectorAll('ul.ui-list-group, ui-list-group').length,
    ).toBeGreaterThan(3);
    expect(
      byId(host, 'admin-rhythm-interval-weeks')?.getAttribute('type'),
    ).toBe('range');
    expect(byId(host, 'admin-rhythm-grace')?.getAttribute('max')).toBe('21');
    for (const heading of host.querySelectorAll('.ui-section-header')) {
      expect(heading.getAttribute('data-header-prominence')).toBe('increased');
      expect(heading.querySelector('h2[uititle]')).not.toBeNull();
    }
  });

  it('has no dock and no «Влизане в сила» without a draft', async () => {
    const { host } = await rig();
    expect(byId(host, 'admin-rhythm-save')).toBeNull();
    expect(byId(host, 'admin-rhythm-effective')).toBeNull();
    expect(byId(host, 'admin-rhythm-preview')).toBeNull();
  });

  it('names every switch and labels every module as a region', async () => {
    const { host } = await rig();
    for (const toggle of host.querySelectorAll('button[uiswitch]')) {
      expect(toggle.getAttribute('aria-label')).toBeTruthy();
    }
    for (const section of host.querySelectorAll('section')) {
      const id = section.getAttribute('aria-labelledby') ?? '';
      expect(id).toBeTruthy();
      expect(host.querySelector(`[id="${id}"]`)).not.toBeNull();
    }
  });

  it('lets the switch row’s label wrap beside its switch, as the typed rows do', async () => {
    const { host } = await rig();
    for (const id of [
      'admin-rhythm-hold',
      'admin-rhythm-hold-days',
      'admin-rhythm-min-gap',
    ]) {
      const row = byId(host, id)?.closest('.ui-list-row');
      expect(row?.hasAttribute('data-label-wraps'), id).toBe(true);
    }
  });

  it('lists the history, newest first, the seed as the first rule by the system', async () => {
    const { host } = await rig();
    const rows = [
      ...host.querySelectorAll('[data-testid^="admin-rhythm-version-"]'),
    ];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.textContent).toContain('първо правило');
    expect(rows[0]?.textContent).toContain('системата');
    expect(byId(host, 'admin-rhythm-withdraw')).toBeNull();
  });

  it('shows the value rows’ readings', async () => {
    const { host } = await rig();
    expect(text(host, 'admin-rhythm-row-protections-value')).toBe(
      'До 2 в запас',
    );
    expect(text(host, 'admin-rhythm-row-excuses-value')).toBe('3 от 4');
    expect(text(host, 'admin-rhythm-row-afterMiss-value')).toBe(
      'Започва отначало',
    );
    expect(text(host, 'admin-rhythm-risk-lead')).toBe('7 дни');
    expect(byId(host, 'admin-rhythm-services')).toBeNull();
  });
});

// ── The states ───────────────────────────────────────────────────────────

describe('«Ритъм», its states', () => {
  it('shows the skeleton while the rule has not answered', async () => {
    const { host } = await rig({
      port: {
        observeStreakDefinitionHead: () => NEVER,
        listStreakDefinitionVersions: () => new Promise(() => undefined),
        publishStreakRule: () => new Promise(() => undefined),
        withdrawStreakRule: () => new Promise(() => undefined),
      },
    });
    expect(
      host
        .querySelector('lib-admin-rhythm, [data-testid="admin-rhythm"]')
        ?.getAttribute('data-state'),
    ).toBe('loading');
    expect(byId(host, 'admin-rhythm-skeleton')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-rule')).toBeNull();
  });

  it('says the rule did not load, and asks again on «Опитай пак»', async () => {
    const rules = seeded();
    rules.failWith();
    const { host, fixture } = await rig({ rules });
    expect(text(host, 'admin-rhythm-failed')).toContain(
      'Правилото не се зареди.',
    );
    const heard = rules.heard.length;
    rules.recover();
    click(host, 'admin-rhythm-retry');
    await settle(fixture);
    expect(rules.heard.length).toBeGreaterThan(heard);
    expect(byId(host, 'admin-rhythm-rule')).not.toBeNull();
  });

  it('opens on the recommended rule where none is published, and offers «Запази»', async () => {
    const { host } = await rig({ rules: unpublished() });
    expect(text(host, 'admin-rhythm-empty')).toBe(
      'Още няма правило. Това са препоръчаните стойности.',
    );
    expect(byId(host, 'admin-rhythm-in-force')).toBeNull();
    expect(byId(host, 'admin-rhythm-save')).not.toBeNull();
  });

  it('works with the flag off and says so', async () => {
    const { host } = await rig({ flags: { 'loyalty.streaks': false } });
    expect(text(host, 'admin-rhythm-flag-off')).toBe(
      'Ритъмът още не е включен за приложението.',
    );
    expect(byId(host, 'admin-rhythm-interval-weeks')).not.toBeNull();
  });

  it('takes the dock away offline and says why', async () => {
    const { host, fixture } = await rig();
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    expect(byId(host, 'admin-rhythm-save')).not.toBeNull();
    window.dispatchEvent(new Event('offline'));
    await settle(fixture);
    expect(byId(host, 'admin-rhythm-save')).toBeNull();
    expect(text(host, 'admin-rhythm-offline')).toContain('Без връзка');
    window.dispatchEvent(new Event('online'));
    await settle(fixture);
    expect(byId(host, 'admin-rhythm-save')).not.toBeNull();
  });

  it('shows the waiting version: its capsule, its line and the row that calls it off', async () => {
    const rules = seeded();
    const next = unwrapOk(
      StreakRule.parse({
        ...StreakRule.DEFAULT,
        ...StreakIntervalRule.fixed(35),
        ...StreakQualifierRule.sliceOf(StreakRule.DEFAULT),
        version: 2,
        effectiveFromLocalDate: '2026-10-10',
      }),
    );
    unwrapOk(
      await rules.gateway.publishStreakRule({
        requestId: PublishRequestId.of('elsewhere'),
        streakId: StreakRule.DEFAULT_DEFINITION_ID,
        baseVersion: 1,
        rule: next,
        streakTransition: StreakTransition.Grandfather,
        previewHash: null,
      }),
    );
    const { host, fixture, store } = await rig({ rules });
    expect(text(host, 'admin-rhythm-in-force')).toBe('От 10.10');
    expect(text(host, 'admin-rhythm-upcoming')).toBe(
      'От 10.10: На всеки 5 седмици · 7 дни гратис',
    );
    expect(byId(host, 'admin-rhythm-withdraw')).not.toBeNull();
    // Arm, then confirm.
    click(host, 'admin-rhythm-withdraw');
    await settle(fixture);
    expect(
      byId(host, 'admin-rhythm-withdraw')?.hasAttribute('data-armed'),
    ).toBe(true);
    expect(store.upcoming()).not.toBeNull();
    click(host, 'admin-rhythm-withdraw');
    await settle(fixture);
    expect(store.upcoming()).toBeNull();
    expect(byId(host, 'admin-rhythm-withdraw')).toBeNull();
  });
});

// ── «История», present or left out ───────────────────────────────────────

/** The history section, found by the page's own class (it has no testid). */
const historySection = (host: HTMLElement) =>
  host.querySelector<HTMLElement>('.admin-rhythm__module--history');

/** Every module heading the page prints, as read. */
const headings = (host: HTMLElement) =>
  [...host.querySelectorAll('h2')].map((h) => h.textContent?.trim());

describe('«Ритъм», its history section', () => {
  it('is left out when the history answered with nothing and nothing waits: no heading over nothing', async () => {
    const { host, store } = await rig({ rules: unpublished() });
    // The page itself has answered: the form stands, only the history is gone.
    expect(byId(host, 'admin-rhythm-empty')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-interval-weeks')).not.toBeNull();
    expect(store.versions().loadState).toBe(LoadState.Ready);
    expect(store.upcoming()).toBeNull();
    expect(historySection(host)).toBeNull();
    expect(headings(host)).not.toContain('История');
    expect(byId(host, 'admin-rhythm-history')).toBeNull();
  });

  it('stands while the history has not answered, its skeleton under the heading', async () => {
    const rules = seeded();
    const { host, store } = await rig({
      port: {
        ...rules.ports,
        listStreakDefinitionVersions: () => new Promise(() => undefined),
      },
    });
    expect(store.versions().loadState).toBe(LoadState.Loading);
    expect(historySection(host)).not.toBeNull();
    expect(headings(host)).toContain('История');
    expect(byId(host, 'admin-rhythm-history-skeleton')).not.toBeNull();
  });

  it('stands after a failed read, to say so and offer «Опитай пак»', async () => {
    const rules = seeded();
    const { host, store } = await rig({
      port: {
        ...rules.ports,
        listStreakDefinitionVersions: async () =>
          Result.err(RepositoryError.unavailable()),
      },
    });
    expect(store.versions().loadState).toBe(LoadState.Failed);
    expect(historySection(host)).not.toBeNull();
    expect(headings(host)).toContain('История');
    expect(byId(host, 'admin-rhythm-history-failed')).not.toBeNull();
  });

  it('stands while a version waits, to call it off — even with no row to list', async () => {
    const rules = seeded();
    const next = unwrapOk(
      StreakRule.parse({
        ...StreakRule.DEFAULT,
        ...StreakIntervalRule.fixed(35),
        ...StreakQualifierRule.sliceOf(StreakRule.DEFAULT),
        version: 2,
        effectiveFromLocalDate: '2026-10-10',
      }),
    );
    unwrapOk(
      await rules.gateway.publishStreakRule({
        requestId: PublishRequestId.of('elsewhere'),
        streakId: StreakRule.DEFAULT_DEFINITION_ID,
        baseVersion: 1,
        rule: next,
        streakTransition: StreakTransition.Grandfather,
        previewHash: null,
      }),
    );
    const { host, store } = await rig({
      port: {
        ...rules.ports,
        listStreakDefinitionVersions: async () => Result.ok([]),
      },
    });
    expect(store.upcoming()).not.toBeNull();
    expect(store.versions().loadState).toBe(LoadState.Ready);
    expect(historySection(host)).not.toBeNull();
    expect(headings(host)).toContain('История');
    expect(byId(host, 'admin-rhythm-withdraw')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-history')).toBeNull();
  });
});

// ── The draft ────────────────────────────────────────────────────────────

describe('«Ритъм», the draft', () => {
  it('follows the ruler: the readout, the sentence, the dock, «Влизане в сила» and the preview', async () => {
    const { host, fixture, store } = await rig();
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    expect(StreakIntervalRule.sliceOf(store.draft())).toEqual(
      StreakIntervalRule.fixed(56),
    );
    expect(text(host, 'admin-rhythm-interval-readout')).toBe('8 седмици');
    expect(text(host, 'admin-rhythm-sentence')).toBe(
      'Посещение на всеки 8 седмици пази ритъма.',
    );
    expect(byId(host, 'admin-rhythm-save')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-effective')).not.toBeNull();
    expect(text(host, 'admin-rhythm-effective-from-value')).toBe('От утре');
    expect(byId(host, 'admin-rhythm-preview')).not.toBeNull();
    await wait(fixture, 900);
    expect(text(host, 'admin-rhythm-preview-clients')).toMatch(/клиент/);
    expect(text(host, 'admin-rhythm-preview-summary')).toMatch(/ритъм/);
    expect(byId(host, 'admin-rhythm-preview-inRhythm')).not.toBeNull();
  });

  it('clamps a typed figure and shows what was kept', async () => {
    const { host, fixture, store } = await rig();
    type(host, 'admin-rhythm-min-gap', '40');
    await settle(fixture);
    expect(store.draft().minGapDays).toBe(14);
    expect((byId(host, 'admin-rhythm-min-gap') as HTMLInputElement).value).toBe(
      '14',
    );
    type(host, 'admin-rhythm-hold-days', 'abc');
    await settle(fixture);
    expect(store.draft().bookingHoldMaxDaysPastDue).toBe(14);
  });

  it('collapses what counts, the interval, the grace and the more rules when the rule is off', async () => {
    const { host, fixture, store } = await rig();
    click(host, 'admin-rhythm-enabled');
    await settle(fixture);
    expect(store.draft().enabled).toBe(false);
    expect(text(host, 'admin-rhythm-sentence')).toMatch(/^Изключено\./);
    expect(byId(host, 'admin-rhythm-interval-weeks')).toBeNull();
    expect(byId(host, 'admin-rhythm-row-protections')).toBeNull();
    expect(byId(host, 'admin-rhythm-sample')).toBeNull();
    expect(byId(host, 'admin-rhythm-rule')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-effective')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-history')).not.toBeNull();
  });

  it('switches to the personal interval: the tolerance ruler and the clamp in weeks', async () => {
    const { host, fixture, store } = await rig();
    click(host, 'admin-rhythm-interval-kind');
    await settle(fixture);
    click(host, 'admin-rhythm-option-interval-personal');
    await settle(fixture);
    expect(store.draft().streakInterval).toBe(StreakInterval.Personal);
    expect(text(host, 'admin-rhythm-tolerance-readout')).toBe('+50 %');
    expect(
      (byId(host, 'admin-rhythm-clamp-min') as HTMLInputElement).value,
    ).toBe('3');
    expect(
      (byId(host, 'admin-rhythm-clamp-max') as HTMLInputElement).value,
    ).toBe('10');
    expect(
      (byId(host, 'admin-rhythm-fallback') as HTMLInputElement).value,
    ).toBe('6');
    type(host, 'admin-rhythm-fallback', '12');
    await settle(fixture);
    const draft = store.draft();
    expect(
      draft.streakInterval === StreakInterval.Personal &&
        draft.intervalFallbackDays,
    ).toBe(70);
  });

  it('lets the elements draw a row’s value: the picker its choice, the value field its capsule, the group its footer', async () => {
    const { host } = await rig();
    // ≙ a menu Picker in a Form row: the picker draws the value and its ⌃⌄.
    const qualifier = byId(host, 'admin-rhythm-qualifier');
    expect(qualifier?.classList.contains('ui-choice-menu__trigger')).toBe(true);
    expect(qualifier?.getAttribute('aria-label')).toBe(
      'Брои се: Всяко завършено посещение',
    );
    expect(text(host, 'admin-rhythm-qualifier-value')).toBe(
      'Всяко завършено посещение',
    );
    // ≙ a compact DatePicker's capsule: the field draws it round its figure.
    const minGap = byId(host, 'admin-rhythm-min-gap')?.closest('ui-unit-field');
    expect(minGap?.getAttribute('data-value-field-style')).toBe('bordered');
    // ≙ a Section's footer, under its group.
    expect(
      byId(host, 'admin-rhythm-seat')?.classList.contains(
        'ui-list-group__footer',
      ),
    ).toBe(true);
  });

  it('opens the services sheet when «избрани услуги» is picked, and lists the row', async () => {
    const { host, fixture, store } = await rig();
    click(host, 'admin-rhythm-qualifier');
    await settle(fixture);
    click(host, 'admin-rhythm-option-qualifier-services');
    await settle(fixture);
    expect(
      host.querySelector('lib-admin-rhythm-sheet')?.getAttribute('data-kind'),
    ).toBe('services');
    expect(byId(host, 'admin-rhythm-services')).not.toBeNull();
    expect(byId(host, 'admin-rhythm-service-fade')).not.toBeNull();
    // With nothing chosen the draft is no rule: no dock.
    expect(byId(host, 'admin-rhythm-save')).toBeNull();
    click(host, 'admin-rhythm-service-fade');
    await settle(fixture);
    expect(text(host, 'admin-rhythm-services-value')).toBe('1 услуга');
    expect(byId(host, 'admin-rhythm-save')).not.toBeNull();
    // The counted service is named by the STORE's rule (the sheets and the
    // client card print it); the card's digest stays the three facts.
    expect(store.rule()?.details.at(-1)).toBe('Броят се посещения с: Фейд.');
    expect(text(host, 'admin-rhythm-digest')).toBe(
      'гратис 7 дни · защити до 2 в запас · извинения 3 от 4',
    );
  });

  it('opens a sheet from each value row', async () => {
    const { host, fixture } = await rig();
    for (const kind of ['protections', 'excuses', 'afterMiss'] as const) {
      click(host, `admin-rhythm-row-${kind}`);
      await settle(fixture);
      expect(
        host.querySelector('lib-admin-rhythm-sheet')?.getAttribute('data-kind'),
      ).toBe(kind);
      expect(byId(host, `admin-rhythm-sheet-${kind}`)).not.toBeNull();
      click(host, 'admin-rhythm-sheet-done');
      await settle(fixture);
    }
  });

  it('offers tomorrow, the first of the month and a day of the admin’s own', async () => {
    const { host, fixture, store } = await rig();
    slide(host, 'admin-rhythm-grace', 10);
    await settle(fixture);
    click(host, 'admin-rhythm-effective-from');
    await settle(fixture);
    click(host, 'admin-rhythm-option-effective-first-of-month');
    await settle(fixture);
    expect(store.effectiveFrom()).toBe('2026-10-01');
    expect(text(host, 'admin-rhythm-effective-from-value')).toBe(
      'От 1-во число',
    );
    click(host, 'admin-rhythm-effective-from');
    await settle(fixture);
    click(host, 'admin-rhythm-option-effective-pick');
    await settle(fixture);
    expect(
      host.querySelector('lib-admin-rhythm-sheet')?.getAttribute('data-kind'),
    ).toBe('day');
    expect(byId(host, 'admin-rhythm-day-picker')).not.toBeNull();
  });
});

// ── «Запази» ─────────────────────────────────────────────────────────────

describe('«Запази»', () => {
  it('saves a looser change at once and raises the receipt with «Отмени»', async () => {
    const rules = seeded();
    const { host, fixture, store } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(alertOpen()).toBe(false);
    expect(rules.published.length).toBeGreaterThan(0);
    expect(text(host, 'admin-rhythm-toast')).toMatch(
      /^Правилото е запазено · от 29\.09/,
    );
    expect(text(host, 'admin-rhythm-toast')).toContain('Отмени');
    // A receipt waits its turn with a screen reader.
    expect(byId(host, 'admin-rhythm-toast')?.getAttribute('role')).toBe(
      'status',
    );
    expect(store.upcoming()).not.toBeNull();
    expect(byId(host, 'admin-rhythm-save')).toBeNull();
    // «Отмени» calls the waiting version off.
    (
      host.querySelector(
        '[data-testid="admin-rhythm-toast"] .ui-toast__action',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    expect(store.upcoming()).toBeNull();
  });

  it('asks first for a stricter rule, with the preview’s counts, and saves on «Запази»', async () => {
    const rules = seeded();
    const { host, fixture } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 4);
    await settle(fixture);
    await wait(fixture, 900);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(alertOpen()).toBe(true);
    expect(
      document.querySelector('.ui-alert__title')?.textContent?.trim(),
    ).toBe('Запази по-строго правило?');
    expect(document.querySelector('.ui-alert__message')?.textContent).toMatch(
      /клиент/,
    );
    expect(alertActions()).toEqual(['Запази', 'Продължи редакцията']);
    expect(rules.published).toEqual([]);
    (
      document.querySelector(
        '[data-testid="admin-rhythm-confirm-save"]',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    expect(rules.published.length).toBeGreaterThan(0);
    // The receipt, without undo.
    expect(text(host, 'admin-rhythm-toast')).toMatch(/^Правилото е запазено/);
    expect(
      host.querySelector(
        '[data-testid="admin-rhythm-toast"] .ui-toast__action',
      ),
    ).toBeNull();
  });

  it('asks before switching the rhythm off, and keeps the draft on «Продължи редакцията»', async () => {
    const rules = seeded();
    const { host, fixture, store } = await rig({ rules });
    click(host, 'admin-rhythm-enabled');
    await settle(fixture);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(
      document.querySelector('.ui-alert__title')?.textContent?.trim(),
    ).toBe('Изключи ритъма?');
    expect(
      document.querySelector('.ui-alert__message')?.textContent?.trim(),
    ).toBe('Картата на клиента спира да го показва. Натрупаното се пази.');
    (
      document.querySelector(
        '[data-testid="admin-rhythm-confirm-keep"]',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    expect(alertOpen()).toBe(false);
    expect(rules.published).toEqual([]);
    expect(store.draft().enabled).toBe(false);
  });

  it('says the rule moved under the draft when the server refuses it as stale', async () => {
    const rules = seeded();
    const { host, fixture } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    rules.refuseWith(StreakPublishError.stale(1, 2));
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(text(host, 'admin-rhythm-refusal')).toBe(
      'Правилото беше променено от друг. Виж новото.',
    );
  });

  it('toasts the not-allowed words, without «Отмени», when the server refuses a caller who is no admin', async () => {
    const rules = seeded();
    const { host, fixture } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    rules.refuseWith(StreakPublishError.callerNotAdmin());
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(text(host, 'admin-rhythm-toast')).toMatch(
      /^Нямаш права за това\. Влез отново или питай администратора\./,
    );
    expect(
      host.querySelector(
        '[data-testid="admin-rhythm-toast"] .ui-toast__action',
      ),
    ).toBeNull();
    expect(byId(host, 'admin-rhythm-refusal')).toBeNull();
  });

  // OR-52: the two refusals the page used to leave unsaid (a save that
  // failed silently) are worded under the head, in both languages.
  it.each([
    {
      refusal: StreakPublishError.recomputeNeedsEngine(),
      bg: 'Досегашните ритми засега само се запазват.',
      en: 'For now, existing runs can only be kept.',
    },
    {
      refusal: StreakPublishError.previewStale(),
      bg: 'Прегледът вече не е актуален. Запази отново.',
      en: 'The preview is out of date. Save again.',
    },
  ])(
    'says $refusal.errorCode under the head, in bg and en — never a silent save',
    async ({ refusal, bg, en }) => {
      const rules = seeded();
      const { host, fixture } = await rig({ rules });
      slide(host, 'admin-rhythm-interval-weeks', 8);
      await settle(fixture);
      rules.refuseWith(refusal);
      click(host, 'admin-rhythm-save');
      await settle(fixture);
      expect(text(host, 'admin-rhythm-refusal')).toBe(bg);

      TestBed.inject(TranslocoService).setActiveLang('en');
      await settle(fixture);
      expect(text(host, 'admin-rhythm-refusal')).toBe(en);
    },
  );

  /*
   * A WRITE THAT GOT NO ANSWER (a `RepositoryError`, not the server's no) is
   * said in the shop's "our side" words — on the real catalogue, byte for
   * byte, so the words survive whichever key carries them.
   */
  const OUR_SIDE = 'Нещо се обърка от наша страна. Опитай пак.';
  const toastLabel = (host: HTMLElement) =>
    host
      .querySelector('[data-testid="admin-rhythm-toast"] .ui-toast__label')
      ?.textContent?.trim() ?? null;

  it('toasts our side’s words, without «Отмени», when a save gets no answer', async () => {
    const rules = seeded();
    vi.spyOn(rules.ports, 'publishStreakRule').mockResolvedValue(
      Result.err(RepositoryError.unavailable()),
    );
    const { host, fixture } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(toastLabel(host)).toBe(OUR_SIDE);
    // A refusal interrupts: the toast's region is an alert for it.
    expect(
      host
        .querySelector('[data-testid="admin-rhythm-toast"]')
        ?.getAttribute('role'),
    ).toBe('alert');
    expect(
      host.querySelector(
        '[data-testid="admin-rhythm-toast"] .ui-toast__action',
      ),
    ).toBeNull();
  });

  it('says our side’s words under the head when a save gets no answer', async () => {
    const rules = seeded();
    vi.spyOn(rules.ports, 'publishStreakRule').mockResolvedValue(
      Result.err(RepositoryError.unavailable()),
    );
    const { host, fixture } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(text(host, 'admin-rhythm-refusal')).toBe(OUR_SIDE);
  });

  it('toasts our side’s words when «Отмени» gets no answer', async () => {
    const rules = seeded();
    const { host, fixture, store } = await rig({ rules });
    slide(host, 'admin-rhythm-interval-weeks', 8);
    await settle(fixture);
    click(host, 'admin-rhythm-save');
    await settle(fixture);
    expect(store.upcoming()).not.toBeNull();
    vi.spyOn(rules.ports, 'withdrawStreakRule').mockResolvedValue(
      Result.err(RepositoryError.unavailable()),
    );
    (
      host.querySelector(
        '[data-testid="admin-rhythm-toast"] .ui-toast__action',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    expect(toastLabel(host)).toBe(OUR_SIDE);
    expect(store.upcoming()).not.toBeNull();
  });
});

// ── The guard ────────────────────────────────────────────────────────────

describe('confirmLeave', () => {
  it('only exposes Pip to a shop admin with points outside read-as and protects its draft without tiers', async () => {
    const user = UserId.of('shop-owner');
    const principal = signal(principalFixture.staff(user, [Role.Admin]));
    const readAs = new Subject<ReadAsClaims | null>();
    const { fixture, host } = await rig({
      flags: {
        'loyalty.streaks': true,
        'loyalty.points': true,
        'loyalty.tiers': false,
      },
      providers: [
        { provide: SHEET_STAGED, useValue: false },
        { provide: AccountStateService, useValue: { principal } },
        {
          provide: READ_AS_SESSION_PORTS,
          useValue: { observeReadAs: () => readAs },
        },
        {
          provide: GATEWAY_PORTS,
          useValue: scriptedGatewayPorts({
            [Callables.ManageCompanion]: () =>
              Result.ok({
                companionAction: CompanionAction.Inspect,
                version: 1,
                companionMode: CompanionMode.Automatic,
                fixedStyle: CompanionStyle.Awake,
                awake: 1,
                styled: 100,
                dapper: 500,
                golden: 1000,
              }),
          }),
        },
      ],
    });
    expect(byId(host, 'admin-pip-open')).toBeNull();
    const session = impersonationSessionFixture();
    readAs.next({
      readAsSessionId: session.id,
      readAsByUserId: session.adminUserId,
      readAsScope: session.impersonationScope,
      readAsExpiresAtUtcMs: session.expiresAtUtcMs,
    });
    await settle(fixture);
    expect(byId(host, 'admin-pip-open')).toBeNull();
    principal.set(principalFixture.staff(user, [Role.Sysadmin, Role.Admin]));
    readAs.next(null);
    await settle(fixture);
    expect(byId(host, 'admin-pip-open')).toBeNull();
    principal.set(principalFixture.staff(user, [Role.Admin]));
    await settle(fixture);
    expect(byId(host, 'tier-open')).toBeNull();
    click(host, 'admin-pip-open');
    await settle(fixture);
    const field = byId(host, 'admin-pip-golden');
    if (!(field instanceof HTMLInputElement))
      throw new Error('Missing golden threshold');
    field.value = '1500';
    field.dispatchEvent(new Event('input'));
    await settle(fixture);
    const leave = fixture.componentInstance.confirmLeave();
    await settle(fixture);
    click(host, 'admin-rhythm-confirm-keep');
    await expect(leave).resolves.toBe(false);
    expect(field.value).toBe('1500');
    await settle(fixture);
    const discard = fixture.componentInstance.confirmLeave();
    await settle(fixture);
    click(host, 'admin-rhythm-confirm-discard');
    await expect(discard).resolves.toBe(true);
    await expect(fixture.componentInstance.confirmLeave()).resolves.toBe(true);
  });
  it('lets the admin go at once without a draft', async () => {
    const { fixture } = await rig();
    await expect(fixture.componentInstance.confirmLeave()).resolves.toBe(true);
    expect(alertOpen()).toBe(false);
  });

  it('asks with a draft: «Отхвърли» discards and lets go, the safe answer keeps the draft', async () => {
    const { host, fixture, store } = await rig();
    slide(host, 'admin-rhythm-grace', 10);
    await settle(fixture);
    const asked = fixture.componentInstance.confirmLeave();
    await settle(fixture);
    expect(
      document.querySelector('.ui-alert__title')?.textContent?.trim(),
    ).toBe('Отхвърли промените?');
    expect(alertActions()).toEqual(['Отхвърли', 'Продължи редакцията']);
    (
      document.querySelector(
        '[data-testid="admin-rhythm-confirm-keep"]',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    await expect(asked).resolves.toBe(false);
    expect(store.dirty()).toBe(true);

    const askedAgain = fixture.componentInstance.confirmLeave();
    await settle(fixture);
    (
      document.querySelector(
        '[data-testid="admin-rhythm-confirm-discard"]',
      ) as HTMLElement
    ).click();
    await settle(fixture);
    await expect(askedAgain).resolves.toBe(true);
    expect(store.dirty()).toBe(false);
    expect(store.draft().graceDays).toBe(7);
  });
});
