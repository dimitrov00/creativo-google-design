import type {
  BookingLinkCall,
  BookingLinkChannel,
} from '@creativo/domains/analytics/components';
import type {
  BookingLinkDayId,
  BookingLinkKey,
  LocalDate,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** Anonymous counters are the only records queried for reporting. */
export type BookingLinkDay = {
  readonly id: BookingLinkDayId;
  readonly localDate: LocalDate;
} & BookingLinkCall.Row;

/** The target is bound to the random browser attempt by a digest. */
export type BookingLinkAttempt = {
  readonly id: BookingLinkKey;
  readonly localDate: LocalDate;
  readonly openedAtUtcMs: UtcEpochMs;
  readonly channel: BookingLinkChannel;
  readonly linkDigest: string;
  readonly stale: boolean;
  readonly credited: boolean;
};

/** A separate duplicate fence. No appointment, owner, service or barber
 * identifiers in the body and no reference to a daily aggregate. */
export type BookingLinkCredit = {
  readonly id: BookingLinkKey;
  readonly creditedAtUtcMs: UtcEpochMs;
  readonly retryDigest: string;
};
