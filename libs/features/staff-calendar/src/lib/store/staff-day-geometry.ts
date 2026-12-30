import {
  BarberId,
  LocalDate,
  MinuteCount,
  type MinuteOfDay,
  Tag,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { StaffEditErrorCode } from '@creativo/domains/booking/errors';
import type { BookingPolicy } from '@creativo/domains/booking/components';
import type {
  DateRange,
  MinuteRange,
} from '@creativo/domains/foundation/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { RosterWindow } from '@creativo/domains/scheduling/components';
import type {
  BarberBusyDay,
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import {
  GridLayoutSystem,
  type LaneGap,
  RosterSystem,
} from '@creativo/domains/scheduling/systems';
import { SearchWindowSystem } from '@creativo/domains/booking/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';

/**
 * The refusal a staff intent earns BEFORE it is sent — a field the wire
 * cannot carry (a minted name that is no `ClientOperationId`, a minute off
 * the shop's day): the server's own refusal of it, `field` named, said here
 * so the row reads what the server would have answered.
 */
export function invalidCommand(field: string): PipelineError {
  return PipelineError.of(
    PipelineErrorCode.InvalidRequest,
    StaffEditErrorCode.InvalidCommand,
    null,
    field,
  );
}

/** The zone the search window is read in until the shop's own is known. */
export const UTC_ZONE = ZonedTimeSystem.checkZone('UTC');

/**
 * What a link asks the schedule's search for (`?searchBarber=&searchFrom=`):
 * one barber's visits over a span of shop days — made the search's filters
 * by the sheet (`SearchQuery.bookingsAhead`).
 */
export type SearchLink = { readonly barberId: BarberId } & DateRange;

/**
 * The renderings the toolbar switches between — the field `view`.
 *
 * `AGENDA` is the complete run — visits and sellable gaps as one list. The
 * three calendar views are proportional time grids; they differ only in what
 * a COLUMN is, which is the whole reason `WEEK` needs a chair scope:
 *
 * - `DAY` — one column per chair. The counter's comparison view.
 * - `THREE_DAY` / `WEEK` — one column per DAY. Five chairs across seven days
 *   is thirty-five columns and unreadable, so they open on every chair
 *   merged with attribution, and narrow to one when a chair is picked (the
 *   chair lives in links only; see `_view`).
 *
 * Values: external contract — the `?view=` query value, the device's
 * stored `staff.schedule.view`, the page's `data-view` hook and the
 * `staff.day.view.<view>` i18n key segment all spell them so.
 */
export const StaffView = {
  Agenda: 'agenda',
  Day: 'day',
  ThreeDay: 'three-day',
  Week: 'week',
} as const;
export type StaffView = Tag<typeof StaffView>;

/** A view named in a URL or on the device, or `null` for anything else. */
export function parseView(raw: string | null | undefined): StaffView | null {
  return Tag.has(StaffView, raw) ? raw : null;
}

/**
 * Where the last view is kept on the device. `try/catch` on both sides:
 * storage is absent in a private window and throws in some embedded views,
 * and a schedule must open either way.
 */
const STORED_VIEW_KEY = 'staff.schedule.view';

export function readStoredView(): StaffView {
  try {
    return Tag.or(
      StaffView,
      globalThis.localStorage?.getItem(STORED_VIEW_KEY),
      StaffView.Agenda,
    );
  } catch {
    return StaffView.Agenda;
  }
}

export function writeStoredView(view: StaffView): void {
  try {
    globalThis.localStorage?.setItem(STORED_VIEW_KEY, view);
  } catch {
    // Nothing to remember on; the reading still shows.
  }
}

export const DAY_SPAN: Record<StaffView, number> = {
  [StaffView.Agenda]: 1,
  [StaffView.Day]: 1,
  [StaffView.ThreeDay]: 3,
  [StaffView.Week]: 7,
};

/**
 * One visible day with a lane per chair in scope — the shop day itself
 * (`dayKey`), never a key that might name none: the days on screen are
 * walked from today with `LocalDate` arithmetic and the route's `?day=` is
 * parsed once at its edge (`StaffDayStore.applyRouteDay`).
 */
export interface StaffDayCell {
  readonly dayKey: LocalDate;
  readonly lanes: readonly BarberDayLane[];
}

/**
 * A day's lanes before the clock: each lane's holes, not yet split at now —
 * in its shop day's wall-clock minutes (Law 7.3).
 */
export interface DayGeometryCell {
  readonly dayKey: LocalDate;
  readonly lanes: readonly (Omit<BarberDayLane, 'gaps'> & {
    readonly holes: readonly MinuteRange[];
    /** What occupied the chair, unpadded — what a hole's bookable start reads. */
    readonly occupied: readonly MinuteRange[];
    readonly turnaround: MinuteCount;
  })[];
}

/**
 * A hole as the staff day carries it: the chair's real empty time, whole
 * whatever the clock (`LaneGap`), and where what opens from it starts —
 * a block at the hole's start or the next tick of now
 * (`GridLayoutSystem.openFrom`), a booking also after the turnaround
 * (`GridLayoutSystem.bookableFrom`).
 */
export type StaffLaneGap = LaneGap & {
  readonly openFromMinutes: MinuteOfDay;
  readonly bookableFromMinutes: MinuteOfDay;
};

/** One string for one subscription — the days and the chairs it answers. */
function laneKeyOf(
  days: readonly LocalDate[],
  barbers: readonly BarberId[],
): string {
  // A slash cannot occur in a Firestore document id. A pipe can.
  return `${days.join('/')}#${barbers.join('/')}`;
}

/**
 * The visible days always lead. A sheet can add one day to the end of
 * both streams without changing the order of the cells on screen.
 */
export function laneInputsOf(
  visible: readonly LocalDate[],
  probe: LocalDate | null,
  barbers: readonly BarberId[],
) {
  const days =
    probe === null || visible.includes(probe) ? visible : [...visible, probe];
  const key = laneKeyOf(days, barbers);
  return {
    key,
    visibleKey: days === visible ? key : laneKeyOf(visible, barbers),
    days,
    barbers,
  };
}

/**
 * Keep an open editor mounted while a different chair joins or leaves.
 * Only the same day and barber can reuse a previous visit. Positions are
 * interchangeable only for an unchanged visible prefix. Never keep a
 * previous probe after the sheet has changed its day.
 */
export function matchingLanesOf(
  previous: ReturnType<typeof laneInputsOf>,
  current: ReturnType<typeof laneInputsOf>,
  visible: readonly LocalDate[],
) {
  const aligned = previous.visibleKey === current.visibleKey;
  const barbers = aligned
    ? current.barbers
    : current.barbers.filter((id) => previous.barbers.includes(id));
  const days =
    previous === current
      ? current.days
      : visible.filter((day) => previous.days.includes(day));
  return { aligned, barbers, days };
}

/**
 * A day named in a URL or by a sheet's probe, as the shop day it names —
 * `null` when absent or when it names no calendar day (`LocalDate.parse`,
 * the one edge where a foreign day becomes the brand).
 */
export function dayOfRoute(raw: string | null): LocalDate | null {
  if (raw === null) return null;
  const day = LocalDate.parse(raw);
  return day.ok ? day.value : null;
}

/**
 * The search a `?searchBarber=&searchFrom=` link asks for (team onboarding
 * D10, «Виж записите»): that barber's live visits from that day to the
 * search window's far edge — `null` when either half is no id or day. The
 * window is read in the shop's zone, or UTC before the zone is known.
 */
export function searchLinkOf(
  barberRaw: string | null | undefined,
  fromRaw: string | null | undefined,
  zone: TimeZone | null,
  nowUtcMs: UtcEpochMs,
  policy: BookingPolicy,
): SearchLink | null {
  const barberId = BarberId.parse(barberRaw ?? '');
  const from = LocalDate.parse(fromRaw ?? '');
  const shopZone = zone ?? (UTC_ZONE.ok ? UTC_ZONE.value : null);
  if (!barberId.ok || !from.ok || shopZone === null) return null;
  const today = ZonedTimeSystem.shopNow(nowUtcMs, shopZone).localDate;
  const edge = SearchWindowSystem.rangeOf(policy, today).toLocalDate;
  return {
    barberId: barberId.value,
    fromLocalDate: from.value,
    toLocalDate: from.value > edge ? from.value : edge,
  };
}

/**
 * The read-once parameters (`?free=1`, the search's link, a notice's
 * `?visit=`): every address-bar write the store makes removes them.
 */
export const READ_ONCE_PARAMS = {
  free: null,
  searchBarber: null,
  searchFrom: null,
  visit: null,
} as const;

/**
 * What occupied the chair on one lane day, in that day's minutes. The
 * day's appointments are the visits (an `Appointment` IS an occupying
 * visit, Law 3); one on another shop day holds nothing here.
 *
 * ### Why not `barberBusy` alone
 * The projection keeps only `PENDING`/`CONFIRMED` (`rebuildBusy`) and TTLs
 * thirty days after the day it describes. That is exactly right for its
 * job — `/book` reads it anonymously and it must mean "what can I sell" —
 * and it makes it structurally unable to describe a past day: by close of
 * business every completed and no-showed visit has dropped out of it, so it
 * reports the whole rostered day free. The lane already holds every
 * appointment, untruncated and untimed-out, and `GridLayoutSystem`
 * rebuilds the SAME envelope the busy projection writes — the seat's slot
 * padded by its own setup and cleanup — so the two sources coincide
 * exactly wherever both exist. A CANCELLED appointment contributes
 * nothing; a no-show did occupy the chair. `blocks` are deliberately NOT
 * added: they were already subtracted from the windows upstream
 * (`RosterSystem.buildDayWindows`), and counting them again would turn
 * every lunch break into idleness.
 */
export function occupiedOn(
  localDate: LocalDate,
  appointments: readonly Appointment[],
  barberId: BarberId,
  busy: readonly MinuteRange[],
): readonly MinuteRange[] {
  return GridLayoutSystem.occupiedIntervals(
    appointments.filter((appointment) => appointment.localDate === localDate),
    barberId,
    busy,
  );
}

/** One chair's day as the roster, the exceptions and the busy projection draw it. */
export interface LaneGeometry {
  /** The BOOKABLE windows — roster ∩ shop hours − blocks, at the shops the day offers. */
  readonly rostered: readonly RosterWindow[];
  /** The carve-outs — an admin hour, a one-off — clipped to worked time. */
  readonly blocks: readonly RosterWindow[];
  /** The day's breaks as drawn — the roster's lunch, or the day's own — clipped to worked time. */
  readonly breaks: readonly RosterWindow[];
  /**
   * The day's breaks as the day KEEPS them, unclipped: its own
   * (`dayBreakRanges`) when it says them, else the roster's for the weekday
   * — what a «Само този ден» edit starts from.
   */
  readonly dayBreaks: readonly MinuteRange[];
  /** The day says its own breaks: an edit of one is that day's alone. */
  readonly breaksOwn: boolean;
  /**
   * The busy projection's spans, UNPADDED (owner, 2026-11-05: free time
   * starts when the chair empties). The turnaround rides beside them.
   */
  readonly busy: readonly MinuteRange[];
  /** The reset an unrelated client waits out after a visit. */
  readonly turnaround: MinuteCount;
}

export const NO_GEOMETRY: LaneGeometry = {
  rostered: [],
  blocks: [],
  breaks: [],
  dayBreaks: [],
  breaksOwn: false,
  busy: [],
  turnaround: MinuteCount.ZERO,
};

/**
 * ONE CHAIR'S DAY, derived (F1-10, blueprint §4.2) — the availability the
 * store used to receive pre-folded from an adapter, computed here from the
 * raw streams with the systems `/book` and the commit use, so the shop is
 * never shown a hole the public grid would refuse to sell:
 *
 * - the windows are `RosterSystem.offeredWindows` — the version in force,
 *   the day's exception, each shop's published hours — kept only at a shop
 *   the day OFFERS (an active shop of the catalogue): a shop absent from the
 *   hours would otherwise read as "publishes no bound" and its chair reach
 *   the grid unclamped;
 * - the blocks are `RosterSystem.offeredCarveOuts`, the same inputs' second
 *   question — the windows say what is left, these say what was blocked;
 * - the busy spans are the projection's as stored, UNPADDED: a hole is
 *   the time the chair is really empty (owner, 2026-11-05: "the free time
 *   start is incorrect" — 11:45 after a cut ending 11:35). The schedule's
 *   turnaround rides beside them, for the first minute a new client can
 *   take (`GridLayoutSystem.bookableFrom`). Busy is location-agnostic on
 *   purpose: a barber booked at the other shop is not free here either.
 *
 * A carve-out may consume every offered minute. Retain its shop and
 * interval even when there is no sellable time left to draw.
 */
export function laneGeometryOf(
  barberId: BarberId,
  localDate: LocalDate,
  schedule: BarberSchedule | null,
  busyDay: BarberBusyDay | null,
  exception: ScheduleException | null,
  locations: readonly ShopLocation[],
): LaneGeometry {
  if (schedule === null) return NO_GEOMETRY;
  const input = {
    barberId,
    localDate,
    versions: schedule.versions,
    exceptions: exception === null ? [] : [exception],
    shopHours: RosterSystem.shopHoursOn(locations, localDate),
  };
  const rostered = RosterSystem.offeredWindows(input);
  const blocks = RosterSystem.offeredCarveOuts(input);
  const breaks = RosterSystem.offeredBreaks(input);
  if (!rostered.length && !blocks.length && !breaks.length) return NO_GEOMETRY;
  const own = exception?.dayBreakRanges ?? null;
  return {
    rostered,
    blocks,
    breaks,
    dayBreaks: own ?? RosterSystem.rosterBreaksOn(schedule.versions, localDate),
    breaksOwn: own !== null,
    busy: busyDay === null ? [] : busyDay.blocks,
    turnaround: schedule.turnaroundMinutes,
  };
}

/**
 * One barber's chair for the chosen day, with its own failure flag and its
 * count of visits it could not read.
 *
 * `rostered` is what makes the run COMPLETE rather than sparse: without it a
 * barber on holiday and a barber with a wide-open Saturday both render as
 * "free day", which is the surface's oldest lie.
 */
export interface BarberDayLane {
  readonly barberId: BarberId;
  /** The day's visits on this chair, as stored — every status. */
  readonly appointments: readonly Appointment[];
  /**
   * The chair's working windows today, in the shop day's wall-clock
   * minutes as the roster states them (Law 7.3 — zero inbound mapping).
   * Empty means NOT ROSTERED.
   */
  readonly rostered: readonly RosterWindow[];
  /**
   * Time BLOCKED OUT of the worked day — a break, an admin hour.
   *
   * A separate channel from `rostered` on purpose. A block is the complement
   * of a window, and if it arrived only as that complement there would be no
   * way to tell "Ivan blocked this hour" from "Ivan is not rostered" from
   * "the shop is shut" — which is exactly what the calendar could not do, and
   * why time you blocked yourself came back as anonymous grey shading.
   * Wall-clock minutes, like `rostered`.
   */
  readonly blocks: readonly RosterWindow[];
  /**
   * The chair's BREAKS that day — its lunch — drawn apart from the blocks
   * because they are the roster's: an edit of one asks how far it reaches
   * («Само този ден · Този и следващите»). Wall-clock minutes.
   */
  readonly breaks: readonly RosterWindow[];
  /** The day's breaks as kept, unclipped ({@link LaneGeometry.dayBreaks}). */
  readonly dayBreaks: readonly MinuteRange[];
  /** The day says its own breaks ({@link LaneGeometry.breaksOwn}). */
  readonly breaksOwn: boolean;
  /**
   * EVERY hole inside those windows — the chair's real empty time, whole
   * whatever the clock, the elapsed ones as well as the fillable ones
   * (`LaneGap.sellable`, `GridLayoutSystem.sellableAt`, in the lane day's
   * minutes), each with where a block from it starts (`openFromMinutes`)
   * and where a new client can (`bookableFromMinutes`).
   */
  readonly gaps: readonly StaffLaneGap[];
  /**
   * The chair's day could not be read at all (OR-2) — a refused listen, or
   * a day whose every stored visit the read-time guard refused. Such a lane
   * holds NO gaps (a hole computed from a list that was never read would be
   * time sold twice) and is neither working nor off: the sheet says it
   * failed, on the day's all-day strip.
   */
  readonly failed: boolean;
  /**
   * The roster's answer is in: `rostered` empty means NOT ROSTERED only when
   * this is true. While the day's geometry is unread or failed `rostered` is
   * empty too, which says nothing.
   */
  readonly rosterRead: boolean;
  /**
   * How many of the day's stored visits the read-time guard dropped from
   * this chair's answer (`BarberDayRead.unreadableCount`, OR-2) — `0` on a
   * clean read and on a failed one. The sheet words it beside the chair, so
   * a visit nobody can see is never silent.
   */
  readonly unreadable: number;
}
