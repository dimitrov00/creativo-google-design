import {
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import type {
  Service,
  ServiceCategory,
} from '@creativo/domains/catalog/entities';
import type {
  LocalDate,
  Locale,
} from '@creativo/domains/foundation/primitives';
import {
  ServiceFieldsSystem,
  type ServiceFieldName,
} from '@creativo/domains/catalog/systems';
import {
  formatCents,
  formatDayLong,
  formatMinutesRange,
} from '@creativo/ui/foundations/formatting';
import type { ScheduledChangeVm } from './admin-services.vm';
import { chairTimeValue, type ChairTimeWords } from './chair-time.presenter';

/** The words a scheduled change and the list's quiet line are said in. */
export type ScheduleWords = {
  /** «От 1 март» */
  readonly from: (day: string) => string;
  /** «Промяна от 1 март» — the list's line. */
  readonly changeFrom: (day: string) => string;
  /** «Чернова» — the list's line. */
  readonly draft: string;
  /** «Нова от 1 март» — a new service's launch day, on the list and the sheet. */
  readonly launchFrom: (day: string) => string;
  /** «име „Фейд“» */
  readonly name: (name: string) => string;
  /** «ново описание» */
  readonly description: string;
  /** «в „Брада“» */
  readonly category: (name: string) => string;
  /** The chair held before and after, as the sheet's fold says it. */
  readonly chair: ChairTimeWords;
};

/** The shop's today and the figures' locale — how a day is said. */
export type DayWording = {
  /** The shop's today — a date's year is said only outside it. */
  readonly today: LocalDate | null;
  /** The `Intl` locale figures are written in. */
  readonly lang: string;
  readonly words: ScheduleWords;
};

/** What a scheduled change is worded from. */
export type ScheduledChangeInput = DayWording & {
  /** The service as stored: its own fields and its `scheduled*` slice. */
  readonly service: Service;
  /** Every category — a change that moves the service names where to. */
  readonly categories: readonly ServiceCategory[];
  /** The language in view: which text of a name is shown. */
  readonly locale: Locale;
};

/**
 * The service's scheduled change, worded (Law 10): «От 1 март» and
 * «32,00 € · 45 мин» — `null` while none is scheduled. Which fields the
 * change rewrites is `ServiceFieldsSystem.changedOf`'s answer; this only
 * words them, the terms a client weighs first, then where and how the
 * service is listed. A new currency is said with the price, and the chair
 * held before and after as one value, as the sheet's fold says it.
 */
export function scheduledChangeVm(
  input: ScheduledChangeInput,
): ScheduledChangeVm | null {
  const { service, words, lang } = input;
  const change = ServiceSchedule.changeOf(service);
  if (change === null) return null;
  const changed = new Set<ServiceFieldName>(
    ServiceFieldsSystem.changedOf(service, change),
  );
  const parts: string[] = [];
  if (changed.has('priceCents') || changed.has('currency')) {
    parts.push(formatCents(change.priceCents, change.currency, lang));
  }
  if (changed.has('durationMinutes')) {
    const minutes = change.durationMinutes;
    parts.push(formatMinutesRange(minutes, minutes, lang));
  }
  if (changed.has('setupMinutes') || changed.has('cleanupMinutes')) {
    parts.push(
      chairTimeValue(change.setupMinutes, change.cleanupMinutes, words.chair),
    );
  }
  if (changed.has('name')) parts.push(words.name(change.name[input.locale]));
  const category = input.categories.find(
    (entry) => entry.id === change.categoryId,
  );
  if (changed.has('categoryId') && category !== undefined) {
    parts.push(words.category(category.name[input.locale]));
  }
  if (changed.has('description')) parts.push(words.description);
  return {
    from: words.from(dayOf(change.fromLocalDate, input)),
    changes: parts.length === 0 ? null : parts.join(' · '),
  };
}

/**
 * A list row's quiet line: «Чернова», «Промяна от 1 март», both, or
 * `null` while the service has neither. A new service not published yet
 * says so instead: «Чернова», or the day it launches — «Нова от 1 март».
 */
export function pendingLine(
  service: Service,
  drafted: boolean,
  input: DayWording,
): string | null {
  const launch = ServiceLifecycle.launchOf(service);
  if (launch !== null) return launchLine(launch, input);
  const change = ServiceSchedule.changeOf(service);
  const parts: string[] = [];
  if (drafted || service.serviceStatus === ServiceStatus.Draft) {
    parts.push(input.words.draft);
  }
  if (change !== null) {
    parts.push(input.words.changeFrom(dayOf(change.fromLocalDate, input)));
  }
  return parts.length === 0 ? null : parts.join(' · ');
}

/** «Нова от 1 март» — the day a new service is listed from. */
export function launchLine(day: LocalDate, input: DayWording): string {
  return input.words.launchFrom(dayOf(day, input));
}

/** «1 март» · «1 март 2028 г.» — the year only outside the shop's today's. */
function dayOf(day: LocalDate, input: DayWording): string {
  return formatDayLong(day, input.today ?? day, input.lang);
}

/** A translator: a key and its params → the words (`TranslocoService.translate`). */
export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;

/** The schedule's words, read from the page's dictionary (`admin.services.schedule.*`). */
export function scheduleWordsOf(translate: Translate): ScheduleWords {
  const key = (name: string): string => `admin.services.schedule.${name}`;
  const chair = (name: string): string => `admin.services.service.${name}`;
  return {
    from: (day) => translate(key('from'), { day }),
    changeFrom: (day) => translate(key('changeFrom'), { day }),
    draft: translate(key('draft')),
    launchFrom: (day) => translate('admin.services.launch.from', { day }),
    name: (name) => translate(key('name'), { name }),
    description: translate(key('description')),
    category: (name) => translate(key('category'), { name }),
    chair: {
      none: translate(chair('chairNone')),
      before: (minutes) => translate(chair('chairBefore'), { minutes }),
      after: (minutes) => translate(chair('chairAfter'), { minutes }),
      both: (before, after) => translate(chair('chairBoth'), { before, after }),
    },
  };
}
