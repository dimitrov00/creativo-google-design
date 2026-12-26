import {
  BookingPolicy,
  Seat,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { ClientStatsPolicy } from '@creativo/domains/customers/components';
import { E164 } from '@creativo/domains/foundation/components';
import { PolicyPassStamp } from '@creativo/domains/governance/components';
import {
  ServiceAddOn,
  ServiceLifecycle,
} from '@creativo/domains/catalog/components';
import { WriteAction } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type {
  Course,
  Position,
  ShopEvent,
} from '@creativo/domains/marketing/entities';
import type {
  Service,
  ServiceCategory,
  ServicePhoto,
} from '@creativo/domains/catalog/entities';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  AppointmentId,
  BarberBusyDayId,
  type CustomerId,
  LocalDate,
  ServiceCategoryId,
  ServiceId,
  UserId,
  defect,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { BarberPhotoSystem, TeamSystem } from '@creativo/domains/team/systems';
import { BusySystem } from '@creativo/domains/scheduling/systems';
import { ClientStatsSystem } from '@creativo/domains/customers/statistics';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { ServiceCoverSystem } from '@creativo/domains/catalog/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_DEPARTURES,
  ANALYTICS_FIXTURE_LOCATIONS,
  ANALYTICS_FIXTURE_ROSTERS,
  ANALYTICS_FIXTURE_SHOPS,
  ANALYTICS_FIXTURE_VISITS,
} from '@creativo/domains/analytics/testing';
import {
  FIXTURE_EVENT_DAY,
  courseOf,
  positionOf,
  shopEventOf,
} from '@creativo/domains/marketing/testing';
import {
  FIXTURE_IDS,
  FIXTURE_TODAY,
  customerOf,
  textFixture,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  at,
  barberFixture,
  seatFixture,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { customerFixture } from '@creativo/domains/identity/testing';
import { formatWallClock } from '@creativo/ui/foundations/formatting';
import { DataState } from './frame-settings';
import { SHOP_ZONE, SHOWCASE_CLOCK, onShowcaseDay } from './showcase-clock';
import { SHOP_ACTS } from './shop-acts';
import { shopGallery } from './shop-gallery';
import { type HeldChair, shopHistory } from './shop-history';

/**
 * THE SHOP A SCREEN READS — plain entities, the same structs the Firestore
 * adapters return. The lived-in shop is the analytics fixture month
 * (September 2026, read on Monday the 28th at 09:00 in Sofia): three
 * barbers at two shops, their rosters and departures, and a month of
 * visits, each telling one case the figures must get right — over the
 * shop's past (`shop-history.ts`): the weeks before it, worked by regulars
 * and new clients, so a month reads like a working shop's beside the one
 * before it, and today and tomorrow booked around the chairs the journeys
 * take. The schedule, the clients and the figures read the same visits. The empty shop is the same shop on its first day: its places and
 * people, and no visit, roster or service yet.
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
  /** The services' galleries (`servicePhotos`), and the visit photos some came from. */
  readonly servicePhotos: readonly ServicePhoto[];
  readonly appointmentPhotos: readonly AppointmentPhoto[];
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

const LOCATION_ADDRESSES = new Map([
  [
    mladost,
    textFixture(
      '12 Aleksandar Malinov Blvd, Sofia',
      'бул. Александър Малинов 12, София',
    ),
  ],
]);

const locations: readonly ShopLocation[] = ANALYTICS_FIXTURE_LOCATIONS.map(
  (location) => ({
    ...location,
    name: LOCATION_NAMES.get(location.id) ?? location.name,
    address: LOCATION_ADDRESSES.get(location.id) ?? location.address,
  }),
);

function portrait(barber: Barber, name: string): Barber {
  const media = BarberPhotoSystem.referenceOf(barber.id, name, 800, 1000);
  if (!media) defect('Invalid showcase portrait');
  const result = TeamSystem.setPhoto(barber, media, null);
  if (!result.ok) defect('Invalid showcase barber');
  return result.value;
}

function cover(id: ServiceId, name: string) {
  const media = ServiceCoverSystem.mediaOf(id, name, 1100, 1400);
  if (!media.ok) defect('Invalid showcase cover');
  return ServiceCoverSystem.coverOf(media.value);
}

const barbers: readonly Barber[] = [
  portrait(
    barberFixture({ id: ivan, locationIds: [centre, mladost], sortOrder: 0 }),
    'ivan.jpg',
  ),
  portrait(
    barberFixture({
      id: niko,
      name: textFixture('Niko', 'Нико'),
      bio: textFixture('Fades and beards.', 'Фейдове и бради.'),
      yearsExperience: 5,
      locationIds: [mladost],
      sortOrder: 1,
    }),
    'niko.jpg',
  ),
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
    ...cover(FIXTURE_IDS.service, 'classic-clippers.jpg'),
    ...termsFixture(2800, 30),
    offerings: everyone(2800, 30),
    locationIds: [centre, mladost],
  }),
  serviceFixture({
    id: ServiceId.of('svc-fade'),
    ...cover(ServiceId.of('svc-fade'), 'fade-styling.jpg'),
    name: textFixture('Skin fade', 'Фейд'),
    description: textFixture('Clippers to the skin.', 'Машинка до кожата.'),
    ...termsFixture(3200, 45),
    offerings: everyone(3200, 45),
    locationIds: [centre, mladost],
    sortOrder: 1,
  }),
  serviceFixture({
    id: ServiceId.of('svc-scissor'),
    ...cover(ServiceId.of('svc-scissor'), 'scissors-trim.jpg'),
    name: textFixture('Scissor cut', 'Подстригване с ножица'),
    description: textFixture('Scissors only.', 'Само с ножица.'),
    ...termsFixture(3500, 45),
    offerings: everyone(3500, 45),
    locationIds: [centre],
    sortOrder: 2,
  }),
  serviceFixture({
    id: ServiceId.of('svc-beard'),
    ...cover(ServiceId.of('svc-beard'), 'beard-shave.jpg'),
    name: textFixture('Beard trim', 'Оформяне на брада'),
    description: textFixture('Shape and line.', 'Форма и контур.'),
    categoryId: GROOMING,
    ...termsFixture(1800, 20),
    offerings: everyone(1800, 20),
    locationIds: [centre, mladost],
    sortOrder: 3,
  }),
  // Two new services before they are published (2026-12-18 ADR): the
  // Services page lists them, `/book` and the home page do not.
  serviceFixture({
    id: ServiceId.of('svc-kids'),
    name: textFixture('Kids cut', 'Детско подстригване'),
    description: textFixture('Up to twelve.', 'До дванадесет години.'),
    ...termsFixture(2000, 25),
    offerings: [],
    locationIds: [centre, mladost],
    sortOrder: 4,
    ...ServiceLifecycle.upcoming(LocalDate.addDays(FIXTURE_TODAY, 12)),
  }),
  serviceFixture({
    id: ServiceId.of('svc-hot-towel'),
    name: textFixture('Hot towel shave', 'Бръснене с гореща кърпа'),
    description: textFixture(
      'Razor and a hot towel.',
      'Бръснач и гореща кърпа.',
    ),
    categoryId: GROOMING,
    ...termsFixture(3000, 40),
    offerings: [],
    locationIds: [centre],
    sortOrder: 5,
    ...ServiceLifecycle.draft(),
  }),
  // Three add-ons (`docs/designs/catalogue-editor.md` «Add-ons»): never
  // booked on their own, offered right after a service, from its barber —
  // styling with every service, the rest with the ones named.
  serviceFixture({
    id: ServiceId.of('svc-styling'),
    name: textFixture('Styling with pomade', 'Стайлинг с помада'),
    description: textFixture(
      'Shaped and set to last the day.',
      'Оформяне, което държи цял ден.',
    ),
    ...termsFixture(800, 10),
    offerings: everyone(800, 10),
    locationIds: [centre, mladost],
    sortOrder: 6,
    ...ServiceAddOn.withEvery(),
  }),
  serviceFixture({
    id: ServiceId.of('svc-brows'),
    name: textFixture('Eyebrows and ears', 'Вежди и уши'),
    description: textFixture(
      'Brows shaped, ears tidied.',
      'Оформени вежди, почистени уши.',
    ),
    ...termsFixture(600, 10),
    offerings: everyone(600, 10),
    locationIds: [centre, mladost],
    sortOrder: 7,
    ...ServiceAddOn.with([
      FIXTURE_IDS.service,
      ServiceId.of('svc-fade'),
      ServiceId.of('svc-scissor'),
    ]),
  }),
  serviceFixture({
    id: ServiceId.of('svc-face-massage'),
    name: textFixture('Face massage', 'Масаж на лицето'),
    description: textFixture(
      'Hot towel and a slow massage.',
      'Гореща кърпа и бавен масаж.',
    ),
    categoryId: GROOMING,
    ...termsFixture(1200, 15),
    offerings: everyone(1200, 15),
    locationIds: [centre, mladost],
    sortOrder: 8,
    ...ServiceAddOn.with([ServiceId.of('svc-beard')]),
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

const storyCustomers: readonly Customer[] = CLIENT_NAMES.map(
  ([raw, name, number]) => {
    const userId = UserId.of(raw);
    const phone = E164.of(number);
    return customerFixture({
      id: customerOf(userId),
      userId,
      displayName: name,
      phone,
      // The keys the app writes, so the shop's clients are found as there.
      ...SearchFieldsSystem.searchFields(name, null, phone, null),
    });
  },
);

/**
 * The fixture visits carry no contact (the figures never read one); a shop's
 * visits do, so the schedule names who sits in each chair.
 */
const CONTACTS = new Map(
  CLIENT_NAMES.map(([raw, name, phone]) => [raw, { name, phone }]),
);
const storyVisits: readonly Appointment[] = [
  ...ANALYTICS_FIXTURE_VISITS.map((visit) => {
    const contact =
      visit.ownerUserId === null ? undefined : CONTACTS.get(visit.ownerUserId);
    return contact === undefined
      ? visit
      : {
          ...visit,
          contactName: contact.name,
          contactPhone: E164.of(contact.phone),
        };
  }),
  // Additional future visits for Petar so the Client Home upcoming-visits card
  // demonstrates both the featured closest visit and follow-up visit rows.
  ...[
    {
      id: 'sc-petar-ahead-2',
      day: LocalDate.addDays(FIXTURE_TODAY, 22),
      locationId: centre,
      barberId: ivan,
      serviceId: ServiceId.of('svc-fade'),
      startMinutes: at(11),
    },
    {
      id: 'sc-petar-ahead-3',
      day: LocalDate.addDays(FIXTURE_TODAY, 36),
      locationId: mladost,
      barberId: niko,
      serviceId: ServiceId.of('svc-beard'),
      startMinutes: at(15, 30),
    },
  ].map((spec) => {
    const petarId = UserId.of('u-petar');
    const petarCustomer = customerOf(petarId);
    const service =
      services.find((s) => s.id === spec.serviceId) ??
      defect(`showcase upcoming visit missing service ${spec.serviceId}`);
    const seat = seatFixture({
      barberId: spec.barberId,
      serviceId: spec.serviceId,
      startMinutes: spec.startMinutes,
      terms: Seat.termsOf(service, null),
      occupant: SeatOccupant.account(
        petarId,
        petarCustomer,
        SubjectRelationship.Self,
      ),
    });
    const utc = ZonedTimeSystem.toUtc(spec.day, spec.startMinutes, SHOP_ZONE);
    if (!utc.ok) defect(`showcase upcoming visit ${spec.id} fell in a DST gap`);
    return appointmentFixture({
      id: AppointmentId.of(spec.id),
      locationId: spec.locationId,
      ownerUserId: petarId,
      ownerCustomerId: petarCustomer,
      subjectCustomerIds: [petarCustomer],
      barberIds: [spec.barberId],
      busyKeys: [BusyKey.of(spec.barberId, spec.day)],
      localDate: spec.day,
      startMinutes: spec.startMinutes,
      endMinutes: Seat.endMinutes(seat),
      utcEpochMs: utc.value,
      contactName: 'Petar Ivanov',
      contactPhone: E164.of('+359888100201'),
      seats: [seat],
    });
  }),
];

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

/** The weeks of past before the story: the six-month view is full on any day of a month. */
const HISTORY_WEEKS = 27;

/** How often each service is asked for: the classic cut most, scissor work least. */
const ASKED = new Map<ServiceId, number>([
  [FIXTURE_IDS.service, 4],
  [ServiceId.of('svc-fade'), 3],
  [ServiceId.of('svc-beard'), 2],
  [ServiceId.of('svc-scissor'), 1],
]);
/** What clients have booked: the published services sold on their own. */
const MENU: readonly Service[] = services.flatMap((service) =>
  ServiceLifecycle.isPublished(service) && !service.upsellOnly
    ? Array.from({ length: ASKED.get(service.id) ?? 1 }, () => service)
    : [],
);

/** Once, on first use: the history is a few thousand visits, built only for a phone that opens the shop. */
function once<T>(make: () => T): () => T {
  let made: { readonly value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

/** One busy-day document per barber-day a live visit holds, as the server's rebuild writes it. */
function busyDaysOf(visits: readonly Appointment[]): readonly BarberBusyDay[] {
  const byKey = new Map<BusyKey, Appointment[]>();
  for (const visit of visits) {
    for (const key of visit.busyKeys) {
      const held = byKey.get(key) ?? [];
      held.push(visit);
      byKey.set(key, held);
    }
  }
  const days: BarberBusyDay[] = [];
  for (const [key, held] of byKey) {
    const write = BusySystem.rebuild(key, held, (date) =>
      ZonedTimeSystem.startOfLocalDay(date, SHOP_ZONE),
    );
    if (write === null || write.writeAction !== WriteAction.Set) continue;
    days.push({ id: BarberBusyDayId.of(key), ...write.body } as BarberBusyDay);
  }
  return days;
}

/**
 * The chairs the journeys' acts book (`shop-acts.ts`), on the fixtures' days:
 * the history books around them, so every journey replayed over this shop
 * finds its slot free.
 */
function heldByActs(): readonly HeldChair[] {
  return Object.values(SHOP_ACTS).flatMap((act) =>
    act.callable === Callables.CommitBooking
      ? act.input.seats.map((seat) => ({
          barberId: seat.barberId,
          localDate: LocalDate.addDays(
            act.input.localDate,
            -SHOWCASE_CLOCK.shiftDays,
          ),
          startMinutes: seat.startMinutes,
          durationMinutes:
            services.find((service) => service.id === seat.serviceId)
              ?.durationMinutes ??
            defect(
              `an act books ${seat.serviceId}, which the shop does not sell`,
            ),
        }))
      : [],
  );
}

const livedIn = once((): Shop => {
  const history = shopHistory({
    fromLocalDate: LocalDate.addDays(FIXTURE_TODAY, -7 * HISTORY_WEEKS),
    untilLocalDate: FIXTURE_TODAY,
    rosters: ANALYTICS_FIXTURE_ROSTERS,
    departures: ANALYTICS_FIXTURE_DEPARTURES,
    locations: locations.filter(
      (location) => location.id === centre || location.id === mladost,
    ),
    menu: MENU,
    story: ANALYTICS_FIXTURE_VISITS,
    held: heldByActs(),
    womenPercent: new Map([[maria, 60]]),
    timeZone: SHOP_ZONE,
  });
  const visits = [...history.visits, ...storyVisits];
  const gallery = shopGallery(storyVisits, storyCustomers);
  return onShowcaseDay<Shop>({
    locations,
    barbers,
    categories,
    services,
    schedules: ANALYTICS_FIXTURE_ROSTERS,
    exceptions: ANALYTICS_FIXTURE_DEPARTURES,
    busyDays: busyDaysOf(visits),
    visits,
    customers: [...gallery.customers, ...history.customers],
    servicePhotos: gallery.servicePhotos,
    appointmentPhotos: gallery.appointmentPhotos,
    policy: BookingPolicy.DEFAULT,
    positions,
    courses,
    events,
  });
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
  servicePhotos: [],
  appointmentPhotos: [],
  policy: BookingPolicy.DEFAULT,
  positions: [],
  courses: [],
  events: [],
});

/** What the figures read (`frame-ports.ts`, the analytics pipeline). */
export type ShopFigures = {
  readonly visits: readonly Appointment[];
  readonly departures: readonly ScheduleException[];
  readonly rosters: readonly BarberSchedule[];
  readonly locations: readonly ShopLocation[];
  /** Each client's projection as the server keeps it: whom and where they first came to. */
  readonly clientStats: readonly ClientStatsRecord[];
};

/**
 * The lived-in shop as the figures read it: its visits, departures,
 * rosters and shops, and each client's stats as the projection would hold
 * them at the showcase's now (`ClientStatsSystem.stats`, the pure part of
 * `projectClientStats`) — so a month's new clients are counted as the
 * server counts them.
 */
export const shopFigures = once((): ShopFigures => {
  const shop = livedIn();
  const now = ZonedTimeSystem.shopNow(SHOWCASE_CLOCK.nowUtcMs, SHOP_ZONE);
  const policy = ClientStatsPolicy.forBooking(shop.policy);
  const byClient = new Map<CustomerId, Appointment[]>();
  for (const visit of shop.visits) {
    for (const id of visit.subjectCustomerIds) {
      const theirs = byClient.get(id) ?? [];
      theirs.push(visit);
      byClient.set(id, theirs);
    }
  }
  return {
    visits: shop.visits,
    departures: shop.exceptions,
    rosters: shop.schedules,
    locations: shop.locations,
    clientStats: shop.customers.map((customer) => ({
      id: customer.id,
      customerId: customer.id,
      ...ClientStatsSystem.stats(
        customer.id,
        byClient.get(customer.id) ?? [],
        policy,
        now,
      ),
      version: 1,
      updatedAtUtcMs: SHOWCASE_CLOCK.nowUtcMs,
      ...PolicyPassStamp.NONE,
    })),
  };
});

/**
 * The shop behind `data`. Loading and failing are drawn over the lived-in
 * shop: the reads that would answer it never do, or answer an error
 * (`frame-ports.ts`), so the screen behind them is the real one.
 */
export function shopOf(data: DataState): Shop {
  return data === DataState.Empty ? EMPTY : livedIn();
}
