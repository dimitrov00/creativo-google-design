import {
  type BarberEmployment,
  StaffSetupItem,
} from '@creativo/domains/team/components';
import type { ScheduleVersion } from '@creativo/domains/scheduling/components';
import type { Barber } from '@creativo/domains/team/entities';
import type { BarberSchedule } from '@creativo/domains/scheduling/entities';
import { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  OfferingPriceSystem,
  type PricedService,
} from '@creativo/domains/catalog/systems';

/**
 * How long the ✕ on the setup card puts it away on one device (account
 * first, A5): a week of real time, then it asks again while the profile is
 * still not done.
 */
const SETUP_CARD_SNOOZE_DAYS = 7;

/** One setup item and whether the records show it done. */
export type StaffSetupEntry = {
  readonly staffSetupItem: StaffSetupItem;
  readonly done: boolean;
};

/**
 * A barber record's setup, read off the records (team onboarding D5):
 * the items bookings need before the record can go live, the optional
 * profile details, whether every needed one is done, and the first needed
 * one that is not.
 */
export type StaffSetupChecklist = {
  readonly needed: readonly StaffSetupEntry[];
  readonly optional: readonly StaffSetupEntry[];
  readonly ready: boolean;
  readonly firstMissing: StaffSetupItem | null;
};

/**
 * Whether some roster version with hours in it lies inside the working
 * period — a version that ended before the start day, or begins after the
 * last working day, gives nobody a bookable hour.
 */
function hasHoursInPeriod(
  employment: BarberEmployment,
  versions: readonly ScheduleVersion[],
): boolean {
  const start = employment.barberStartsLocalDate;
  const last = employment.barberLastWorkingLocalDate;
  for (let i = 0; i < versions.length; i++) {
    const version = versions[i] as ScheduleVersion;
    if (version.segments.length === 0) continue;
    const endsBeforeStart =
      version.effectiveToLocalDate !== null &&
      version.effectiveToLocalDate < start;
    const beginsAfterLast =
      last !== null && version.effectiveFromLocalDate > last;
    if (!endsBeforeStart && !beginsAfterLast) return true;
  }
  return false;
}

/**
 * StaffSetupSystem — what a barber record still needs (team onboarding D5,
 * `docs/designs/team-onboarding.md`). Nothing about progress is stored:
 * every answer is computed from the barber record, the services and the
 * roster, so the Team page, the newcomer's setup card and the go-live step
 * can never disagree.
 */
export const StaffSetupSystem = {
  /**
   * The checklist of `barber`. Needed, in this order: a name, a start day,
   * the shops (an empty list is "every shop" — a deliberate answer), at
   * least one service that lists the barber, and hours inside the working
   * period. Optional: photo, title, bio, Instagram, experience. `schedule`
   * is `null` while the barber has no roster.
   */
  checklistOf(
    barber: Barber,
    services: readonly PricedService[],
    schedule: BarberSchedule | null,
  ): StaffSetupChecklist {
    let performsSomething = false;
    for (let i = 0; i < services.length; i++) {
      if (
        OfferingPriceSystem.isPerformedBy(
          services[i] as PricedService,
          barber.id,
        )
      ) {
        performsSomething = true;
        break;
      }
    }
    const needed: StaffSetupEntry[] = [
      {
        staffSetupItem: StaffSetupItem.Name,
        done: barber.name.bg.trim().length > 0,
      },
      // A record cannot be stored without its start day.
      { staffSetupItem: StaffSetupItem.StartDay, done: true },
      // An empty `locationIds` is "every shop", so the shops are always answered.
      { staffSetupItem: StaffSetupItem.Shops, done: true },
      { staffSetupItem: StaffSetupItem.Services, done: performsSomething },
      {
        staffSetupItem: StaffSetupItem.Hours,
        done: schedule !== null && hasHoursInPeriod(barber, schedule.versions),
      },
    ];
    const optional: StaffSetupEntry[] = [
      {
        staffSetupItem: StaffSetupItem.Photo,
        done: barber.avatarMediaId !== null,
      },
      { staffSetupItem: StaffSetupItem.Title, done: barber.title !== null },
      { staffSetupItem: StaffSetupItem.Bio, done: barber.bio !== null },
      {
        staffSetupItem: StaffSetupItem.Instagram,
        done: barber.instagramHandle !== null,
      },
      {
        staffSetupItem: StaffSetupItem.Experience,
        done: barber.yearsExperience !== null,
      },
    ];
    let firstMissing: StaffSetupItem | null = null;
    for (let i = 0; i < needed.length; i++) {
      const entry = needed[i] as StaffSetupEntry;
      if (!entry.done) {
        firstMissing = entry.staffSetupItem;
        break;
      }
    }
    return { needed, optional, ready: firstMissing === null, firstMissing };
  },

  /** How many of the needed items are done — «3 от 5» beside `needed.length`. */
  doneCountOf(checklist: StaffSetupChecklist): number {
    let done = 0;
    for (let i = 0; i < checklist.needed.length; i++) {
      if ((checklist.needed[i] as StaffSetupEntry).done) done++;
    }
    return done;
  },

  /**
   * The barber's OWN part of the setup (account first, A5 — the setup card
   * on their schedule): the profile details clients see — photo, title,
   * the few words, Instagram, experience — how many are done of how many;
   * `null` once every one is, and the card goes. The items bookings need
   * (shops, services, hours) are the owner's and not counted here.
   */
  profileLeftOf(
    checklist: StaffSetupChecklist,
  ): { readonly done: number; readonly total: number } | null {
    let done = 0;
    for (let i = 0; i < checklist.optional.length; i++) {
      if ((checklist.optional[i] as StaffSetupEntry).done) done++;
    }
    return done === checklist.optional.length
      ? null
      : { done, total: checklist.optional.length };
  },

  /**
   * Is the first-time welcome still worth showing (account first, A4)?
   * While nothing of the barber's own profile is done: once they have set
   * anything — on any device — they have found their way in, and the setup
   * card alone carries on.
   */
  welcomes(checklist: StaffSetupChecklist): boolean {
    for (let i = 0; i < checklist.optional.length; i++) {
      if ((checklist.optional[i] as StaffSetupEntry).done) return false;
    }
    return checklist.optional.length > 0;
  },

  /**
   * Is the setup card due on this device (account first, A5, as amended
   * 2026-12-18)? Its ✕ puts it away for a week, as a declined invitation,
   * never for good — the profile page's checklist stays the task's home.
   * Due when it was never put away here (`snoozedAtUtcMs` null), and once a
   * week of real time has passed since it was: an elapsed-time rule on a
   * stamp (flatten-spec §2.3 T2), never a calendar day. A stamp LATER than
   * now is a device clock that went back: the card never stays away longer
   * than the week it promised, so it is due.
   */
  setupCardDue(
    snoozedAtUtcMs: UtcEpochMs | null,
    nowUtcMs: UtcEpochMs,
  ): boolean {
    if (snoozedAtUtcMs === null) return true;
    if (UtcEpochMs.compare(snoozedAtUtcMs, nowUtcMs) > 0) return true;
    return (
      UtcEpochMs.compare(
        nowUtcMs,
        UtcEpochMs.plusDays(snoozedAtUtcMs, SETUP_CARD_SNOOZE_DAYS),
      ) >= 0
    );
  },
} as const;
