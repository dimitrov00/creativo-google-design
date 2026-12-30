import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  LocalDate,
  LocationId,
  OperationId,
  Result,
  ServiceId,
  ServiceVariantId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

const action = {
  Read: 'READ',
  Add: 'ADD',
  Call: 'CALL',
  Skip: 'SKIP',
  Check: 'CHECK',
  Seat: 'SEAT',
} as const;
const state = {
  Waiting: 'WAITING',
  Called: 'CALLED',
  Skipped: 'SKIPPED',
  Seated: 'SEATED',
} as const;

/** A ticket number is its one-based position on one location's shop day.
 * Never accept a client identity, a price, or an overlap override here. */
export type WalkInCall =
  WalkInCall.Read | WalkInCall.Add | WalkInCall.Move | WalkInCall.Place;

const cap = 500;
function ordinal(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= cap;
}
function version(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}
function ticket(value: unknown, index: number): value is WalkInCall.Ticket {
  const row = CallAnswer.read(value);
  return (
    !!row &&
    row['ticketNumber'] === index + 1 &&
    version(row['ticketRevision']) &&
    UtcEpochMs.is(row['joinedAtUtcMs']) &&
    Object.values(state).some((s) => s === row['ticketState'])
  );
}
function stored(
  value: unknown,
  index: number,
): value is WalkInCall.StoredTicket {
  const row = CallAnswer.read(value);
  return (
    !!row &&
    ticket(value, index) &&
    digest(row['issueDigest']) &&
    digest(row['lastDigest'])
  );
}
function digest(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
export const WalkInCall = {
  action,
  state,
  cap,
  accepts(raw: unknown): raw is WalkInCall {
    const row = CallAnswer.read(raw);
    if (
      !row ||
      !LocationId.is(row['locationId']) ||
      !ClientOperationId.is(row['operationId']) ||
      !OperationId.is(row['operationId']) ||
      !AppointmentId.is(row['operationId'])
    )
      return false;
    const count = Object.keys(row).length;
    const command = row['queueAction'];
    if (command === action.Read) return count === 3;
    if (!LocalDate.is(row['localDate'])) return false;
    if (command === action.Add) return count === 4;
    if (!ordinal(row['ticketNumber']) || !version(row['ticketRevision']))
      return false;
    if (command === action.Call || command === action.Skip) return count === 6;
    return (
      (command === action.Check || command === action.Seat) &&
      count === 9 &&
      BarberId.is(row['barberId']) &&
      ServiceId.is(row['serviceId']) &&
      (row['variantId'] === null || ServiceVariantId.is(row['variantId']))
    );
  },
  isDay(raw: unknown): raw is WalkInCall.Day {
    const row = CallAnswer.read(raw);
    const tickets = row?.['tickets'];
    return (
      !!row &&
      LocalDate.is(row['localDate']) &&
      Array.isArray(tickets) &&
      tickets.length <= cap &&
      tickets.every(stored)
    );
  },
  decode(raw: unknown): Result<WalkInCall.Answer, PipelineError> {
    const row = CallAnswer.read(raw);
    const tickets = row?.['tickets'];
    if (
      !row ||
      !LocationId.is(row['locationId']) ||
      !LocalDate.is(row['localDate']) ||
      !Array.isArray(tickets) ||
      tickets.length > cap ||
      !tickets.every(
        (value, i) => ticket(value, i) && Object.keys(value).length === 4,
      ) ||
      !(
        row['affectedNumber'] === null ||
        (ordinal(row['affectedNumber']) &&
          row['affectedNumber'] <= tickets.length)
      ) ||
      !(row['available'] === null || typeof row['available'] === 'boolean')
    )
      return CallAnswer.unusable();
    return Result.ok({
      locationId: row['locationId'],
      localDate: row['localDate'],
      tickets,
      affectedNumber: row['affectedNumber'],
      available: row['available'],
    });
  },
} as const;

export namespace WalkInCall {
  export type State = (typeof state)[keyof typeof state];
  export type Ticket = {
    readonly ticketNumber: number;
    readonly ticketRevision: number;
    readonly joinedAtUtcMs: UtcEpochMs;
    readonly ticketState: State;
  };
  export type StoredTicket = Ticket & {
    readonly issueDigest: string;
    readonly lastDigest: string;
  };
  export type Day = {
    readonly localDate: LocalDate;
    readonly tickets: readonly StoredTicket[];
  };
  export type Scope = {
    readonly locationId: LocationId;
    readonly operationId: ClientOperationId;
  };
  export type Read = Scope & { readonly queueAction: typeof action.Read };
  export type Add = Scope & {
    readonly queueAction: typeof action.Add;
    readonly localDate: LocalDate;
  };
  export type Change = Scope & {
    readonly localDate: LocalDate;
    readonly ticketNumber: number;
    readonly ticketRevision: number;
  };
  export type Move = Change & {
    readonly queueAction: typeof action.Call | typeof action.Skip;
  };
  export type Place = Change & {
    readonly queueAction: typeof action.Check | typeof action.Seat;
    readonly barberId: BarberId;
    readonly serviceId: ServiceId;
    readonly variantId: ServiceVariantId | null;
  };
  export type Answer = {
    readonly locationId: LocationId;
    readonly localDate: LocalDate;
    readonly tickets: readonly Ticket[];
    readonly affectedNumber: number | null;
    readonly available: boolean | null;
  };
}
