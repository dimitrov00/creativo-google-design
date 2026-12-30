import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StreakDefinitionVersion } from '@creativo/domains/loyalty/entities';
import {
  FreezeReason,
  RhythmEffectiveChoice,
  StreakExcuse,
  StreakIntervalRule,
  StreakOnBreak,
  StreakPeriodMark,
  StreakPhaseState,
  type StreakPreview,
  StreakPreviewOutcome,
  StreakPreviewUnavailable,
  StreakQualifier,
  StreakQualifierRule,
  StreakRule,
  type StreakRuleInput,
  StreakRuleDirection,
  StreakRuleParameter,
  type StreakState,
  StreakTransition,
} from '@creativo/domains/loyalty/components';
import {
  LocalDate,
  PublishRequestId,
  StreakDefinitionId,
  StreakDefinitionVersionId,
  type UtcEpochMs,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  StreakPublishErrorCode,
  StreakRuleField,
} from '@creativo/domains/loyalty/errors';
import {
  StreakPreviewSystem,
  StreakRuleSystem,
} from '@creativo/domains/loyalty/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  localDate,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { formatDayShort } from '@creativo/ui/foundations/formatting';
import {
  type VisitTranslate,
  rhythmRuleWords,
} from '@creativo/features/visit-browser';
import {
  type AdminRhythmContext,
  afterMissRow,
  changeWord,
  earnEveryOptions,
  effectiveOptions,
  effectiveReading,
  excusesRow,
  fieldName,
  graceMarks,
  historyRow,
  inForceCapsule,
  intervalOptions,
  onBreakOptions,
  pauseDaysOptions,
  previewWords,
  protectionsRow,
  qualifierOptions,
  refusedFields,
  repairPerYearOptions,
  repairWindowOptions,
  RhythmEstimate,
  riskLeadOptions,
  ruleDigest,
  sampleLabel,
  samplePeriods,
  sampleUnit,
  servicesCount,
  toleranceExample,
  toleranceMarks,
  toleranceReadout,
  upcomingLine,
  weekMarks,
} from './admin-rhythm.words';

// ── The app's own words, read by key ─────────────────────────────────────

type Lang = 'bg' | 'en';

/** The catalogue flat, key → sentence, as a map (no dynamic index). */
function flatten(
  node: unknown,
  prefix = '',
  into: Map<string, string> = new Map(),
): Map<string, string> {
  if (typeof node === 'string') {
    into.set(prefix, node);
    return into;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      flatten(value, prefix === '' ? key : `${prefix}.${key}`, into);
    }
  }
  return into;
}

function catalogueOf(lang: Lang): Map<string, string> {
  return flatten(
    JSON.parse(
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
      readFileSync(
        resolve(
          __dirname,
          `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
        ),
        'utf8',
      ),
    ),
  );
}

const CATALOGUES = new Map<Lang, Map<string, string>>([
  ['bg', catalogueOf('bg')],
  ['en', catalogueOf('en')],
]);

/** Transloco's `translate`, as a spec can hold it: the catalogue and its `{{param}}` slots. */
function translateOf(lang: Lang): VisitTranslate {
  const catalogue = CATALOGUES.get(lang) ?? new Map<string, string>();
  return (key, params = {}) => {
    const raw = catalogue.get(key);
    if (raw === undefined) return key;
    const slots = new Map(Object.entries(params));
    return raw.replace(/{{\s*(\w+)\s*}}/g, (_, name: string) =>
      String(slots.get(name) ?? ''),
    );
  };
}

const TODAY = localDate('2026-09-28');

function contextOf(lang: Lang = 'bg'): AdminRhythmContext {
  const translate = translateOf(lang);
  const rule = rhythmRuleWords(
    StreakRuleSystem.summary(StreakRule.DEFAULT),
    translate,
    lang,
  );
  return { translate, lang, today: TODAY, zone: FIXTURE_TIME_ZONE, rule };
}

/** The recommended rule, as the form holds it. */
const RECOMMENDED: StreakRuleInput = StreakRule.DEFAULT;

/** A revision of the recommended rule: any option figure, or the interval whole. */
type RulePatch = Partial<
  Omit<StreakRule.Options, 'version' | 'effectiveFromLocalDate'>
> & { readonly interval?: StreakIntervalRule };

/** The recommended rule revised: the next version (2), from the day given. */
function revised(patch: RulePatch, effectiveFrom = '2026-09-01'): StreakRule {
  const { interval, ...options } = patch;
  const next = StreakRule.parse({
    ...StreakRule.DEFAULT,
    ...options,
    ...(interval ?? StreakIntervalRule.sliceOf(StreakRule.DEFAULT)),
    ...StreakQualifierRule.sliceOf(StreakRule.DEFAULT),
    version: StreakRule.DEFAULT.version + 1,
    effectiveFromLocalDate: effectiveFrom,
  });
  if (!next.ok) throw new Error('the fixture is no rule');
  return next.value;
}

/** The provenance a version document carries beside its flat rule. */
type VersionFacts = Omit<StreakDefinitionVersion, keyof StreakRule | 'id'>;

/** A version document: the flat rule at its root, published by Иван on 28 August unless said. */
function versionOf(
  rule: StreakRule,
  extra: Partial<VersionFacts> = {},
): StreakDefinitionVersion {
  const facts: VersionFacts = {
    publishedAtUtcMs: utcMs('2026-08-28T07:00:00.000Z'),
    publishedByUserId: UserId.of('dev-staff-ivan'),
    streakTransition: StreakTransition.Grandfather,
    streakRuleDirection: StreakRuleDirection.Looser,
    changed: [StreakRuleParameter.Interval],
    requestId: PublishRequestId.of('request-1'),
    withdrawnAtUtcMs: null,
    ...extra,
  };
  return {
    ...rule,
    id: StreakDefinitionVersionId.forVersion(rule.version),
    ...facts,
  };
}

// ── The menus ────────────────────────────────────────────────────────────

describe('the menus', () => {
  const context = contextOf();

  it('offer what counts, by kind', () => {
    expect(qualifierOptions(context).map((o) => [o.id, o.label])).toEqual([
      [StreakQualifier.AnyVisit, 'Всяко завършено посещение'],
      [StreakQualifier.Services, 'Посещение с избрани услуги'],
    ]);
    expect(intervalOptions(context).map((o) => o.label)).toEqual([
      'Еднакъв за всички',
      'Според навика на клиента',
    ]);
  });

  it('word the day counts in the rule’s own units', () => {
    expect(riskLeadOptions(context, 7).map((o) => [o.id, o.label])).toEqual([
      ['0', '0 дни'],
      ['3', '3 дни'],
      ['7', '7 дни'],
      ['14', '14 дни'],
    ]);
    expect(pauseDaysOptions(context, 90).map((o) => o.label)).toEqual([
      '30 дни',
      '60 дни',
      '90 дни',
    ]);
    expect(repairWindowOptions(context, 14).map((o) => o.label)).toEqual([
      '7 дни',
      '14 дни',
      '21 дни',
      '30 дни',
    ]);
  });

  it('word the earning («на всеки 5 посещения») and the bare counts', () => {
    expect(earnEveryOptions(context, 5).map((o) => o.label)).toEqual([
      'на всеки 3 посещения',
      'на всеки 4 посещения',
      'на всеки 5 посещения',
      'на всеки 6 посещения',
      'на всеки 8 посещения',
      'на всеки 10 посещения',
    ]);
    expect(
      repairPerYearOptions(context, 1).map((o) => [o.id, o.label]),
    ).toEqual([
      ['1', '1'],
      ['2', '2'],
      ['3', '3'],
    ]);
    expect(onBreakOptions(context).map((o) => o.label)).toEqual([
      'Започва отначало',
      'Продължава оттам',
    ]);
  });

  it('list the figure in hand in its place when the menu does not offer it', () => {
    // A rule may hold any whole number of its range; the picker reads its
    // chosen option, so a figure the menu leaves out would read as nothing.
    expect(riskLeadOptions(context, 5).map((o) => [o.id, o.label])).toEqual([
      ['0', '0 дни'],
      ['3', '3 дни'],
      ['5', '5 дни'],
      ['7', '7 дни'],
      ['14', '14 дни'],
    ]);
    expect(pauseDaysOptions(context, 45).map((o) => o.label)).toEqual([
      '30 дни',
      '45 дни',
      '60 дни',
      '90 дни',
    ]);
    expect(pauseDaysOptions(context, 120).map((o) => o.id)).toEqual([
      '30',
      '60',
      '90',
      '120',
    ]);
    expect(repairWindowOptions(context, 1).map((o) => o.testId)).toEqual([
      'admin-rhythm-option-repair-window-1',
      'admin-rhythm-option-repair-window-7',
      'admin-rhythm-option-repair-window-14',
      'admin-rhythm-option-repair-window-21',
      'admin-rhythm-option-repair-window-30',
    ]);
    expect(earnEveryOptions(context, 7).map((o) => o.id)).toEqual([
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '10',
    ]);
    expect(repairPerYearOptions(context, 4).map((o) => o.label)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
  });

  it('give every option a test id of its own', () => {
    for (const option of [
      ...qualifierOptions(context),
      ...effectiveOptions(context),
      ...earnEveryOptions(context, 5),
    ]) {
      expect(option.testId).toMatch(/^admin-rhythm-option-/);
    }
  });
});

// ── «От» ─────────────────────────────────────────────────────────────────

describe('effectiveReading', () => {
  const context = contextOf();
  const days = {
    tomorrow: localDate('2026-09-29'),
    firstOfMonth: localDate('2026-10-01'),
  };

  it('reads tomorrow, the first of the month, or the day itself', () => {
    expect(effectiveReading(context, localDate('2026-09-29'), days)).toEqual({
      choice: RhythmEffectiveChoice.Tomorrow,
      label: 'От утре',
    });
    expect(effectiveReading(context, localDate('2026-10-01'), days)).toEqual({
      choice: RhythmEffectiveChoice.FirstOfMonth,
      label: 'От 1-во число',
    });
    expect(effectiveReading(context, localDate('2026-10-12'), days)).toEqual({
      choice: RhythmEffectiveChoice.Picked,
      label: 'От 12.10',
    });
  });

  it('offers the three days in order', () => {
    expect(effectiveOptions(context).map((o) => o.id)).toEqual([
      RhythmEffectiveChoice.Tomorrow,
      RhythmEffectiveChoice.FirstOfMonth,
      RhythmEffectiveChoice.Picked,
    ]);
  });

  it('reads the day in hand on its own option, as the picker shows its choice', () => {
    expect(effectiveOptions(context).map((o) => o.label)).toEqual([
      'От утре',
      'От 1-во число',
      'Избери ден',
    ]);
    expect(
      effectiveOptions(
        context,
        effectiveReading(context, localDate('2026-10-12'), days),
      ).map((o) => o.label),
    ).toEqual(['От утре', 'От 1-во число', 'От 12.10']);
    expect(
      effectiveOptions(
        context,
        effectiveReading(context, localDate('2026-10-01'), days),
      ).map((o) => o.label),
    ).toEqual(['От утре', 'От 1-во число', 'Избери ден']);
  });
});

// ── The rulers’ marks ────────────────────────────────────────────────────

describe('the marks', () => {
  it('name the weeks evenly, floor to ceiling, every third major', () => {
    expect(weekMarks().map((m) => [m.value, m.label])).toEqual([
      [2, '2'],
      [8, '8'],
      [14, '14'],
      [20, '20'],
      [26, '26'],
    ]);
  });

  it('end the grace ruler where the ruler does', () => {
    expect(graceMarks(21).map((m) => m.value)).toEqual([0, 7, 14, 21]);
    expect(graceMarks(13).map((m) => m.value)).toEqual([0, 7]);
    expect(graceMarks(0).map((m) => m.value)).toEqual([0]);
  });

  it('print the tolerance in percent', () => {
    expect(toleranceMarks().map((m) => m.label)).toEqual([
      '0 %',
      '50 %',
      '100 %',
    ]);
  });
});

// ── The value rows ───────────────────────────────────────────────────────

describe('the value rows', () => {
  const context = contextOf();

  it('count the services', () => {
    expect(servicesCount(context, 1)).toBe('1 услуга');
    expect(servicesCount(context, 3)).toBe('3 услуги');
  });

  it('read the protections, on and off', () => {
    expect(protectionsRow(context, RECOMMENDED)).toBe('До 2 в запас');
    expect(
      protectionsRow(context, { ...RECOMMENDED, protectionsEnabled: false }),
    ).toBe('Изключени');
  });

  it('read the excuses, with the client’s pause when it is on', () => {
    expect(excusesRow(context, RECOMMENDED)).toBe('3 от 4');
    expect(
      excusesRow(context, {
        ...RECOMMENDED,
        clientPauseEnabled: true,
        clientPauseMaxDaysPerYear: 90,
      }),
    ).toBe('3 от 4 · пауза до 90 дни');
  });

  it('read what a miss does', () => {
    expect(afterMissRow(context, RECOMMENDED)).toBe('Започва отначало');
    expect(
      afterMissRow(context, { ...RECOMMENDED, onBreak: StreakOnBreak.Hold }),
    ).toBe('Продължава оттам');
  });
});

// ── The rule card's digest ───────────────────────────────────────────────

describe('the rule card’s digest', () => {
  const context = contextOf();

  it('joins grace, the protections and the excuses on a middle dot, in the rule’s order', () => {
    expect(ruleDigest(context, RECOMMENDED)).toBe(
      'гратис 7 дни\u00a0· защити до 2 в запас\u00a0· извинения 3 от 4',
    );
  });

  it('says what is off instead of leaving a gap', () => {
    expect(
      ruleDigest(context, {
        ...RECOMMENDED,
        graceDays: 0,
        protectionsEnabled: false,
      }),
    ).toBe('без гратис\u00a0· без защити\u00a0· извинения 3 от 4');
  });

  it('is nothing while the rule is off', () => {
    expect(ruleDigest(context, { ...RECOMMENDED, enabled: false })).toBeNull();
  });

  it('read the tolerance and explain it on one habit', () => {
    const personal = StreakIntervalRule.personal(50, 21, 70, 42);
    expect(toleranceReadout(context, 50)).toBe('+50 %');
    expect(toleranceExample(context, personal)).toBe(
      'Клиент, който идва на 4 седмици, има срок 6 седмици.',
    );
    // The clamp holds the example too.
    expect(
      toleranceExample(context, { ...personal, intervalMaxDays: 35 }),
    ).toBe('Клиент, който идва на 4 седмици, има срок 5 седмици.');
  });

  it('word the capsule and the waiting version’s line', () => {
    expect(inForceCapsule(context, localDate('2026-09-01'), false)).toBe(
      'В сила от 1.09',
    );
    expect(inForceCapsule(context, localDate('2026-10-01'), true)).toBe(
      'От 1.10',
    );
    expect(
      upcomingLine(context, localDate('2026-10-01'), 'На всеки 5 седмици'),
    ).toBe('От 1.10: На всеки 5 седмици');
  });
});

// ── The history ──────────────────────────────────────────────────────────

describe('changeWord', () => {
  const context = contextOf();

  it('words every parameter, lower case, no stop', () => {
    const on = RECOMMENDED;
    const P = StreakRuleParameter;
    expect(changeWord(context, P.Enabled, on)).toBe('ритъмът е включен');
    expect(changeWord(context, P.Enabled, { ...on, enabled: false })).toBe(
      'ритъмът е изключен',
    );
    expect(changeWord(context, P.Qualifier, on)).toBe(
      'брои се всяко посещение',
    );
    expect(changeWord(context, P.MinGapDays, on)).toBe(
      'близки посещения 7 дни',
    );
    expect(changeWord(context, P.BookingHold, on)).toBe(
      'записан час пази 14 дни',
    );
    expect(changeWord(context, P.Interval, on)).toBe('интервал 6 седмици');
    expect(
      changeWord(context, P.Interval, {
        ...on,
        ...StreakIntervalRule.personal(50, 21, 70, 42),
      }),
    ).toBe('интервал по навика');
    expect(changeWord(context, P.GraceDays, on)).toBe('гратис 7 дни');
    expect(changeWord(context, P.GraceDays, { ...on, graceDays: 0 })).toBe(
      'без гратис',
    );
    expect(changeWord(context, P.RiskLeadDays, on)).toBe('подсещане 7 дни');
    expect(changeWord(context, P.Protections, on)).toBe('защити до 2 в запас');
    expect(changeWord(context, P.Excuses, on)).toBe('извинения 3 от 4');
    expect(changeWord(context, P.ClientPause, on)).toBe('без пауза');
    expect(changeWord(context, P.Repair, on)).toBe('връщане до 14 дни');
    expect(changeWord(context, P.OnBreak, on)).toBe('пропускът нулира броя');
    expect(changeWord(context, P.Name, on)).toBe('ново име');
  });

  it('says nothing for a version’s identity', () => {
    // No `StreakRuleParameter` names one; a stored list that did is read as no change.
    expect(changeWord(context, 'id', RECOMMENDED)).toBeNull();
    expect(changeWord(context, 'version', RECOMMENDED)).toBeNull();
    expect(
      changeWord(context, 'effectiveFromLocalDate', RECOMMENDED),
    ).toBeNull();
  });
});

describe('historyRow', () => {
  const context = contextOf();

  it('names the first rule and the system', () => {
    const row = historyRow(
      context,
      versionOf(revised({}, '2025-03-01'), {
        publishedByUserId: UserId.of('system'),
        publishedAtUtcMs: utcMs('2025-03-01T07:00:00.000Z'),
        changed: [],
      }),
    );
    // `revised` numbers the next version: the recommended rule's successor is 2.
    expect(row).toEqual({
      version: 2,
      title: 'От 1.03.2025 г.\u00a0· първо правило',
      // Published on its own day: the title says the day, the by-line does not.
      by: 'системата',
      humanPublisher: false,
      withdrawn: false,
    });
  });

  it('names one change, and counts the rest in the rule’s order', () => {
    const one = historyRow(
      context,
      versionOf(revised({ interval: StreakIntervalRule.fixed(42) })),
    );
    expect(one.title).toBe('От 1.09\u00a0· интервал 6 седмици');
    expect(one.humanPublisher).toBe(true);
    expect(one.by).toBe('dev-staff-ivan · 28.08');

    // A rule scheduled and published on one day says that day once.
    const sameDay = historyRow(
      context,
      versionOf(revised({ interval: StreakIntervalRule.fixed(42) }), {
        publishedAtUtcMs: utcMs('2026-09-01T07:00:00.000Z'),
      }),
    );
    expect(sameDay.title).toBe(one.title);
    expect(sameDay.by).toBe('dev-staff-ivan');

    const several = historyRow(
      context,
      versionOf(
        revised({ graceDays: 10, interval: StreakIntervalRule.fixed(35) }),
        {
          changed: [
            StreakRuleParameter.GraceDays,
            StreakRuleParameter.Interval,
          ],
        },
      ),
    );
    expect(several.title).toBe('От 1.09\u00a0· интервал 5 седмици и още 1');
  });

  it('marks a version called off before its day', () => {
    expect(
      historyRow(
        context,
        versionOf(revised({}), {
          withdrawnAtUtcMs: utcMs('2026-09-02T07:00:00Z'),
        }),
      ).withdrawn,
    ).toBe(true);
  });
});

// ── The preview ──────────────────────────────────────────────────────────

describe('previewWords', () => {
  const context = contextOf();
  const estimate: StreakPreview = {
    streakPreviewOutcome: StreakPreviewOutcome.Estimate,
    clients: 214,
    before: { inRhythm: 131, inGrace: 12, broken: 71 },
    after: { inRhythm: 148, inGrace: 9, broken: 57 },
    back: 17,
    out: 0,
  };

  it('words the clients, three figures with their deltas, and the two halves', () => {
    const words = previewWords(context, estimate, false, 1000);
    expect(words.rhythmEstimate).toBe(RhythmEstimate.Estimate);
    if (words.rhythmEstimate !== RhythmEstimate.Estimate) return;
    expect(words.clients).toBe('214 клиенти с посещение за 12 месеца');
    expect(words.capped).toBeNull();
    expect(
      words.metrics.map((m) => [m.id, m.value, m.delta, m.caption]),
    ).toEqual([
      ['inRhythm', '148', '+17', 'В ритъм'],
      ['inGrace', '9', '−3', 'Гратис'],
      ['broken', '57', '−14', 'Прекъснати'],
    ]);
    expect(words.metrics[0]?.label).toBe('В ритъм: 131 → 148');
    expect(words.summary).toBe(
      '17 се връщат в ритъм\u00a0· никой не излиза от ритъм',
    );
  });

  it('signs a delta with the typographic minus, and says nothing for a standing that does not move', () => {
    const words = previewWords(
      context,
      { ...estimate, after: { inRhythm: 148, inGrace: 12, broken: 57 } },
      false,
      1000,
    );
    if (words.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(words.metrics.map((m) => m.delta)).toEqual(['+17', null, '−14']);
  });

  it('agrees at one, and says who leaves', () => {
    const words = previewWords(
      context,
      { ...estimate, back: 1, out: 1 },
      false,
      1000,
    );
    if (words.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(words.summary).toBe('1 се връща в ритъм\u00a0· 1 излиза от ритъм');
    expect(
      previewWords(context, { ...estimate, clients: 1 }, false, 1000),
    ).toMatchObject({ clients: '1 клиент с посещение за 12 месеца' });
  });

  it('says where the walk stopped', () => {
    const words = previewWords(context, estimate, true, 1000);
    if (words.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    // Bulgarian groups from five digits (CLDR's minimum grouping), so a
    // thousand prints whole; English groups it.
    expect(words.capped).toBe('от първите 1000 клиенти');
    const english = previewWords(contextOf('en'), estimate, true, 1000);
    if (english.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(english.capped).toBe('of the first 1,000 clients');
  });

  it('groups a five-digit figure the language’s way, signed or not (pass E pin, E-12)', () => {
    const big: StreakPreview = {
      ...estimate,
      after: { inRhythm: 12_581, inGrace: 9, broken: 57 },
    };
    const words = previewWords(context, big, true, 12_450);
    if (words.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(words.metrics[0]?.value).toBe('12\u00a0581');
    expect(words.metrics[0]?.delta).toBe('+12\u00a0450');
    expect(words.metrics[0]?.label).toBe('В ритъм: 131 → 12\u00a0581');
    expect(words.capped).toBe('от първите 12\u00a0450 клиенти');
    const english = previewWords(contextOf('en'), big, true, 12_450);
    if (english.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(english.metrics[0]?.value).toBe('12,581');
    expect(english.metrics[0]?.delta).toBe('+12,450');
    expect(english.metrics[1]?.delta).toBe('−3');
    expect(english.capped).toBe('of the first 12,450 clients');
  });

  it('draws no figures while either rule is off', () => {
    const words = previewWords(
      context,
      { ...estimate, after: null, back: 0, out: 0 },
      false,
      1000,
    );
    if (words.rhythmEstimate !== RhythmEstimate.Estimate)
      throw new Error('estimate');
    expect(words.metrics).toEqual([]);
    expect(words.summary).toBe(
      'никой не се връща\u00a0· никой не излиза от ритъм',
    );
  });

  it('says why it is unavailable', () => {
    expect(
      previewWords(
        context,
        {
          streakPreviewOutcome: StreakPreviewOutcome.Unavailable,
          reason: StreakPreviewUnavailable.Qualifier,
        },
        false,
        1000,
      ),
    ).toEqual({
      rhythmEstimate: RhythmEstimate.Unavailable,
      reason: 'Прегледът не е наличен за избрани услуги.',
    });
  });
});

// ── The sample track ─────────────────────────────────────────────────────

describe('samplePeriods', () => {
  const context = contextOf();

  it('draws the projector’s run: kept visits, the miss, the visit after it and the open period', () => {
    // The rule card's sample run, as the store asks for it (pass D: the
    // page's spec-only `sampleRhythmRun` retired — the system itself).
    const state = StreakPreviewSystem.sampleRun(
      StreakRule.DEFAULT,
      TODAY,
      (on): UtcEpochMs =>
        ZonedTimeSystem.startOfLocalDay(on, FIXTURE_TIME_ZONE),
    );
    if (state === null) throw new Error('the sample has no run');
    const periods = samplePeriods(context, state);
    const marks = periods.map((p) => p.mark);
    expect(marks[marks.length - 1]).toBe('current');
    expect(marks).toContain('kept');
    expect(new Set(periods.map((p) => p.id)).size).toBe(periods.length);
    for (const period of periods) {
      expect(period.caption).toBe('');
      expect(period.description).not.toBe('');
      expect(period.description).not.toMatch(/clientCard\./);
    }
    expect(sampleLabel(context, state)).toBe(
      `${state.current} посещения в ритъм`,
    );
    expect(sampleUnit(context)).toBe('в ритъм');
  });

  it('describes each closed mark in its month, and a frozen open period as covered', () => {
    const day = (raw: string): LocalDate => unwrapOk(LocalDate.parse(raw));
    const state: StreakState = {
      streakId: StreakDefinitionId.of('cadence'),
      definitionVersion: 1,
      ...StreakPhaseState.frozen(day('2026-10-10'), FreezeReason.Freeze),
      current: 3,
      best: 5,
      lastQualifiedAtUtcMs: null,
      dueBy: day('2026-10-10'),
      freezesBanked: 1,
      periodIntervalDays: null,
      periodGraceDays: null,
      periodSource: null,
      periodHabitDays: null,
      periods: [
        {
          streakPeriodMark: StreakPeriodMark.Kept,
          on: day('2026-07-04'),
          periodReason: null,
        },
        {
          streakPeriodMark: StreakPeriodMark.Protected,
          on: day('2026-08-15'),
          periodReason: StreakExcuse.StaffCancelled,
        },
        {
          streakPeriodMark: StreakPeriodMark.Missed,
          on: day('2026-09-01'),
          periodReason: null,
        },
        {
          streakPeriodMark: StreakPeriodMark.Repaired,
          on: day('2026-09-10'),
          periodReason: null,
        },
      ],
      heldByAppointmentId: null,
      heldOn: null,
      runStartedOn: day('2026-07-04'),
    };
    const periods = samplePeriods(context, state);
    expect(periods.map((p) => [p.mark, p.description])).toEqual([
      ['kept', 'юли · посещение 4.07'],
      ['protected', 'август · защита: салонът отмени часа'],
      ['missed', 'септември · без посещение'],
      ['repaired', 'септември · възстановено'],
      ['protected', 'текущ период · до 10 октомври'],
    ]);
  });
});

// ── A refused field ──────────────────────────────────────────────────────

describe('a refused field', () => {
  const context = contextOf();

  it('is named by its control’s label', () => {
    expect(fieldName(context, StreakRuleField.GraceDays)).toBe(
      'Гратисен период',
    );
    expect(fieldName(context, StreakRuleField.IntervalDays)).toBe('Срок');
    expect(fieldName(context, StreakRuleField.ProtectionsMaxBanked)).toBe(
      'В запас най-много',
    );
    expect(fieldName(context, StreakRuleField.QualifierServiceIds)).toBe(
      'Услуги, които се броят',
    );
    expect(fieldName(context, StreakRuleField.ScheduledTransition)).toBe(
      'scheduledStreakTransition',
    );
  });

  it('is said once per field, as a list', () => {
    expect(
      refusedFields(context, [
        StreakRuleField.GraceDays,
        StreakRuleField.IntervalDays,
        StreakRuleField.GraceDays,
      ]),
    ).toBe('Гратисен период и Срок');
  });
});

// ── The publish refusals, by errorCode (pass D, D-9.6) ──────────────────

/*
 * The page words a refused «Запази» as `errors.<errorCode>` with the
 * struct's params (`translateCodedError`), the `{{date}}` / `{{field}}` it
 * formats spread over it. Pinned here on the real catalogue, in both
 * languages: today's words, byte for byte, now under the codes.
 */
describe('the publish refusals, worded by their errorCode', () => {
  const lineOf = (
    lang: Lang,
    errorCode: string,
    params: Readonly<Record<string, string | number>> = {},
  ): string => translateOf(lang)(`errors.${errorCode}`, params);

  it('say the rule moved under the draft', () => {
    expect(lineOf('bg', StreakPublishErrorCode.Stale)).toBe(
      'Правилото беше променено от друг. Виж новото.',
    );
    expect(lineOf('en', StreakPublishErrorCode.Stale)).toBe(
      'Someone else changed the rule. See the new one.',
    );
  });

  it('say the earliest day a change may start', () => {
    expect(
      lineOf('bg', StreakPublishErrorCode.TooEarly, {
        date: formatDayShort(localDate('2026-10-12'), TODAY, 'bg'),
      }),
    ).toBe('Най-ранният възможен ден е 12.10.');
    expect(
      lineOf('en', StreakPublishErrorCode.TooEarly, {
        date: formatDayShort(localDate('2026-10-12'), TODAY, 'en'),
      }),
    ).toBe('The earliest possible day is 10/12.');
  });

  it('name the refused fields, each once', () => {
    const fields = [
      StreakRuleField.GraceDays,
      StreakRuleField.IntervalDays,
      StreakRuleField.GraceDays,
    ];
    expect(
      lineOf('bg', StreakPublishErrorCode.Invalid, {
        field: refusedFields(contextOf('bg'), fields),
      }),
    ).toBe('Поправи: Гратисен период и Срок.');
    expect(
      lineOf('en', StreakPublishErrorCode.Invalid, {
        field: refusedFields(contextOf('en'), fields),
      }),
    ).toBe('Fix: Grace and Due.');
  });

  it('say a caller who is no admin is not allowed — the one not-allowed line (OR-50)', () => {
    const errorCode = StreakPublishErrorCode.CallerNotAdmin;
    expect(lineOf('bg', errorCode)).toBe(
      'Нямаш права за това. Влез отново или питай администратора.',
    );
    expect(lineOf('en', errorCode)).toBe(
      "You don't have access to this. Sign in again or ask an admin.",
    );
    expect(lineOf('bg', errorCode)).toBe(
      lineOf('bg', 'BOOKING_STAFF_EDIT_FORBIDDEN'),
    );
    expect(lineOf('en', errorCode)).toBe(
      lineOf('en', 'BOOKING_STAFF_EDIT_FORBIDDEN'),
    );
  });

  it('ask a caller with no session to sign in again (OR-52)', () => {
    const errorCode = StreakPublishErrorCode.CallerUnauthenticated;
    expect(lineOf('bg', errorCode)).toBe('Влез отново, за да продължиш.');
    expect(lineOf('en', errorCode)).toBe('Sign in again to continue.');
  });
});

// ── English ──────────────────────────────────────────────────────────────

describe('in English', () => {
  it('reads the same rows and dates', () => {
    const context = contextOf('en');
    expect(protectionsRow(context, RECOMMENDED)).toBe('Up to 2 in reserve');
    expect(excusesRow(context, RECOMMENDED)).toBe('3 of 4');
    expect(ruleDigest(context, RECOMMENDED)).toBe(
      'grace 7 days\u00a0· protections, up to 2\u00a0· excuses 3 of 4',
    );
    expect(servicesCount(context, 1)).toBe('1 service');
    expect(
      effectiveReading(context, localDate('2026-09-29'), {
        tomorrow: localDate('2026-09-29'),
        firstOfMonth: localDate('2026-10-01'),
      }).label,
    ).toBe('From tomorrow');
    expect(
      effectiveReading(context, localDate('2026-10-12'), {
        tomorrow: localDate('2026-09-29'),
        firstOfMonth: localDate('2026-10-01'),
      }).label,
    ).toBe('From 10/12');
  });
});
