import { describe, expect, it } from 'vitest';
import {
  BarberId,
  LocalDate,
  ServiceId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import {
  ServiceAddOn,
  ServiceSchedule,
} from '@creativo/domains/catalog/components';
import {
  cents,
  locationFixture,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  localDate,
  textFixture,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { catalogueTranslate } from './catalogue.spec-support';
import {
  abbreviateWeekday,
  chairColumnHead,
  dateColumnHead,
  discardActionsOf,
  periodLabelOf,
  scopeChoicesOf,
  scopeFaceOf,
  serviceOptionsOf,
  shopOptionsOf,
  staffChromeWordsOf,
  streetOf,
  viewChoicesOf,
  viewSegmentsOf,
  weekCalendarOf,
  zoneActionsOf,
  zoneLabelOf,
} from './staff-day-chrome.presenter';

const BG = staffChromeWordsOf(catalogueTranslate('bg'));
const EN = staffChromeWordsOf(catalogueTranslate('en'));
const IVAN = BarberId.of('ivan');
const VIEWS = [
  { id: 'agenda', icon: 'calendar.viewAgenda' },
  { id: 'three-day', icon: 'calendar.viewThreeDay' },
] as const;
// A Monday, the fixtures' one "today".
const MONDAY = FIXTURE_TODAY;

describe('the toolbar’s option lists', () => {
  it('names the readings in both languages, with their test ids', () => {
    expect(viewChoicesOf(VIEWS, BG).map((option) => option.label)).toEqual([
      'Списък',
      '3 дни',
    ]);
    expect(viewChoicesOf(VIEWS, EN).map((option) => option.label)).toEqual([
      'List',
      '3 days',
    ]);
    expect(viewChoicesOf(VIEWS, BG)[0]?.testId).toBe('staff-view-agenda');
  });

  it('draws the same readings as icon-only segments', () => {
    const [first] = viewSegmentsOf(VIEWS, EN);
    expect(first?.label).toBe('List');
    expect(first?.iconOnly).toBe(true);
    expect(first?.testId).toBe('staff-view-segment-agenda');
  });

  it('leads the chairs with everyone, each chair in its calendar colour', () => {
    const options = scopeChoicesOf(
      [{ id: IVAN, name: 'Иван Колев', avatarSrc: null, tone: 3 }],
      BG,
    );
    expect(options.map((option) => option.label)).toEqual([
      'Всички бръснари',
      'Иван Колев',
    ]);
    expect(options.map((option) => option.testId)).toEqual([
      'staff-scope-all',
      'staff-scope-ivan',
    ]);
    // Everyone has no colour of its own: its row wears the any-barber glyph.
    expect(options.map((option) => option.tone)).toEqual([null, 3]);
    expect(scopeChoicesOf([], EN)[0]?.label).toBe('All barbers');
  });

  it('faces the scope trigger with the scoped chair by the whole team’s catalogue — a barber who has left too — and with nobody for everyone', () => {
    const STEFAN = BarberId.of('stefan');
    // The team's catalogue: Ivan works, Stefan has left; nobody else.
    const catalogue = {
      barberName: (id: BarberId) =>
        id === IVAN ? 'Иван Колев' : id === STEFAN ? 'Стефан Петров' : null,
      barberAvatarSrc: (id: BarberId) =>
        id === STEFAN ? 'https://media.test/stefan.jpg' : null,
    };

    expect(scopeFaceOf(IVAN, catalogue)).toEqual({
      name: 'Иван Колев',
      avatarSrc: null,
    });
    expect(scopeFaceOf(STEFAN, catalogue)).toEqual({
      name: 'Стефан Петров',
      avatarSrc: 'https://media.test/stefan.jpg',
    });
    expect(scopeFaceOf(null, catalogue)).toBeNull();
    expect(scopeFaceOf(BarberId.of('nobody'), catalogue)).toBeNull();
  });
});

describe('the alerts’ answers', () => {
  it('words the discard’s destructive answer and its safe one', () => {
    expect(discardActionsOf(BG).map((action) => action.label)).toEqual([
      'Отхвърли',
      'Продължи редакцията',
    ]);
    expect(discardActionsOf(EN).map((action) => action.label)).toEqual([
      'Discard',
      'Keep Editing',
    ]);
    expect(discardActionsOf(BG)[0]?.role).toBe('destructive');
    expect(discardActionsOf(BG)[1]?.defaultAction).toBe(true);
  });

  it('words the zone notice’s one way out', () => {
    expect(zoneActionsOf(BG)[0]?.label).toBe('Затвори');
    expect(zoneActionsOf(EN)[0]?.label).toBe('Close');
  });
});

describe('the pill and the region', () => {
  it('names nothing before there is a day', () => {
    expect(periodLabelOf([], 'bg')).toBe('');
  });

  it('leads a day with its weekday', () => {
    expect(periodLabelOf([MONDAY], 'en')).toBe('Mon, Sep 28');
  });

  it('writes a period in the pill’s own grammar', () => {
    const days = [MONDAY, LocalDate.addDays(MONDAY, 2)];
    expect(periodLabelOf(days, 'bg')).toBe(
      `28 – ${periodLabelOf([days[1] as LocalDate], 'bg').split(', ')[1]}`,
    );
    expect(EN.gridRegion('Sep 28 – 30')).toBe('Schedule: Sep 28 – 30');
    expect(BG.gridRegion('28 – 30.09')).toBe('График: 28 – 30.09');
  });

  it('names the zone in en-GB, nothing while it is not known', () => {
    expect(zoneLabelOf(utcMs('2026-09-28T06:00:00Z'), null)).toBe('');
    expect(zoneLabelOf(utcMs('2026-09-28T06:00:00Z'), FIXTURE_TIME_ZONE)).toBe(
      'EEST',
    );
    expect(zoneLabelOf(utcMs('2026-12-28T06:00:00Z'), FIXTURE_TIME_ZONE)).toBe(
      'EET',
    );
  });
});

describe('a column’s head', () => {
  it('names a chair at three widths', () => {
    const head = chairColumnHead(IVAN, 'Иван Колев', true, 'a.jpg');
    expect(head).toMatchObject({
      id: IVAN,
      title: 'Иван Колев',
      shortTitle: 'Иван',
      initial: null,
      fullTitle: 'Иван Колев',
      dayNumber: null,
      isToday: true,
      avatarSrc: 'a.jpg',
    });
  });

  it('names a date three letters off the long weekday, with a title-case month', () => {
    const bg = dateColumnHead(MONDAY, false, 'bg');
    expect(bg.title).toBe('Пон');
    expect(bg.shortTitle).toBe('Пон');
    expect(bg.fullTitle).toBe('понеделник, 28 Септември');
    expect(bg.dayNumber).toBe(28);
    expect(bg.avatarSrc).toBeNull();
    const en = dateColumnHead(MONDAY, true, 'en');
    expect(en.title).toBe('Mon');
    expect(en.initial).toBe('M');
    expect(en.isToday).toBe(true);
  });

  it('abbreviates by slicing, not by Intl’s two-letter short', () => {
    expect(abbreviateWeekday('петък', 'bg')).toBe('Пет');
    expect(abbreviateWeekday('friday', 'en')).toBe('Fri');
  });
});

describe('the week strip’s cells', () => {
  it('builds nothing before the zone gives a today', () => {
    expect(weekCalendarOf(null, 'bg')).toEqual([]);
  });

  it.each([-92, 130])(
    'includes a deep link %i days away without moving the real today marker',
    (offset) => {
      const day = LocalDate.addDays(MONDAY, offset);
      const weeks = weekCalendarOf(MONDAY, 'bg', day);
      const cells = weeks.flatMap((week) => week.days);
      expect(weeks).toHaveLength(13);
      expect(weeks[4]?.key).toBe(LocalDate.startOfWeek(day));
      expect(cells.filter((cell) => cell.key === day)).toHaveLength(1);
      expect(cells.some((cell) => cell.today)).toBe(false);
    },
  );

  it('keeps the normal window when either edge day is selected', () => {
    const normal = weekCalendarOf(MONDAY, 'en');
    for (const days of [-28, 62]) {
      expect(
        weekCalendarOf(MONDAY, 'en', LocalDate.addDays(MONDAY, days)),
      ).toEqual(normal);
    }
  });

  it('runs thirteen whole weeks and marks today once', () => {
    const weeks = weekCalendarOf(MONDAY, 'en');
    expect(weeks).toHaveLength(13);
    expect(weeks.every((week) => week.days.length === 7)).toBe(true);
    const todays = weeks.flatMap((week) =>
      week.days.filter((day) => day.today),
    );
    expect(todays.map((day) => day.key)).toEqual([MONDAY]);
    expect(todays[0]).toMatchObject({ initial: 'M', number: '28' });
    // The button's name is the day as a person says it, never the key.
    expect(todays[0]?.name).toMatch(/^Monday, \p{L}+ 28$/u);
  });
});

describe('the sheets’ catalogue options', () => {
  const names = {
    findService: () => serviceFixture(),
    text: (localized: { readonly bg: string }) => localized.bg,
    price: ({ amountCents }: { readonly amountCents: number }) =>
      `${amountCents} ц`,
  };

  it('cuts an address to its street line', () => {
    expect(streetOf('бул. Витоша 1, София')).toBe('бул. Витоша 1');
    expect(streetOf('София')).toBe('София');
    expect(streetOf(', София')).toBe(', София');
  });

  it('names a shop, with its street as the second line', () => {
    const [shop] = shopOptionsOf([locationFixture()], names);
    expect(shop).toMatchObject({
      label: 'Център',
      address: 'бул. Витоша 1',
    });
  });

  it('offers a bare service once, at the chair’s terms', () => {
    const vm = serviceFixture();
    const [option, ...rest] = serviceOptionsOf([vm], IVAN, null, names);
    expect(rest).toEqual([]);
    expect(option).toMatchObject({
      id: vm.id,
      variantId: null,
      label: 'Класическо подстригване',
      serviceLabel: 'Класическо подстригване',
    });
    expect(option?.priceLabel).toBe(`${option?.priceCents} ц`);
  });

  it('offers a service with variants per variant, named both ways', () => {
    const short = ServiceVariantId.of('short');
    const service = serviceFixture({
      ...termsFixture(1500, 30),
      variants: [
        {
          variantId: short,
          variantIcon: null,
          name: textFixture('Short', 'Къса'),
          ...termsFixture(1500, 30),
        },
      ],
    });
    const options = serviceOptionsOf([service], IVAN, null, {
      ...names,
      findService: () => service,
    });
    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({
      id: `${service.id}:${short}`,
      variantId: short,
      label: 'Класическо подстригване · Къса',
      serviceLabel: 'Класическо подстригване',
      variantLabel: 'Къса',
    });
  });

  it('quotes a change scheduled from the visit’s day on, and the stored terms before it', () => {
    const stored = serviceFixture({ offerings: [] });
    const scheduled = serviceFixture({
      offerings: [],
      ...ServiceSchedule.of(localDate('2027-03-01'), {
        ...stored,
        priceCents: cents(4200),
      }),
    });
    const quoted = (day: LocalDate) =>
      serviceOptionsOf([scheduled], IVAN, day, {
        ...names,
        findService: () => scheduled,
      })[0]?.priceCents;
    expect(quoted(localDate('2027-02-28'))).toBe(stored.priceCents);
    expect(quoted(localDate('2027-03-01'))).toBe(4200);
  });

  it('names the add-ons offered beside each service, and none beside an add-on', () => {
    const fade = serviceFixture({ id: ServiceId.of('fade') });
    const wash = serviceFixture({ id: ServiceId.of('wash') });
    const pomade = serviceFixture({
      id: ServiceId.of('pomade'),
      ...ServiceAddOn.with([fade.id]),
    });
    const massage = serviceFixture({
      id: ServiceId.of('massage'),
      ...ServiceAddOn.withEvery(),
    });
    const optionsOf = (catalogue: readonly (typeof fade)[]) =>
      new Map(
        serviceOptionsOf(catalogue, IVAN, null, {
          ...names,
          findService: (id) => catalogue.find((service) => service.id === id),
        }).map((option) => [option.id, option] as const),
      );
    const options = optionsOf([fade, wash, pomade, massage]);
    expect(options.get('fade')).toMatchObject({
      upsellOnly: false,
      addOnIds: [pomade.id, massage.id],
    });
    expect(options.get('wash')?.addOnIds).toEqual([massage.id]);
    expect(options.get('pomade')).toMatchObject({
      upsellOnly: true,
      addOnIds: [],
    });
    // A service no add-on goes with offers none.
    expect(optionsOf([fade, wash, pomade]).get('wash')?.addOnIds).toEqual([]);
  });

  it('offers nothing for a service the list no longer holds', () => {
    expect(
      serviceOptionsOf([serviceFixture()], IVAN, null, {
        ...names,
        findService: () => undefined,
      }),
    ).toEqual([]);
  });
});
