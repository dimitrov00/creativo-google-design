import { ServiceSchedule } from '@creativo/domains/catalog/components';
import type { ServiceCategory } from '@creativo/domains/catalog/entities';
import {
  Locale,
  ServiceCategoryId,
} from '@creativo/domains/foundation/primitives';
import { localDate, textFixture } from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { scheduledChangeVm } from './service-schedule.presenter';
import {
  BG_WORDS,
  EN_WORDS,
  TODAY,
} from './service-schedule.presenter.spec-support';

const HAIR: ServiceCategory = {
  id: ServiceCategoryId.of('hair'),
  name: textFixture('Hair', 'Коса'),
  sortOrder: 0,
};
const BEARD: ServiceCategory = {
  id: ServiceCategoryId.of('beard'),
  name: textFixture('Beard', 'Брада'),
  sortOrder: 1,
};
const CUT = serviceFixture({ categoryId: HAIR.id, ...termsFixture(2800, 30) });
const MAR_1 = localDate('2027-03-01');

function worded(
  service: typeof CUT,
  lang: 'bg' | 'en',
  today = TODAY,
): ReturnType<typeof scheduledChangeVm> {
  return scheduledChangeVm({
    service,
    categories: [HAIR, BEARD],
    today,
    locale: lang === 'bg' ? Locale.Bg : Locale.En,
    lang: lang === 'bg' ? 'bg-BG' : 'en-GB',
    words: lang === 'bg' ? BG_WORDS : EN_WORDS,
  });
}

// `Intl` writes Bulgarian money with a no-break space before the sign.
describe('scheduledChangeVm', () => {
  it('nothing scheduled: nothing to say', () => {
    expect(worded(CUT, 'bg')).toBeNull();
  });

  it('says from when, and the new price — in Bulgarian and in English', () => {
    const repriced = {
      ...CUT,
      ...ServiceSchedule.of(MAR_1, { ...CUT, ...termsFixture(3200, 30) }),
    };
    expect(worded(repriced, 'bg')).toEqual({
      from: 'От 1 март',
      changes: '32,00 €',
    });
    expect(worded(repriced, 'en')).toEqual({
      from: 'From 1 March',
      changes: '€32.00',
    });
  });

  it('says every field the change rewrites, the terms first', () => {
    const rewritten = {
      ...CUT,
      ...ServiceSchedule.of(MAR_1, {
        ...CUT,
        ...termsFixture(3200, 45, 5),
        name: textFixture('Skin fade', 'Скин фейд'),
        description: textFixture('New words', 'Нови думи'),
        categoryId: BEARD.id,
      }),
    };
    expect(worded(rewritten, 'bg')?.changes).toBe(
      '32,00 € · 45 мин · 5 мин преди · име „Скин фейд“ · в „Брада“ · ново описание',
    );
    expect(worded(rewritten, 'en')?.changes).toBe(
      '€32.00 · 45m · 5 min before · named “Skin fade” · in “Beard” · new description',
    );
  });

  it('a change that rewrites nothing says only from when; another year is named', () => {
    const same = { ...CUT, ...ServiceSchedule.of(MAR_1, CUT) };
    expect(worded(same, 'bg', localDate('2026-12-17'))).toEqual({
      from: 'От 1 март 2027 г.',
      changes: null,
    });
  });
});
