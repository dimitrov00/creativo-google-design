import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  SeatLabel,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import {
  AppointmentId,
  BarberId,
  CustomerId,
  type LocalDate,
  ServiceId,
  ServiceVariantId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { SameAgainSystem } from '@creativo/domains/booking/systems';
import {
  FIXTURE_NOW,
  deepFreeze,
  localDate,
} from '@creativo/domains/contracts/testing';
import {
  FIXTURE_TERMS,
  appointmentFixture,
  barberFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { pluralForm } from '@creativo/infrastructure/i18n';
import type { VisitLookup } from '@creativo/features/visit-browser';
import { sameAgainVm } from './same-again.presenter';
import type { SameAgainWords } from './same-again.vm';

type Lang = 'bg' | 'en';

/** The app's own catalogue, read from the i18n library's assets. */
function catalogue(lang: Lang): unknown {
  return JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
      ),
      'utf8',
    ),
  );
}

/** A key of the catalogue, its `{{params}}` filled — a missing key fails the spec. */
function translator(lang: Lang) {
  const tree = catalogue(lang);
  return (key: string, params: Readonly<Record<string, string>> = {}) => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (node, part) =>
          node !== null && typeof node === 'object'
            ? new Map(Object.entries(node)).get(part)
            : undefined,
        tree,
      );
    if (typeof value !== 'string') throw new Error(`missing word ${key}`);
    const filled = new Map(Object.entries(params));
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
      String(filled.get(name) ?? ''),
    );
  };
}

/** The card's words as the Home reads them (`client-account.ts`). */
function wordsOf(lang: Lang): SameAgainWords {
  const t = translator(lang);
  return {
    lastVisit: (date) => t('account.sameAgain.lastVisit', { date }),
    upcomingVisit: (date) => t('account.sameAgain.upcomingVisit', { date }),
    withBarber: (name) => t('account.sameAgain.withBarber', { name }),
    withBarberUnnamed: t('account.sameAgain.withBarberUnnamed'),
    anyBarber: t('account.sameAgain.anyBarber'),
    forYou: t('account.sameAgain.forYou'),
    forGuest: (name) => t('account.sameAgain.forGuest', { name }),
    barberAway: (names, count) =>
      t(`account.sameAgain.barberAway.${pluralForm(count, lang)}`, { names }),
    barberAwayUnnamed: t('account.sameAgain.barberAwayUnnamed'),
    serviceGone: (names, count) =>
      t(`account.sameAgain.serviceGone.${pluralForm(count, lang)}`, { names }),
    serviceGoneUnnamed: t('account.sameAgain.serviceGoneUnnamed'),
    notesTitle: t('account.sameAgain.notesTitle'),
    book: t('account.sameAgain.book'),
  };
}

const ME = UserId.of('u-me');
const IVAN = barberFixture().id;
const NIKO = BarberId.of('b-niko');
const CUT = serviceFixture().id;
const KIDS = ServiceId.of('svc-kids');
const BEARD = ServiceId.of('svc-beard');
const LONG = ServiceVariantId.of('var-long');

const NAMES: Readonly<Record<Lang, Readonly<Record<string, string>>>> = {
  bg: {
    [IVAN]: 'Иван',
    [NIKO]: 'Нико',
    [CUT]: 'Подстригване',
    [KIDS]: 'Детско подстригване',
    [BEARD]: 'Брада',
    [LONG]: 'Дълга коса',
  },
  en: {
    [IVAN]: 'Ivan',
    [NIKO]: 'Niko',
    [CUT]: 'Haircut',
    [KIDS]: 'Kids’ cut',
    [BEARD]: 'Beard',
    [LONG]: 'Long hair',
  },
};

function lookupOf(lang: Lang, faces: Record<string, string> = {}): VisitLookup {
  const names = new Map(Object.entries(lang === 'bg' ? NAMES.bg : NAMES.en));
  return {
    serviceName: (id) => names.get(id) ?? null,
    variantName: (_, variantId) => names.get(variantId) ?? null,
    barberName: (id) => names.get(id) ?? null,
    barberAvatarSrc: (id) => new Map(Object.entries(faces)).get(id) ?? null,
    locationName: () => null,
    locationCount: 1,
  };
}

const mine = SeatOccupant.account(
  ME,
  CustomerId.of('cus_me'),
  SubjectRelationship.Self,
);

function visitOf(
  day: LocalDate,
  seats: readonly ReturnType<typeof seatFixture>[],
): Appointment {
  return appointmentFixture({
    id: AppointmentId.of('appt_last'),
    localDate: day,
    seats,
  });
}

/** The card for `visit` against a catalogue that lists `barbers` and every service named. */
function cardOf(
  visit: Appointment,
  lang: Lang,
  options: {
    readonly barbers?: readonly BarberId[];
    readonly services?: readonly ServiceId[];
    readonly now?: ShopNow;
    readonly faces?: Record<string, string>;
    readonly covers?: Record<string, string>;
  } = {},
) {
  const barbers = (options.barbers ?? [IVAN, NIKO]).map((id) =>
    barberFixture({ id }),
  );
  const services = (options.services ?? [CUT, KIDS, BEARD]).map((id) =>
    serviceFixture({
      id,
      offerings: [],
      variants: [
        {
          variantId: LONG,
          variantIcon: null,
          name: { bg: 'Дълга коса', en: 'Long hair' },
          ...FIXTURE_TERMS,
        },
      ],
    }),
  );
  const reach = SameAgainSystem.reachOf(visit.seats, barbers, services);
  return sameAgainVm({
    source: visit,
    bookerName: 'Ана Петрова',
    bookerAvatarSrc: 'ana.jpg',
    reach,
    layout: SameAgainSystem.layoutOf(visit.seats, reach, ME, (n) =>
      lang === 'bg' ? `Гост ${n}` : `Guest ${n}`,
    ),
    now: options.now ?? FIXTURE_NOW,
    locale: lang,
    words: wordsOf(lang),
    lookup: lookupOf(lang, options.faces),
    coverSrc: (id) =>
      new Map(Object.entries(options.covers ?? {})).get(id) ?? null,
  });
}

describe('sameAgainVm — «Запази пак», worded so nobody has to guess', () => {
  const thisYear = localDate(`${FIXTURE_NOW.localDate.slice(0, 4)}-03-06`);
  const lastYear = localDate(
    `${Number(FIXTURE_NOW.localDate.slice(0, 4)) - 1}-11-28`,
  );
  const ahead = localDate(`${FIXTURE_NOW.localDate.slice(0, 4)}-12-14`);
  const ivan = {
    withWhom: 'с Иван',
    name: 'Иван',
    avatarSrc: null,
    anyBarber: false,
  };

  it('says the day as the last visit, the year only when it is another', () => {
    const one = visitOf(thisYear, [seatFixture({ occupant: mine })]);
    expect(cardOf(one, 'bg')?.when).toBe('Последно посещение: 6 март');
    expect(cardOf(one, 'en')?.when).toBe('Last visit: March 6');
    const old = visitOf(lastYear, [seatFixture({ occupant: mine })]);
    expect(cardOf(old, 'bg')?.when).toMatch(
      /^Последно посещение: 28 ноември \d{4}\s?г\.$/,
    );
    expect(cardOf(old, 'en')?.when).toMatch(/^Last visit: November 28, \d{4}$/);
  });

  it('a visit still ahead is said as the upcoming one, never the last', () => {
    const booked = visitOf(ahead, [seatFixture({ occupant: mine })]);
    expect(cardOf(booked, 'bg')?.when).toBe('Предстоящ час: 14 декември');
    expect(cardOf(booked, 'en')?.when).toBe(
      'Upcoming appointment: December 14',
    );
  });

  it('one person, one barber: each service with its own picture and variant, the barber said once', () => {
    const visit = visitOf(thisYear, [
      seatFixture({ occupant: mine, variantId: LONG }),
      seatFixture({ occupant: mine, serviceId: BEARD }),
    ]);
    const card = cardOf(visit, 'bg', {
      faces: { [IVAN]: 'ivan.jpg' },
      covers: { [CUT]: 'cut.jpg', [BEARD]: 'beard.jpg' },
    });
    expect(card?.visitId).toBe('appt_last');
    expect(card?.people).toEqual([
      {
        forWhom: null,
        name: 'Ана Петрова',
        avatarSrc: 'ana.jpg',
        groups: [
          {
            services: [
              {
                name: 'Подстригване',
                coverSrc: 'cut.jpg',
                variant: 'Дълга коса',
              },
              { name: 'Брада', coverSrc: 'beard.jpg', variant: null },
            ],
            barber: null,
          },
        ],
      },
    ]);
    expect(card?.barber).toEqual({ ...ivan, avatarSrc: 'ivan.jpg' });
    expect(card?.notes).toEqual([]);
    expect(card?.book).toBe('Запази пак');
    expect(cardOf(visit, 'en')?.barber?.withWhom).toBe('with Ivan');
    expect(cardOf(visit, 'en')?.book).toBe('Book again');
  });

  it('one person, two barbers: each group says its own barber', () => {
    const visit = visitOf(thisYear, [
      seatFixture({ occupant: mine }),
      seatFixture({ occupant: mine, serviceId: BEARD, barberId: NIKO }),
    ]);
    const card = cardOf(visit, 'bg');
    expect(card?.barber).toBeNull();
    expect(
      card?.people[0]?.groups.map((group) => group.barber?.withWhom),
    ).toEqual(['с Иван', 'с Нико']);
  });

  it('a party with one barber: each person named, the barber said once under all', () => {
    const visit = visitOf(thisYear, [
      seatFixture({ occupant: mine }),
      seatFixture({
        occupant: SeatOccupant.anonymous(SeatLabel.of('Мартин')),
        serviceId: KIDS,
      }),
    ]);
    const bg = cardOf(visit, 'bg');
    expect(bg?.people.map(({ name, avatarSrc }) => [name, avatarSrc])).toEqual([
      ['Ана Петрова', 'ana.jpg'],
      ['Мартин', null],
    ]);
    expect(bg?.people.map((person) => person.forWhom)).toEqual([
      'За теб',
      'За Мартин',
    ]);
    expect(bg?.barber).toEqual(ivan);
    expect(cardOf(visit, 'en')?.people.map((p) => p.forWhom)).toEqual([
      'For you',
      'For Мартин',
    ]);
  });

  it('a party with two barbers: each person’s barber under their services', () => {
    const visit = visitOf(thisYear, [
      seatFixture({ occupant: mine }),
      seatFixture({
        occupant: SeatOccupant.anonymous(SeatLabel.of('Мартин')),
        serviceId: KIDS,
        barberId: NIKO,
      }),
    ]);
    const card = cardOf(visit, 'bg');
    expect(card?.barber).toBeNull();
    expect(
      card?.people.map((person) => [
        person.forWhom,
        person.groups[0]?.barber?.withWhom,
      ]),
    ).toEqual([
      ['За теб', 'с Иван'],
      ['За Мартин', 'с Нико'],
    ]);
  });

  it('a barber who left: the first available one, the notice says why', () => {
    const visit = visitOf(thisYear, [seatFixture({ occupant: mine })]);
    const bg = cardOf(visit, 'bg', { barbers: [NIKO] });
    expect(bg?.barber).toEqual({
      withWhom: 'с първия свободен бръснар',
      name: '',
      avatarSrc: null,
      anyBarber: true,
    });
    expect(bg?.notes).toEqual([
      'Иван вече не приема онлайн часове, затова ще избереш час при друг бръснар.',
    ]);
    expect(bg?.notesTitle).toBe('Какво ще е различно');
    const en = cardOf(visit, 'en', { barbers: [NIKO] });
    expect(en?.notes).toEqual([
      'Ivan no longer takes online bookings, so you’ll pick a time with another barber.',
    ]);
    expect(en?.notesTitle).toBe('What’s different this time');
  });

  it('a service no longer offered: left out of the card, named in the notice', () => {
    const visit = visitOf(thisYear, [
      seatFixture({ occupant: mine }),
      seatFixture({ occupant: mine, serviceId: BEARD }),
    ]);
    const bg = cardOf(visit, 'bg', { services: [CUT] });
    expect(bg?.people[0]?.groups[0]?.services).toEqual([
      { name: 'Подстригване', coverSrc: null, variant: null },
    ]);
    expect(bg?.notes).toEqual([
      'Брада вече не се предлага и няма да е в новия час.',
    ]);
    expect(cardOf(visit, 'en', { services: [CUT] })?.notes).toEqual([
      'Beard is no longer offered, so it won’t be in the new booking.',
    ]);
  });

  it('nothing left to book: no card', () => {
    const visit = visitOf(thisYear, [seatFixture({ occupant: mine })]);
    expect(cardOf(visit, 'bg', { services: [] })).toBeNull();
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visit = deepFreeze(
      visitOf(thisYear, [seatFixture({ occupant: mine, variantId: LONG })]),
    );
    expect(cardOf(visit, 'bg')).toEqual(cardOf(visit, 'bg'));
  });
});
