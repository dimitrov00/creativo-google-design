import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
} from '@creativo/domains/contracts/testing';
import { CouponId } from '@creativo/domains/foundation/primitives';
import {
  CompanionCueKind,
  type CompanionCue,
} from '@creativo/domains/loyalty/components';
import {
  couponRewardFixture,
  loyaltyCatalogFixture,
} from '@creativo/domains/loyalty/testing';
import { companionLine } from './companion-cue.presenter';

type Cues = Readonly<Record<string, string>>;

const cuesOf = (lang: 'bg' | 'en'): Cues =>
  JSON.parse(
    readFileSync(
      resolve(
        __dirname,
        `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
      ),
      'utf8',
    ),
  ).account.loyalty.cue;

const line = (cue: CompanionCue, lang: 'bg' | 'en' = 'bg') =>
  companionLine(cue, {
    lang,
    zone: FIXTURE_TIME_ZONE,
    say: (key, params = {}) => {
      const pattern = cuesOf(lang)[key];
      if (pattern === undefined) throw new Error(`no words for ${key}`);
      return pattern.replace(
        /\{\{(\w+)\}\}/g,
        (_, name: string) => `${params[name]}`,
      );
    },
    couponName: () => (lang === 'bg' ? 'Брада' : 'Beard'),
  });

const REWARD = couponRewardFixture(CouponId.of('cut'));
const [SERIES] = loyaltyCatalogFixture().series;
if (!SERIES) throw new Error('the fixtures publish a series');

const medal = (cueRemaining: number, cueInVisits: boolean): CompanionCue => ({
  companionCueKind: CompanionCueKind.MedalNear,
  cueSeriesId: SERIES.id,
  cueSeriesTitle: { bg: 'Редовен', en: 'Regular' },
  cueRemaining,
  cueInVisits,
});

describe('companionLine', () => {
  it('measures only a reward on the way', () => {
    const near: CompanionCue = {
      companionCueKind: CompanionCueKind.RewardNear,
      cueRewardId: REWARD.id,
      cueRewardName: REWARD.name,
      cueShort: 1250,
      cueProgress: 0.7,
    };
    expect(line(near)).toEqual({
      id: 'REWARD_NEAR',
      text: 'Още 1250 т. до „Подстригване“',
      meter: 0.7,
    });
    expect(line(near, 'en').text).toBe('1,250 pts to go for “Cut”');
    expect(
      line({
        companionCueKind: CompanionCueKind.RewardReady,
        cueRewardId: REWARD.id,
        cueRewardName: REWARD.name,
      }),
    ).toMatchObject({
      text: 'Точките ти стигат за „Подстригване“.',
      meter: null,
    });
  });

  it('counts one visit and many, and any other goal without a unit', () => {
    expect(line(medal(1, true)).text).toBe(
      'Още 1 посещение до медала „Редовен“.',
    );
    expect(line(medal(3, true)).text).toBe(
      'Още 3 посещения до медала „Редовен“.',
    );
    expect(line(medal(3, true), 'en').text).toBe(
      '3 more visits for the “Regular” medal.',
    );
    expect(line(medal(2, false)).text).toBe('Още 2 до медала „Редовен“.');
  });

  it('dates what runs out, a coupon to the minute', () => {
    const coupon: CompanionCue = {
      companionCueKind: CompanionCueKind.CouponExpiring,
      cueCouponId: CouponId.of('beard'),
      cueExpiresAtUtcMs: FIXTURE_NOW_UTC_MS,
    };
    expect(line(coupon).text).toMatch(
      /^Купонът „Брада“ важи до \d+ \p{L}+.* \d+:\d\d.*\.$/u,
    );
    const day = localDate('2026-10-12');
    expect(
      line({
        companionCueKind: CompanionCueKind.PointsExpiring,
        cuePoints: 40,
        cueLocalDate: day,
      }).text,
    ).toBe('40 т. изтичат след 12 октомври.');
    expect(
      line({
        companionCueKind: CompanionCueKind.RhythmEnding,
        cueLocalDate: day,
      }).text,
    ).toBe('Ела до 12 октомври, за да запазиш ритъма си.');
    expect(
      line(
        {
          companionCueKind: CompanionCueKind.RhythmRestorable,
          cueLocalDate: day,
        },
        'en',
      ).text,
    ).toBe('Visit by October 12 to restore your rhythm.');
  });

  it('falls back to what the next visit pays and what is earned', () => {
    expect(
      line({ companionCueKind: CompanionCueKind.VisitPays, cuePoints: 25 })
        .text,
    ).toBe('Следващото посещение ти носи 25 т.');
    expect(
      line({ companionCueKind: CompanionCueKind.EarnedTotal, cuePoints: 608 })
        .text,
    ).toBe('Спечелени досега: 608 т.');
  });
});
