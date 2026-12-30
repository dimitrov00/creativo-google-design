import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  type AppointmentId,
  type BarberId,
  type ClientOperationId,
  LocalDate,
  Result,
  type ServiceId,
  StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const BookingLinkChannel = {
  Service: 'SERVICE',
  Barber: 'BARBER',
  Both: 'BOTH',
} as const;
export type BookingLinkChannel =
  (typeof BookingLinkChannel)[keyof typeof BookingLinkChannel];

export const BookingLinkEvent = {
  Open: 'OPEN',
  Stale: 'STALE',
  Confirmed: 'CONFIRMED',
} as const;
export type BookingLinkEvent =
  (typeof BookingLinkEvent)[keyof typeof BookingLinkEvent];

/** A single public link attempt. The server verifies its target, assigns
 * the shop day and consumes an owner-confirmed appointment at most once. */
export type BookingLinkCall = {
  readonly event: BookingLinkEvent;
  readonly attemptId: ClientOperationId;
  readonly serviceId: ServiceId | null;
  readonly barberId: BarberId | null;
  readonly appointmentId: AppointmentId | null;
};

export const BookingLinkCall = {
  REPORT_DAYS: 31,
  confirmable(openedAtUtcMs: UtcEpochMs, nowUtcMs: UtcEpochMs): boolean {
    return (
      UtcEpochMs.compare(nowUtcMs, openedAtUtcMs) >= 0 &&
      UtcEpochMs.compare(nowUtcMs, UtcEpochMs.plusHours(openedAtUtcMs, 24)) < 0
    );
  },
  period(
    request: BookingLinkCall.Period,
    today: LocalDate,
  ): BookingLinkCall.Period | null {
    const floor = LocalDate.addDays(today, 1 - BookingLinkCall.REPORT_DAYS);
    const startDate = request.startDate < floor ? floor : request.startDate;
    const endDate = request.endDate > today ? today : request.endDate;
    return startDate > endDate ? null : { startDate, endDate };
  },
  empty(report: BookingLinkCall.Report): boolean {
    return report.channels.every((row) => row.opens === 0 && row.stale === 0);
  },
  rate(row: BookingLinkCall.Row): number | null {
    return row.opens === 0 ? null : row.confirmed / row.opens;
  },
  channel(
    serviceId: ServiceId | null,
    barberId: BarberId | null,
  ): BookingLinkChannel | null {
    if (serviceId === null)
      return barberId === null ? null : BookingLinkChannel.Barber;
    return barberId === null
      ? BookingLinkChannel.Service
      : BookingLinkChannel.Both;
  },
  isRow(raw: unknown): raw is BookingLinkCall.Row {
    if (raw === null || typeof raw !== 'object') return false;
    const channel = StoredFields.field(raw, 'channel');
    const opens = StoredFields.field(raw, 'opens');
    const confirmed = StoredFields.field(raw, 'confirmed');
    return (
      Tag.has(BookingLinkChannel, channel) &&
      StoredFields.isCount(opens) &&
      StoredFields.isCount(confirmed) &&
      confirmed <= opens &&
      StoredFields.isCount(StoredFields.field(raw, 'stale'))
    );
  },
  decodeTracked(raw: unknown): Result<BookingLinkCall.Tracked, PipelineError> {
    const answer = CallAnswer.read(raw);
    const accepted = answer && StoredFields.field(answer, 'accepted');
    return typeof accepted === 'boolean'
      ? Result.ok({ accepted })
      : CallAnswer.unusable();
  },
  decodeReport(raw: unknown): Result<BookingLinkCall.Report, PipelineError> {
    const answer = CallAnswer.read(raw);
    const channels = answer && StoredFields.field(answer, 'channels');
    if (
      !StoredFields.isArrayOf(channels, BookingLinkCall.isRow) ||
      channels.length !== Tag.values(BookingLinkChannel).length ||
      !Tag.values(BookingLinkChannel).every((channel) =>
        channels.some((row) => row.channel === channel),
      )
    ) {
      return CallAnswer.unusable();
    }
    return Result.ok({ channels });
  },
} as const;

export namespace BookingLinkCall {
  export type Tracked = { readonly accepted: boolean };
  export type Period = {
    readonly startDate: LocalDate;
    readonly endDate: LocalDate;
  };
  export type Row = {
    readonly channel: BookingLinkChannel;
    readonly opens: number;
    readonly stale: number;
    readonly confirmed: number;
  };
  export type Report = { readonly channels: readonly Row[] };
}
