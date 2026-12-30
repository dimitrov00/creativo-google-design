import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FIXTURE_TODAY } from '@creativo/domains/contracts/testing';
import { Locale } from '@creativo/domains/foundation/primitives';
import { AwardSummary, PerkId } from '@creativo/domains/loyalty/components';
import { LoyaltyCatalogSystem } from '@creativo/domains/loyalty/systems';
import {
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
} from '@creativo/domains/loyalty/testing';
import { bgWords } from '../bg-catalogue.spec-support';
import {
  barberMonogram,
  clientMedalDetailVm,
  clientMedalVm,
} from './client-achievements.presenter';

const catalog = loyaltyCatalogFixture();
const shelves = LoyaltyCatalogSystem.clientAchievements(
  catalog,
  loyaltyAccountFixtures.georgi.badgeProgress,
  FIXTURE_TODAY,
);
const all = Object.values(shelves).flat();
const achievement = (id: string) => {
  const match = all.find((entry) => entry.series.id === id);
  if (!match) throw new Error(`Missing fixture ${id}`);
  return match;
};

const messages = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../infrastructure/i18n/src/assets/i18n/en.json',
    ),
    'utf8',
  ),
).account.achievements as Record<string, string>;
const english = new Map(Object.entries(messages));
const en = (key: string, values: Record<string, string> = {}) => {
  const message = english.get(key);
  if (!message) throw new Error(`Missing translation ${key}`);
  const parameters = new Map(Object.entries(values));
  return message.replace(/\{\{(\w+)\}\}/g, (_, field: string) => {
    const value = parameters.get(field);
    if (value === undefined) throw new Error(`No ${field} in ${key}`);
    return value;
  });
};
const bg = (key: string, values?: Record<string, string>) =>
  bgWords(`account.achievements.${key}`, values);

describe('The client’s medal and detail', () => {
  it('uses the earned numeral and measures the ring from the last threshold', () => {
    const visits = achievement('series-visits');
    const medal = clientMedalVm(visits, Locale.En, en);
    expect(medal).toMatchObject({
      caption: '24/25',
      level: 'III',
      state: 'earned',
      title: 'Visits',
      value: 14 / 15,
    });
    const english = clientMedalDetailVm(visits, Locale.En, en);
    expect(english.medal).toEqual(medal);
    expect(english.remaining).toBe('1 more to reach level IV');
    expect(english.levels.filter((level) => level.next)).toMatchObject([
      {
        name: 'Level IV',
        requirement: '25 visits',
        reward: '100 points',
        awarded: null,
      },
    ]);
    const bulgarian = clientMedalDetailVm(visits, Locale.Bg, bg);
    expect(bulgarian.remaining).toBe('Още 1 до ниво IV');
    expect(bulgarian.levels[3]?.reward).toBe('100 точки');
    expect(bulgarian.levels[0]?.awarded).toContain('2025');
  });

  it('distinguishes a one-off, recurring anniversary, rolling window, elapsed days and season', () => {
    const detail = (id: string) =>
      clientMedalDetailVm(achievement(id), Locale.En, en);
    expect(detail('series-profile')).toMatchObject({
      requirement: 'Email, birthday and photo in your profile',
      value: null,
      remaining: null,
      levels: [],
      singleReward: 'Profile badge',
    });
    expect(detail('series-birthday').note).toBe(
      'You can earn this badge once a year.',
    );
    expect(detail('series-twelve-months').window).toBe('Last 365 days');
    expect(detail('series-tenure').requirement).toBe(
      'Days since your first completed visit',
    );
    const summer = detail('series-2026-summer-track');
    expect(summer.window).toContain('2026');
    expect(summer.remaining).toBeNull();
    expect(summer.unit).toBeNull();
    expect(summer.levels.every((level) => level.awarded && !level.next)).toBe(
      true,
    );
    expect(summer.medal.caption).toBeNull();
  });

  it('covers the whole catalogue in both languages and keeps names out of repeated goals', () => {
    for (const entry of all) {
      const first = clientMedalDetailVm(entry, Locale.En, en);
      const second = clientMedalDetailVm(entry, Locale.Bg, bg);
      expect(first.requirement).toBeTruthy();
      expect(second.requirement).toBeTruthy();
      expect(first.medal.id).toBe(second.medal.id);
    }
    const barber = clientMedalDetailVm(
      achievement('series-barber-ivan'),
      Locale.En,
      en,
    );
    expect(barber.medal.barberId).toBe('ivan');
    expect(
      barber.levels.some((level) => level.requirement.includes('Ivan')),
    ).toBe(false);
    expect(
      barberMonogram({ en: 'Ivan Kolev', bg: 'Иван Колев' }, Locale.Bg),
    ).toBe('И');
  });

  it('words each configured benefit without inventing a paid points transaction', () => {
    const original = achievement('series-profile');
    const entry = {
      ...original,
      series: {
        ...original.series,
        levels: original.series.levels.map((level) => ({
          ...level,
          awards: [
            AwardSummary.points(1),
            AwardSummary.coupon({ en: 'Shave', bg: 'Бръснене' }),
            AwardSummary.freeze(1),
            AwardSummary.perk(PerkId.PriorityWaitlist, 3),
          ],
        })),
      },
    };
    expect(clientMedalDetailVm(entry, Locale.En, en).singleReward).toBe(
      '1 point · Shave coupon · 1 rhythm protection · Waitlist priority for 3 days',
    );
    expect(clientMedalDetailVm(entry, Locale.Bg, bg).singleReward).toBe(
      '1 точка · Купон „Бръснене“ · 1 защита на ритъма · Предимство в списъка на чакащите за 3 дни',
    );
  });
});
