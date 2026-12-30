import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppointmentId } from '@creativo/domains/foundation/primitives';
import { localDate } from '@creativo/domains/contracts/testing';
import {
  FreezeReason,
  HeadRole,
  StreakIntervalSource,
  StreakPeriodMark,
  StreakPhaseState,
  StreakRule,
} from '@creativo/domains/loyalty/components';
import {
  loyaltyAccountFixtures,
  streakDefinitionFixture,
} from '@creativo/domains/loyalty/testing';
import { bgWords } from '../bg-catalogue.spec-support';
import { clientRhythmVm } from './client-rhythm.presenter';
import { clientRhythmWords } from './client-rhythm.words';

const en: unknown = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../infrastructure/i18n/src/assets/i18n/en.json',
    ),
    'utf8',
  ),
);
const english = clientRhythmWords((key, params = {}) => {
  const pattern = key
    .split('.')
    .reduce<unknown>(
      (item, part) =>
        item !== null && typeof item === 'object'
          ? new Map(Object.entries(item)).get(part)
          : undefined,
      en,
    );
  if (typeof pattern !== 'string')
    throw new Error(`Missing translation ${key}`);
  const values = new Map(Object.entries(params));
  return pattern.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values.get(name)),
  );
});
const bulgarian = clientRhythmWords(bgWords);
const [run] = loyaltyAccountFixtures.georgi.account.streaks;
if (!run) throw new Error('Expected the fixture to have a rhythm');
const streak = run;
const head = streakDefinitionFixture();
const today = localDate('2026-10-14');
const context = { head, today };

describe('client rhythm', () => {
  it('keeps the next deadline separate from recorded history in both languages', () => {
    const active = { ...streak, periods: [], dueBy: localDate('2027-02-08') };
    const englishVm = clientRhythmVm(active, 'en', english);
    const bg = clientRhythmVm(active, 'bg', bulgarian);
    expect(englishVm.stateLine).toBe('Come back by February 8.');
    expect(bg.stateLine).toBe('Ела отново до 8 февруари.');
    expect(englishVm.periods).toEqual([]);
    expect(bg.periods).toEqual([]);
  });

  it('draws the last periods and the open one, dated until each has a month of its own', () => {
    const vm = clientRhythmVm(streak, 'bg', bulgarian, context);
    expect(vm.track).toHaveLength(6);
    expect(vm.track.at(-1)).toMatchObject({
      id: 'open',
      mark: 'current',
      caption: '',
      description: vm.stateLine,
    });
    for (const period of vm.track.slice(0, -1)) {
      expect(period.mark).toBe('kept');
      expect(period.caption).toMatch(/^\d{1,2}\.\d{1,2}$/);
      expect(period.description).toMatch(/^Посещение · .*20\d\d/);
    }
    const inEnglish = clientRhythmVm(streak, 'en', english, context);
    expect(inEnglish.track[0]?.description).toMatch(/^Visit · /);
    // Nothing is drawn without a day to count from.
    expect(clientRhythmVm(streak, 'bg', bulgarian, { head }).track).toEqual([]);
  });

  it('explains the same dates, grace, gap, holds and protection balance in each language', () => {
    const active = clientRhythmVm(streak, 'en', english, context);
    expect(active.figure).toBe('24');
    expect(active.symbol).toBe('loyalty.rhythm.active');
    expect(active.bestLabel).toBeNull();
    expect(active.since).toContain('24 visits in rhythm since');
    expect(active.since).toContain('2025');
    expect(active.stateLine).toContain('November 9');
    expect(active.periods.at(-1)?.outcome).toBe('Visit');
    expect(active.detail[0]?.text).toContain('42 days');
    expect(active.detail[0]?.text).toContain('7 days of extra time');
    expect(active.detail[1]?.text).toContain('at least 7 days');
    expect(active.detail[2]?.text).toContain('14 days');
    expect(active.detail[3]?.title).toContain('2 of 2');
    expect(active.detail[3]?.text).toContain('every 5 visits');
    expect(active.detail[4]?.text).toContain('once every 365 days');
    const bg = clientRhythmVm(streak, 'bg', bulgarian, context);
    expect(bg.stateLine).toContain('9 ноември');
    expect(bg.periods.at(-1)?.outcome).toBe('Посещение');
    expect(bg.since).toContain('24 посещения в ритъм от');
    expect(bg.detail[0]?.text).toContain('42 дни');
    expect(bg.detail[1]?.text).toContain('поне 7 дни');
    expect(bg.detail[3]?.title).toContain('2 от 2');
    expect(bg.detail[3]?.text).toContain('5 посещения');
  });

  it('keeps the personal interval and pinned grace even when the shop rule differs', () => {
    const vm = clientRhythmVm(
      {
        ...streak,
        current: 1,
        periodSource: StreakIntervalSource.Personal,
        periodIntervalDays: 26,
        periodHabitDays: 21,
        periodGraceDays: 1,
      },
      'en',
      english,
      context,
    );
    expect(vm.unit).toBe('visit');
    expect(vm.bestLabel).toContain('24');
    expect(vm.detail[0]?.text).toContain('26 days');
    expect(vm.detail[0]?.text).toContain('1 day of extra time');
    expect(vm.detail[0]?.text).not.toContain('42 days');
  });

  it('names a held booking, grace or pause by its own date without exposing staff details', () => {
    const grace = {
      ...streak,
      ...StreakPhaseState.inGrace(localDate('2026-11-16')),
    };
    expect(clientRhythmVm(grace, 'en', english).stateLine).toContain(
      'November 16',
    );
    expect(clientRhythmVm(grace, 'bg', bulgarian).stateLine).toContain(
      '16 ноември',
    );
    const held = clientRhythmVm(
      {
        ...grace,
        heldByAppointmentId: AppointmentId.of('held'),
        heldOn: localDate('2026-11-19'),
      },
      'en',
      english,
    );
    expect(held.stateLine).toContain('November 19');
    const paused = {
      ...streak,
      ...StreakPhaseState.frozen(
        localDate('2026-10-22'),
        FreezeReason.ClientPause,
      ),
    };
    const pause = clientRhythmVm(paused, 'en', english);
    expect(pause.frozen).toBe(true);
    expect(pause.symbol).toBe('loyalty.freeze');
    expect(pause.stateLine).toContain('paused through October 22');
    expect(clientRhythmVm(paused, 'bg', bulgarian).stateLine).toContain(
      'на пауза до 22 октомври',
    );
    const protection = clientRhythmVm(
      {
        ...streak,
        ...StreakPhaseState.frozen(
          localDate('2026-11-13'),
          FreezeReason.Excuse,
        ),
      },
      'en',
      english,
    );
    expect(protection.stateLine).toContain('protected through November 13');
  });

  it('shows a repair through its last day, never after or without a known shop day', () => {
    const broken = {
      ...streak,
      ...StreakPhaseState.broken(localDate('2026-10-01'), today),
      current: 0,
      dueBy: null,
    };
    const vm = clientRhythmVm(broken, 'en', english, context);
    expect(vm.symbol).toBe('loyalty.category.rhythm');
    expect(vm.stateLine).toContain('October 14');
    expect(clientRhythmVm(broken, 'bg', bulgarian, context).stateLine).toBe(
      'Ела до 14 октомври, за да възстановиш ритъма си.',
    );
    expect(vm.periods).toEqual(
      clientRhythmVm(streak, 'en', english, context).periods,
    );
    const later = clientRhythmVm(broken, 'en', english, {
      today: localDate('2026-10-15'),
    });
    expect(later.stateLine).not.toContain('October 14');
    expect(clientRhythmVm(broken, 'en', english).stateLine).toBe(
      later.stateLine,
    );
  });

  it('distinguishes restored periods and never guesses a missing rule or a scheduled change', () => {
    const restored = clientRhythmVm(
      {
        ...streak,
        periods: [
          {
            on: localDate('2026-10-03'),
            streakPeriodMark: StreakPeriodMark.Repaired,
            periodReason: null,
          },
        ],
      },
      'en',
      english,
    );
    expect(restored.periods).toHaveLength(1);
    expect(restored.periods[0]?.outcome).toBe('Rhythm restored');
    expect(restored.periods[0]?.date).toContain('2026');
    expect(restored.detail.map((row) => row.title)).not.toContain(
      'After a break',
    );
    const revised = streakDefinitionFixture({
      rules: [
        ...head.rules,
        {
          ...StreakRule.DEFAULT,
          version: 2,
          headRole: HeadRole.Scheduled,
          effectiveFromLocalDate: today,
          enabled: false,
          streakTransition: null,
        },
      ],
    });
    const off = clientRhythmVm(streak, 'en', english, { head: revised, today });
    expect(off.symbol).toBe('loyalty.freeze');
    expect(off.detail).toEqual([]);
    expect(off.stateLine).toContain('off');
    expect(off.periods).toEqual(
      clientRhythmVm(streak, 'en', english, context).periods,
    );
    const unknown = clientRhythmVm(streak, 'en', english, { head: revised });
    expect(unknown.qualifier).toBeNull();
    expect(unknown.detail[0]?.text).toContain('42 days');
  });
});
