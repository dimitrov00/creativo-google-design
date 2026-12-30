import {
  AddOnSystem,
  OfferingPriceSystem,
  ServiceScheduleSystem,
} from '@creativo/domains/catalog/systems';
import { BarberToneSystem } from '@creativo/domains/team/systems';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import type { Money } from '@creativo/domains/foundation/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import {
  type BarberId,
  LocalDate,
  type ServiceId,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type {
  UiChoiceOption,
  UiSegment,
} from '@creativo/ui/selection-and-input';
import type { UiIconName } from '@creativo/ui/foundations';
import type { UiAlertAction } from '@creativo/ui/presentation';
import {
  formatDayPill,
  formatDayPillRange,
  formatWallClock,
  formatZoneName,
  wallClockParts,
} from '@creativo/ui/foundations/formatting';
import { firstNameOf } from '@creativo/features/visit-browser';
import type { GridColumn } from '../time-grid/staff-time-grid';
import type {
  VisitEditorServiceOption,
  VisitEditorShopOption,
} from '../visit-editor/staff-visit-editor';
import { StaffView } from '../store/staff-day-geometry';
import {
  DiscardAnswer,
  SCOPE_ALL,
  type ScopeChoiceVm,
  type StaffTranslate,
} from './staff-day.vm';

/*
 * THE PAGE'S CHROME, WORDED (Law 10): the toolbar's pills and menus, a grid
 * column's head, the week strip's labels, the sheets' option lists. Pure — the
 * words, the catalogue's names and the locale arrive as inputs, and the page
 * calls these inside its `computed()`s. What a menu offers for sale is
 * `OfferingPriceSystem`'s; these name it.
 */

/** The catalogue as a presenter reads it — the page's live lookups. */
export interface StaffCatalogNames {
  readonly findService: (id: ServiceId) => Service | undefined;
  /** A localized pair in the reader's language (`CatalogWording.text`). */
  readonly text: (localized: LocalizedText) => string;
}

/** The chrome's words from the catalogue, read once. */
export interface StaffChromeWords {
  /** «Списък» — `staff.day.view.<id>`. */
  readonly viewName: (view: string) => string;
  /** «Всички бръснари» — `staff.day.scopeAll`. */
  readonly scopeAll: string;
  /** «Отхвърли» — `staff.visit.discard`. */
  readonly discard: string;
  /** «Продължи редакцията» — `staff.visit.keepEditing`. */
  readonly keepEditing: string;
  /** «Затвори» — `staff.day.cancelDismiss`. */
  readonly dismiss: string;
  /** The scroller's accessible name — `staff.day.gridRegion`. */
  readonly gridRegion: (period: string) => string;
}

/** The chrome's words, from the catalogue as it stands. */
export function staffChromeWordsOf(
  translate: StaffTranslate,
): StaffChromeWords {
  return {
    viewName: (view) => translate(`staff.day.view.${view}`),
    scopeAll: translate('staff.day.scopeAll'),
    discard: translate('staff.visit.discard'),
    keepEditing: translate('staff.visit.keepEditing'),
    dismiss: translate('staff.day.cancelDismiss'),
    gridRegion: (period) => translate('staff.day.gridRegion', { period }),
  };
}

/** The street line of a postal address — everything before its first comma. */
export function streetOf(address: string): string {
  const street = address.split(',')[0]?.trim() ?? '';
  return street.length > 0 ? street : address;
}

/**
 * THE SHOPS the «Салон» row offers — every active location, named in the
 * reader's language, pinned by its coordinates, with its STREET line as
 * the row's second line: the address up to its first comma. The city is
 * where the staff already are, and the row has two lines to spend.
 */
export function shopOptionsOf(
  locations: readonly ShopLocation[],
  names: Pick<StaffCatalogNames, 'text'>,
): readonly VisitEditorShopOption[] {
  return locations.map((location) => ({
    id: location.id,
    label: names.text(location.name),
    address: streetOf(names.text(location.address)),
    lat: location.latitude,
    lng: location.longitude,
  }));
}

/** What the service options are named and priced by. */
export interface ServiceOptionNames extends StaffCatalogNames {
  /** «28,00 €» — the client's catalogue's wording (`CatalogWording.price`). */
  readonly price: (money: Money) => string;
}

/**
 * The chair's menu: each service the catalogue still holds, an option per
 * offer. Which offers the chair's menu holds, at the terms the server
 * resolves, is `OfferingPriceSystem.offersOf`: the cents, the currency and the
 * minutes straight off `ServiceTerms` (D-10.3); the LABEL is those cents in
 * their own currency, worded as the client's catalogue words them. On the
 * visit's day `localDate` (`ServiceScheduleSystem.asOf`): a change
 * scheduled from it on is what the server charges a seat added there;
 * `null` (no day yet) quotes the stored terms. Each option says whether it
 * is an add-on and names the add-ons offered beside it
 * (`AddOnSystem.offeredWith`, over the services listed here).
 */
export function serviceOptionsOf(
  services: readonly {
    readonly id: ServiceId;
    readonly name: LocalizedText;
    readonly coverSrc?: string;
  }[],
  barberId: BarberId,
  localDate: LocalDate | null,
  names: ServiceOptionNames,
): readonly VisitEditorServiceOption[] {
  // The stored services once: the add-on links are read off them.
  const catalogue: Service[] = [];
  for (const vm of services) {
    const stored = names.findService(vm.id);
    if (stored !== undefined) catalogue.push(stored);
  }
  return services.flatMap((vm): VisitEditorServiceOption[] => {
    const stored = names.findService(vm.id);
    // The VM is the entity's own (`serviceVms` maps `services`); one the list
    // no longer holds has no terms to quote.
    if (stored === undefined) return [];
    const service =
      localDate === null
        ? stored
        : ServiceScheduleSystem.asOf(stored, localDate);
    const name = names.text(vm.name);
    // Which add-ons go beside it is `AddOnSystem`'s answer; the link is
    // never drafted or scheduled, so the stored service holds it.
    const addOnIds = AddOnSystem.offeredWith(stored, catalogue).map(
      (addOn) => addOn.id,
    );
    return OfferingPriceSystem.offersOf(service, barberId).map(
      ({ variant, terms }): VisitEditorServiceOption => {
        const priced = {
          coverSrc: vm.coverSrc ?? null,
          minutes: terms.durationMinutes,
          priceCents: terms.priceCents,
          currency: terms.currency,
          priceLabel: names.price({
            amountCents: terms.priceCents,
            currency: terms.currency,
          }),
          upsellOnly: stored.upsellOnly,
          addOnIds,
        };
        return variant === null
          ? {
              id: vm.id,
              serviceId: service.id,
              variantId: null,
              label: name,
              serviceLabel: name,
              ...priced,
            }
          : {
              id: `${vm.id}:${variant.variantId}`,
              serviceId: service.id,
              variantId: variant.variantId,
              label: `${name} · ${names.text(variant.name)}`,
              serviceLabel: name,
              variantLabel: names.text(variant.name),
              ...priced,
            };
      },
    );
  });
}

/**
 * "петък" → "Пет", "friday" → "Fri".
 *
 * THREE letters off the long name, not `Intl`'s `short`. English's short IS
 * three ("Fri"), but Bulgarian's is two ("пт") by CLDR convention — which read
 * as a different, terser system beside the reference. Slicing the long form
 * gives the idiomatic Bulgarian abbreviation (пон/вто/сря/чет/пет/съб/нед) and
 * leaves English exactly where it already was.
 */
export function abbreviateWeekday(long: string, locale: string): string {
  const three = long.slice(0, 3);
  return three.charAt(0).toLocaleUpperCase(locale) + three.slice(1);
}

function weekdayLabel(dayKey: LocalDate, locale: string): string {
  return abbreviateWeekday(
    formatTitled(dayKey, { weekday: 'long' }, locale),
    locale,
  );
}

/**
 * The weekday's one-letter form — the week strip's own, from the same
 * `Intl` narrow formatter, so a date column too narrow for a word writes
 * its day the way the strip above it does (never a second formatter: the
 * pickers may not differ in facts, 2026-09-04).
 */
function weekdayInitial(dayKey: LocalDate, locale: string): string {
  return formatWallClock(dayKey, null, locale, { weekday: 'narrow' });
}

/**
 * Format, with the MONTH capitalised.
 *
 * Bulgarian writes month names lowercase in prose ("7 август"), and `Intl`
 * follows the language. A heading is not prose — the reference's `May` is
 * title case, and "7 Август" reads as a label rather than a sentence
 * fragment. Only the month part is touched, so the day number and any
 * separators come back untouched, and English (already capitalised) is
 * unchanged.
 */
function formatTitled(
  at: LocalDate,
  options: Intl.DateTimeFormatOptions,
  locale: string,
): string {
  return wallClockParts(at, null, locale, options)
    .map((part) =>
      part.type === 'month'
        ? part.value.charAt(0).toLocaleUpperCase(locale) + part.value.slice(1)
        : part.value,
    )
    .join('');
}

/** A column's head — everything but what it holds. */
export type GridColumnHead = Omit<GridColumn, 'events' | 'open'>;

/**
 * A CHAIR's column head.
 *
 * THE HEAD AT THREE WIDTHS (2026-09-23, §4): the first name where the whole
 * one would truncate, the portrait alone below that; the whole name stays on
 * the accessible label.
 */
export function chairColumnHead(
  barberId: BarberId,
  name: string,
  isToday: boolean,
  avatarSrc: string | null,
): GridColumnHead {
  return {
    id: barberId,
    title: name,
    shortTitle: firstNameOf(name),
    initial: null,
    fullTitle: name,
    detail: null,
    dayNumber: null,
    isToday,
    avatarSrc,
  };
}

/**
 * A DATE's column head: the short weekday beside the capsule while the column
 * can carry a word; the weekday's INITIAL over it below that — the same narrow
 * form the week strip writes, from the same formatter (§4). The long date is
 * the accessible name at every width.
 */
export function dateColumnHead(
  dayKey: LocalDate,
  isToday: boolean,
  locale: string,
): GridColumnHead {
  return {
    id: dayKey,
    title: weekdayLabel(dayKey, locale),
    shortTitle: weekdayLabel(dayKey, locale),
    initial: weekdayInitial(dayKey, locale),
    fullTitle: formatTitled(
      dayKey,
      { weekday: 'long', day: 'numeric', month: 'long' },
      locale,
    ),
    detail: null,
    dayNumber: LocalDate.parts(dayKey).day,
    isToday,
    avatarSrc: null,
  };
}

/**
 * The zone abbreviation every time on this surface is stated in — "EEST"
 * in summer, "EET" in winter, resolved rather than hardcoded so it stays
 * true across the changeover (`formatZoneName`, the shared cached face; the
 * `en-GB` abbreviation whatever the reader's language).
 */
export function zoneLabelOf(
  nowUtcMs: UtcEpochMs,
  zone: TimeZone | null,
): string {
  return zone === null ? '' : formatZoneName(nowUtcMs, zone, 'en-GB');
}

/**
 * The period said twice: whole, for the grid's region, and for the day
 * pill — `null` for one day, whose pill words its own date and steps down
 * to «вт, 15» where «вт, 15.12» will not fit (a period has no shorter
 * name the pill could know, so the range is said for it).
 */
export function periodLabelsOf(
  days: readonly LocalDate[],
  locale: string,
): { readonly period: string; readonly pill: string | null } {
  const period = periodLabelOf(days, locale);
  return { period, pill: days.length > 1 ? period : null };
}

/**
 * «ср, 9.09» for a day; «21 – 27.09» for a period — the pill's ONE
 * numeric grammar for both (2026-09-23, the grid views' design record
 * §9). The range used to be written in the long month («23 – 25
 * Септември») for a headline segment that no longer exists, and in the
 * pill it pushed the search and the chair picker off a 390px bar.
 */
export function periodLabelOf(
  days: readonly LocalDate[],
  locale: string,
): string {
  const first = days[0];
  // NO DAYS YET — a cold load before the shop's zone is read, when there
  // is no "today" to anchor a period on. The canvas binds its region
  // label off this before `store.ready()`, so it names nothing rather
  // than formatting a day that is not there (it threw on every load).
  if (first === undefined) return '';
  if (days.length <= 1) {
    /*
     * ⚠ THE WEEKDAY LEADS. (owner ruling 2026-09-04)
     *
     * This read `4 Септември` while the visit sheet's pill two taps away
     * read `пт, 4.09` — the same date, and one of them never said which
     * day of the week it was. The two pickers may differ in DENSITY, a
     * page title against a field value, and Apple's own apps do exactly
     * that; they must not differ in FACTS. In a barbershop a Saturday is
     * not a Tuesday, and the day a barber is standing in was the one
     * thing this label left out.
     */
    // The pill's own grammar — one formatter for both pickers.
    return formatDayPill(first, locale);
  }
  const last = days.at(-1) ?? first;
  return formatDayPillRange(first, last, locale);
}

/** How far the strip runs either side of this week. */
const WEEKS_BACK = 4;
const WEEKS_AHEAD = 8;

/** One day cell of the strip. */
export interface WeekStripDayVm {
  readonly key: LocalDate;
  readonly initial: string;
  readonly number: string;
  /** The day as a person says it: «понеделник, 23 ноември» — the button's name. */
  readonly name: string;
  readonly today: boolean;
}

/** One week of the strip — a page of the slider. */
export interface WeekStripWeekVm {
  readonly key: LocalDate;
  readonly days: readonly WeekStripDayVm[];
}

/**
 * Thirteen whole weeks, normally around today. A deep link or a date-picker
 * jump can land outside that window. In that case centre the same bounded
 * strip on the requested week, keeping the real today marker independent.
 */
export function weekCalendarOf(
  today: LocalDate | null,
  locale: string,
  requestedWeek: LocalDate | null = null,
): readonly WeekStripWeekVm[] {
  if (today === null) return [];
  const weeks = WEEKS_BACK + WEEKS_AHEAD + 1;
  const normal = LocalDate.addDays(
    LocalDate.startOfWeek(today),
    -WEEKS_BACK * 7,
  );
  const first =
    requestedWeek !== null &&
    (requestedWeek < normal ||
      LocalDate.daysBetween(normal, requestedWeek) >= weeks * 7)
      ? LocalDate.addDays(LocalDate.startOfWeek(requestedWeek), -WEEKS_BACK * 7)
      : normal;

  return Array.from({ length: weeks }, (_, w) => {
    const weekStart = LocalDate.addDays(first, w * 7);
    return {
      key: weekStart,
      days: Array.from({ length: 7 }, (_, d) => {
        const key = LocalDate.addDays(weekStart, d);
        return {
          key,
          // The weekday INITIAL, Apple's own strip: the column position
          // already says which day it is, so the letter is a reminder and
          // not a label.
          initial: formatWallClock(key, null, locale, { weekday: 'narrow' }),
          number: formatWallClock(key, null, locale, { day: 'numeric' }),
          name: formatWallClock(key, null, locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          }),
          today: key === today,
        };
      }),
    };
  });
}

/** A reading of the switcher: its id and its glyph. */
export interface StaffViewOption {
  readonly id: string;
  readonly icon: UiIconName;
}

/** The four readings, as `ui-choice-menu` options (owner, 2026-09-09). */
export function viewChoicesOf(
  views: readonly StaffViewOption[],
  words: StaffChromeWords,
): readonly UiChoiceOption[] {
  return views.map((view) => ({
    id: view.id,
    label: words.viewName(view.id),
    icon: view.icon,
    testId: `staff-view-${view.id}`,
  }));
}

/** The same four readings as SEGMENTS — the toolbar's icon pill. */
export function viewSegmentsOf(
  views: readonly StaffViewOption[],
  words: StaffChromeWords,
): readonly UiSegment[] {
  return views.map((view) => ({
    id: view.id,
    label: words.viewName(view.id),
    icon: view.icon,
    iconOnly: true,
    testId: `staff-view-segment-${view.id}`,
  }));
}

/**
 * The face on the scope trigger: the scoped chair's name and portrait, by
 * the team's whole catalogue — so a barber who has left, whom the picker
 * no longer offers but a link may still name (the visits they left
 * behind), wears their own face, and the trigger never says «everyone»
 * over one person's column. `null` for everyone, and for a chair the
 * catalogue does not know.
 */
export function scopeFaceOf(
  scope: BarberId | null,
  catalogue: {
    barberName(id: BarberId): string | null;
    barberAvatarSrc(id: BarberId): string | null;
  },
): { readonly name: string; readonly avatarSrc: string | null } | null {
  if (scope === null) return null;
  const name = catalogue.barberName(scope);
  return name === null
    ? null
    : { name, avatarSrc: catalogue.barberAvatarSrc(scope) };
}

/** Everyone, then each chair — the schedule filter's barber rows. */
export function scopeChoicesOf(
  chairs: readonly {
    readonly id: BarberId;
    readonly name: string;
    readonly avatarSrc: string | null;
    readonly tone: number;
  }[],
  words: StaffChromeWords,
): readonly ScopeChoiceVm[] {
  return [
    {
      id: SCOPE_ALL,
      label: words.scopeAll,
      avatarSrc: null,
      tone: null,
      testId: 'staff-scope-all',
    },
    ...chairs.map((chair) => ({
      id: chair.id,
      label: chair.name,
      avatarSrc: chair.avatarSrc,
      tone: chair.tone,
      testId: `staff-scope-${chair.id}`,
    })),
  ];
}

/**
 * The discard alert's two answers (2026-09-23): the destructive one, and the
 * safe one — bold, last in the stack, and what Escape and the scrim mean.
 */
export function discardActionsOf(
  words: StaffChromeWords,
): readonly UiAlertAction[] {
  return [
    {
      id: DiscardAnswer.Discard,
      label: words.discard,
      role: 'destructive',
      testId: 'staff-discard-confirm',
    },
    {
      id: DiscardAnswer.Keep,
      label: words.keepEditing,
      role: 'cancel',
      defaultAction: true,
      testId: 'staff-discard-keep',
    },
  ];
}

/** The view picker's four options in display order, paired with their icons. */
export const STAFF_VIEWS = [
  { id: StaffView.Agenda, icon: 'calendar.viewAgenda' },
  { id: StaffView.Day, icon: 'calendar.viewDay' },
  { id: StaffView.ThreeDay, icon: 'calendar.viewThreeDay' },
  { id: StaffView.Week, icon: 'calendar.viewWeek' },
] as const satisfies readonly {
  readonly id: StaffView;
  readonly icon: UiIconName;
}[];

/** Stable tone index per barber id, read from `BarberToneSystem`. */
export function barberToneMapOf(
  ids: readonly BarberId[],
): ReadonlyMap<string, number> {
  const tones = BarberToneSystem.assignBarberTones(ids);
  return new Map<string, number>(
    ids.map((id, index) => [id, tones.at(index) ?? 0]),
  );
}

/** The zone notice's one way out. */
export function zoneActionsOf(
  words: StaffChromeWords,
): readonly UiAlertAction[] {
  return [
    {
      id: 'close',
      label: words.dismiss,
      role: 'cancel',
      defaultAction: true,
      testId: 'staff-zone-close',
    },
  ];
}
