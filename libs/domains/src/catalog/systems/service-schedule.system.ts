import { ServiceSchedule } from '@creativo/domains/catalog/components';
import { LocalDate, Result } from '@creativo/domains/foundation/primitives';
import { CatalogError } from '@creativo/domains/catalog/errors';
import type { Service } from '@creativo/domains/catalog/entities';

/** The earliest (`-1`) or the latest (`1`) of `days`, `null` for none. */
function extremeOf(days: readonly LocalDate[], side: -1 | 1): LocalDate | null {
  let found: LocalDate | null = null;
  for (let i = 0; i < days.length; i++) {
    const day = days[i] as LocalDate;
    if (found === null || LocalDate.compare(day, found) === side) found = day;
  }
  return found;
}

/**
 * THE SERVICE ON A DAY (owner, 2026-12-17: «Drafts and a start date»;
 * `docs/designs/catalogue-editor.md` «Drafts and scheduled changes») — a
 * change scheduled on a service (`ServiceSchedule`) applies to every visit
 * ON OR AFTER its date, whenever the visit is booked, and to none before.
 * Visits already booked keep the terms their seats stored.
 *
 * {@link ServiceScheduleSystem.asOf} is the one rule: every pricing system
 * (`OfferingPriceSystem.termsFor`, `CatalogPricingSystem`, the booking
 * decision and cart) runs unchanged on its answer, so a reader projects
 * the service to the visit's day first and asks them as before.
 *
 * Days are shop days (Law 7): a change is scheduled for a day after today
 * on EVERY shop's wall clock, and folded into the service's own fields once
 * every shop's today has reached it — until then {@link asOf} already
 * prices a visit there by it, so the fold's hour never moves a price. The
 * fold's write plan is `ServiceFoldSystem`'s (`service-fold.system.ts`),
 * kept apart so the browser's booking, which reads only {@link asOf},
 * never carries the audit planner.
 */
export const ServiceScheduleSystem = {
  /**
   * The service as it stands on `localDate`: with its scheduled change
   * applied — the eight fields replaced, the slice emptied, as the fold
   * will store it — when `localDate` is on or after the change's date; the
   * service itself (the same object, nothing allocated) otherwise, and
   * when nothing (or only half a change) is scheduled.
   */
  asOf(service: Service, localDate: LocalDate): Service {
    const change = ServiceSchedule.changeOf(service);
    if (
      change === null ||
      LocalDate.compare(localDate, change.fromLocalDate) < 0
    ) {
      return service;
    }
    return {
      ...service,
      name: change.name,
      description: change.description,
      categoryId: change.categoryId,
      priceCents: change.priceCents,
      currency: change.currency,
      durationMinutes: change.durationMinutes,
      setupMinutes: change.setupMinutes,
      cleanupMinutes: change.cleanupMinutes,
      ...ServiceSchedule.none(),
    };
  },

  /**
   * Every service {@link asOf} `localDate`, in order — the same array when
   * no change applies that day, so a caller's memo holds.
   */
  asOfEach(
    services: readonly Service[],
    localDate: LocalDate,
  ): readonly Service[] {
    let out: Service[] | null = null;
    for (let i = 0; i < services.length; i++) {
      const service = services[i] as Service;
      const dated = ServiceScheduleSystem.asOf(service, localDate);
      if (out === null && dated !== service) out = services.slice(0, i);
      if (out !== null) out.push(dated);
    }
    return out ?? services;
  },

  /**
   * May a change start on `fromLocalDate`? Only on a day after today on
   * every shop's wall clock (`shopDays`, each shop's today): what starts
   * today is saved now, and a day one shop has already reached would
   * reprice visits there that clients booked at the old price today.
   * Refused, naming the latest shop's today, with no shop to read a day
   * from.
   */
  startsAfterToday(
    fromLocalDate: LocalDate,
    shopDays: readonly LocalDate[],
  ): Result<LocalDate, CatalogError.ScheduleNotAfterToday> {
    const latest = extremeOf(shopDays, 1);
    return latest !== null && LocalDate.compare(fromLocalDate, latest) > 0
      ? Result.ok(fromLocalDate)
      : Result.err(CatalogError.scheduleNotAfterToday(fromLocalDate, latest));
  },

  /**
   * The first day a change may start ({@link startsAfterToday}): the day
   * after the latest shop's today — what a date picker offers first and
   * opens on. `null` with no shop to read a day from.
   */
  earliestStart(shopDays: readonly LocalDate[]): LocalDate | null {
    const latest = extremeOf(shopDays, 1);
    return latest === null ? null : LocalDate.addDays(latest, 1);
  },

  /**
   * Is the service's change due to be folded in? Once EVERY shop's today
   * (`shopDays`) has reached its date: a shop whose clock is behind still
   * prices its visits by {@link asOf} until then. Never with no shop to
   * read a day from, and never for an empty or partial slice.
   */
  isDue(service: Service, shopDays: readonly LocalDate[]): boolean {
    const change = ServiceSchedule.changeOf(service);
    const earliest = extremeOf(shopDays, -1);
    return (
      change !== null &&
      earliest !== null &&
      LocalDate.compare(earliest, change.fromLocalDate) >= 0
    );
  },
} as const;
