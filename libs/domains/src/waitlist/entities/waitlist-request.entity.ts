import type { BookingCart } from '@creativo/domains/booking/components';
import type {
  FlexibleWhen,
  WaitlistLifecycle,
} from '@creativo/domains/waitlist/components';
import type {
  AppointmentId,
  LocationId,
  BarberId,
  CartLineId,
  MinuteOfDay,
  EndMinute,
  UserId,
  WaitlistRequestId,
  LocalDate,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * The identity slice of a waitlist request.
 *
 * - `ownerUserId` — REQUIRED and an ACCOUNT (D29): the request's whole value
 *   is telling its owner later, through their inbox; the rules' and index
 *   #17's key.
 * - `locationId` — `null` = any shop; a non-null request matches ONLY that
 *   shop.
 * - `localDates` — the query mirror of `flexibleDays[].localDate` (index
 *   #14).
 * - `utcEpochMs` — the first instant of the first flexible day
 *   (`ZonedTimeSystem.startOfLocalDay(localDates[0], location.timeZone)`,
 *   computed once at ingestion, F-28) — for range indexes only; no zone is
 *   stored (Law 7.2).
 * - `createdAtUtcMs` — the lifecycle stamp of the request itself.
 */
export type WaitlistRequestMeta = {
  readonly id: WaitlistRequestId;
  readonly ownerUserId: UserId;
  readonly locationId: LocationId | null;
  readonly localDates: readonly LocalDate[];
  readonly utcEpochMs: UtcEpochMs;
  readonly createdAtUtcMs: UtcEpochMs;
  /** Private matched offer. Its expiry also identifies the round being claimed. */
  readonly offerExpiresAtUtcMs: UtcEpochMs | null;
  readonly offerLocalDate: LocalDate | null;
  readonly offerLocationId: LocationId | null;
  readonly offerSeats: readonly {
    readonly lineId: CartLineId;
    readonly barberId: BarberId;
    readonly startMinutes: MinuteOfDay;
    readonly endMinutes: EndMinute;
    readonly chairStartMinutes: MinuteOfDay;
    readonly chairEndMinutes: EndMinute;
  }[];
};

/**
 * A standing request to be told when the shop can fit a specific bag into
 * specific windows — `waitlistRequests/{id}` (`waitlist-document.ts:17-27`,
 * `waitlist-request.ts:50-61`). The cart is snapshotted in the one cart
 * serialisation, because a matcher days later has no draft to read and no
 * user to ask. Expiry is derived from `flexibleDays`, never stored.
 *
 * Flat (Law 6): the identity slice, the cart slice (`cartSeats`,
 * `cartNextSequence`), the flexible declaration (`flexibleDays`) and the
 * lifecycle slice (`waitlistStatus`, `waitlistStatusAtUtcMs`) — every
 * 1-to-1 field at the root.
 */
export type WaitlistRequest = WaitlistRequestMeta &
  BookingCart &
  FlexibleWhen &
  WaitlistLifecycle;

/** Private offer facts. Only the uid is needed for independent erasure
 * after request TTL. No cart, names, notification content or device ids.
 * The request's bounded watch and six-hour cooldown bound the rounds. */
export type WaitlistOutcome = {
  readonly id: WaitlistRequestId;
  readonly ownerUserId: UserId;
  readonly localDates: readonly LocalDate[];
  readonly eligibleDays: readonly {
    readonly localDate: LocalDate;
    readonly locationId: LocationId;
  }[];
  readonly rounds: readonly {
    readonly localDate: LocalDate;
    readonly locationId: LocationId;
    readonly chairs: readonly {
      readonly barberId: BarberId;
      readonly startMinutes: MinuteOfDay;
      readonly endMinutes: EndMinute;
    }[];
    readonly offeredAtUtcMs: UtcEpochMs;
    readonly expiresAtUtcMs: UtcEpochMs;
    readonly closedAtUtcMs: UtcEpochMs | null;
    readonly appointmentId: AppointmentId | null;
    readonly pushAccepted: boolean | null;
  }[];
};
