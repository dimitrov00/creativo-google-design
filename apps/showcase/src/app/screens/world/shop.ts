import { BookingPolicy, E164 } from '@core/components';
import type {
  Appointment,
  Barber,
  BarberBusyDay,
  BarberSchedule,
  Course,
  Customer,
  Position,
  ScheduleException,
  Service,
  ServiceCategory,
  ShopEvent,
  ShopLocation,
} from '@core/entities';
import {
  LocalDate,
  ServiceCategoryId,
  ServiceId,
  UserId,
} from '@core/primitives';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_DEPARTURES,
  ANALYTICS_FIXTURE_LOCATIONS,
  ANALYTICS_FIXTURE_ROSTERS,
  ANALYTICS_FIXTURE_SHOPS,
  ANALYTICS_FIXTURE_VISITS,
  FIXTURE_EVENT_DAY,
  FIXTURE_IDS,
  FIXTURE_TODAY,
  analyticsFixtureBusyDays,
  at,
  barberFixture,
  courseOf,
  customerFixture,
  customerOf,
  positionOf,
  serviceFixture,
  shopEventOf,
  termsFixture,
  textFixture,
} from '@core/testing';
import { formatWallClock } from '@creativo/ui/wall-clock';
import { DataState } from './frame-settings';
import { onShowcaseDay } from './showcase-clock';

/**
 * THE SHOP A SCREEN READS — plain entities, the same structs the Firestore
 * adapters return. The lived-in shop is the analytics fixture month
 * (September 2026, read on Monday the 28th at 09:00 in Sofia): three
 * barbers at two shops, their rosters and departures, and a month of
 * visits, so the schedule, a client's history and the figures agree. The
 * empty shop is the same shop on its first day: its places and people, and
 * no visit, roster or service yet.
 *
 * Both are moved to the showcase's day (`showcase-clock.ts`): the fixtures'
 * Monday is today, every date of the shop moves with it, and the rosters
 * and opening hours turn with the weekdays, so the month reads the same
 * against today as it does against that Monday.
 */
export type Shop = {
  readonly locations: readonly ShopLocation[];
  readonly barbers: readonly Barber[];
  readonly categories: readonly ServiceCategory[];
  readonly services: readonly Service[];
  readonly schedules: readonly BarberSchedule[];
  readonly exceptions: readonly ScheduleException[];
  readonly busyDays: readonly BarberBusyDay[];
  readonly visits: readonly Appointment[];
  readonly customers: readonly Customer[];
  readonly policy: BookingPolicy;
  /** What the public pages and the content editor show: careers, courses, events. */
  readonly positions: readonly Position[];
  readonly courses: readonly Course[];
  readonly events: readonly ShopEvent[];
};

const { ivan, niko, maria } = ANALYTICS_FIXTURE_BARBERS;
const { centre, mladost } = ANALYTICS_FIXTURE_SHOPS;
const CUTS = FIXTURE_IDS.category;
const GROOMING = ServiceCategoryId.of('cat-grooming');

const LOCATION_NAMES = new Map([
  [centre, textFixture('Centre', 'Център')],
  [mladost, textFixture('Mladost', 'Младост')],
]);

const locations: readonly ShopLocation[] = ANALYTICS_FIXTURE_LOCATIONS.map(
  (location) => ({
    ...location,
    name: LOCATION_NAMES.get(location.id) ?? location.name,
  }),
);

const barbers: readonly Barber[] = [
  barberFixture({ id: ivan, locationIds: [centre, mladost], sortOrder: 0 }),
  barberFixture({
    id: niko,
    name: textFixture('Niko', 'Нико'),
    bio: textFixture('Fades and beards.', 'Фейдове и бради.'),
    yearsExperience: 5,
    locationIds: [mladost],
    sortOrder: 1,
  }),
  barberFixture({
    id: maria,
    name: textFixture('Maria', 'Мария'),
    title: textFixture('Senior stylist', 'Старши стилист'),
    bio: textFixture('Scissor work, long hair.', 'Ножица, дълга коса.'),
    yearsExperience: 12,
    locationIds: [centre],
    sortOrder: 2,
  }),
];

const everyone = (priceCents: number, minutes: number) =>
  [ivan, niko, maria].map((barberId) => ({
    barberId,
    overrides: [],
    ...termsFixture(priceCents, minutes),
  }));

const services: readonly Service[] = [
  serviceFixture({
    ...termsFixture(2800, 30),
    offerings: everyone(2800, 30),
    locationIds: [centre, mladost],
    popular: true,
  }),
  serviceFixture({
    id: ServiceId.of('svc-fade'),
    name: textFixture('Skin fade', 'Фейд'),
    description: textFixture('Clippers to the skin.', 'Машинка до кожата.'),
    ...termsFixture(3200, 45),
    offerings: everyone(3200, 45),
    locationIds: [centre, mladost],
    sortOrder: 1,
  }),
  serviceFixture({
    id: ServiceId.of('svc-scissor'),
    name: textFixture('Scissor cut', 'Подстригване с ножица'),
    description: textFixture('Scissors only.', 'Само с ножица.'),
    ...termsFixture(3500, 45),
    offerings: everyone(3500, 45),
    locationIds: [centre],
    sortOrder: 2,
  }),
  serviceFixture({
    id: ServiceId.of('svc-beard'),
    name: textFixture('Beard trim', 'Оформяне на брада'),
    description: textFixture('Shape and line.', 'Форма и контур.'),
    categoryId: GROOMING,
    ...termsFixture(1800, 20),
    offerings: everyone(1800, 20),
    locationIds: [centre, mladost],
    sortOrder: 3,
  }),
];

const categories: readonly ServiceCategory[] = [
  { id: CUTS, name: textFixture('Cuts', 'Подстригване'), sortOrder: 0 },
  { id: GROOMING, name: textFixture('Grooming', 'Брада'), sortOrder: 1 },
];

/** The fixture month's clients (its `CLIENTS`), each with a client record and a number. */
const CLIENT_NAMES: readonly (readonly [string, string, string])[] = [
  ['u-petar', 'Petar Ivanov', '+359888100201'],
  ['u-georgi', 'Georgi Dimitrov', '+359888100202'],
  ['u-stefan', 'Stefan Kolev', '+359888100203'],
  ['u-alex', 'Alex Marinov', '+359888100204'],
  ['u-dimo', 'Dimo Todorov', '+359888100205'],
  ['u-boris', 'Boris Hristov', '+359888100206'],
];

const customers: readonly Customer[] = CLIENT_NAMES.map(([raw, name]) => {
  const userId = UserId.of(raw);
  const searchName = name.toLowerCase();
  return customerFixture({
    id: customerOf(userId),
    userId,
    displayName: name,
    searchName,
    searchPrefixes: searchName
      .split(' ')
      .flatMap((word) => [1, 2, 3].map((n) => word.slice(0, n))),
  });
});

/**
 * The fixture visits carry no contact (the figures never read one); a shop's
 * visits do, so the schedule names who sits in each chair.
 */
const CONTACTS = new Map(
  CLIENT_NAMES.map(([raw, name, phone]) => [raw, { name, phone }]),
);
const visits: readonly Appointment[] = ANALYTICS_FIXTURE_VISITS.map((visit) => {
  const contact =
    visit.ownerUserId === null ? undefined : CONTACTS.get(visit.ownerUserId);
  return contact === undefined
    ? visit
    : {
        ...visit,
        contactName: contact.name,
        contactPhone: E164.of(contact.phone),
      };
});

const positions: readonly Position[] = [
  positionOf('pos-barber', { locationIds: [centre, mladost] }),
  positionOf('pos-apprentice', {
    title: textFixture('Apprentice barber', 'Чирак бръснар'),
    summary: textFixture(
      'Learn at the chair, three days a week',
      'Учиш на стола, три дни в седмицата',
    ),
    locationIds: [centre],
    sortOrder: 1,
  }),
];

/**
 * The scissor course's first day, six weeks out — Saturday 7 November on
 * the fixtures' Monday, moved to the showcase's day. Its label is the
 * shop's own words, so it is written from the moved day.
 */
const SCISSOR_STARTS = onShowcaseDay(LocalDate.addDays(FIXTURE_TODAY, 40));
const dayInWords = (locale: string) =>
  formatWallClock(SCISSOR_STARTS, null, locale, {
    day: 'numeric',
    month: 'long',
  });

const courses: readonly Course[] = [
  courseOf('course-fade'),
  courseOf('course-scissor', {
    title: textFixture('Scissor work', 'Работа с ножица'),
    description: textFixture(
      'Four Saturdays on classic shapes',
      'Четири съботи върху класическите форми',
    ),
    startsLabel: textFixture(
      `Starts ${dayInWords('en-GB')}`,
      `Започва на ${dayInWords('bg')}`,
    ),
    sortOrder: 1,
  }),
];

const events: readonly ShopEvent[] = [
  shopEventOf('event-open-chair', { locationId: centre }),
  shopEventOf('event-beard-night', {
    title: textFixture('Beard night', 'Вечер на брадата'),
    description: textFixture(
      'Trims, oils and a drink at Mladost',
      'Оформяне, масла и питие в Младост',
    ),
    localDate: LocalDate.addDays(FIXTURE_EVENT_DAY, 10),
    startMinutes: at(18),
    locationId: mladost,
    sortOrder: 1,
  }),
];

const LIVED_IN = onShowcaseDay<Shop>({
  locations,
  barbers,
  categories,
  services,
  schedules: ANALYTICS_FIXTURE_ROSTERS,
  exceptions: ANALYTICS_FIXTURE_DEPARTURES,
  busyDays: analyticsFixtureBusyDays(),
  visits,
  customers,
  policy: BookingPolicy.DEFAULT,
  positions,
  courses,
  events,
});

const EMPTY = onShowcaseDay<Shop>({
  locations,
  barbers,
  categories: [],
  services: [],
  schedules: [],
  exceptions: [],
  busyDays: [],
  visits: [],
  customers: [],
  policy: BookingPolicy.DEFAULT,
  positions: [],
  courses: [],
  events: [],
});

/**
 * The fixture month as the figures read it (`frame-ports.ts`, the
 * analytics pipeline), on the showcase's day: the same visits, departures,
 * rosters and shops as the lived-in shop, without the contacts and names a
 * screen adds.
 */
export const SHOP_MONTH = onShowcaseDay({
  visits: ANALYTICS_FIXTURE_VISITS,
  departures: ANALYTICS_FIXTURE_DEPARTURES,
  rosters: ANALYTICS_FIXTURE_ROSTERS,
  locations: ANALYTICS_FIXTURE_LOCATIONS,
});

/**
 * The shop behind `data`. Loading and failing are drawn over the lived-in
 * shop: the reads that would answer it never do, or answer an error
 * (`frame-ports.ts`), so the screen behind them is the real one.
 */
export function shopOf(data: DataState): Shop {
  return data === DataState.Empty ? EMPTY : LIVED_IN;
}
