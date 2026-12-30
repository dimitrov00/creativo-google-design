import {
  AppointmentId,
  type BarberId,
  type ClientOperationId,
  type CouponGrantId,
  type DurationMinutes,
  type EndMinute,
  GuestKey,
  type LocalDate,
  type LocationId,
  type MinuteOfDay,
  type PriceCents,
  Result,
  SeatId,
  type ServiceId,
  type ServiceVariantId,
  type UserId,
  type CartLineId,
  type UtcEpochMs,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { BarberPreference } from './barber-pref.data';
import type { BookingContact } from './booking-contact.data';
import { CallAnswer } from '@creativo/domains/contracts/components';
import type {
  DiscountMethod,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import type { DiscountSource } from './discount-provenance.data';
import type { E164, Email } from '@creativo/domains/foundation/components';
import { EditCommand as EditCommandTag, ResizeEdge } from './edit-command.data';

import type { Placement } from './placement-kind.data';
import type { SeatLabel } from './seat-label.data';

import { CancellationReason } from './cancellation-reason.data';

/**
 * Who a requested seat is for — the ONLY source of these strings, named after
 * the field they type (`requestedSubjectRole`). Moved here from
 * `guest-label.system.ts` (Law 8: the call component types with it, Phase 4a
 * 4A-6); `MoveSubjectRole` and `CommitSubjectRole` (the same values) retired
 * into it.
 */
export const RequestedSubjectRole = {
  /** The booker, bound to the verified token — never to the payload. */
  Self: 'SELF',
  /** A person with an account of their own, carried by a staff edit or a move. */
  Companion: 'COMPANION',
  /** Somebody with no account: their label is their identity on the wire. */
  Guest: 'GUEST',
} as const;
export type RequestedSubjectRole =
  (typeof RequestedSubjectRole)[keyof typeof RequestedSubjectRole];

/**
 * Two wire values that say the same thing ({@link BookingCall.sameCommands}):
 * equal scalars; arrays equal item by item, IN ORDER; records holding the
 * same keys with equal values, whatever order the keys were written in.
 * The wire is plain JSON-shaped data (Law 5) — no prototype, no cycle, and
 * absent is `null`, never `undefined` — so nothing else needs a rule.
 */
function sameWire(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    return false;
  }
  const list = Array.isArray(a);
  if (list !== Array.isArray(b)) return false;
  if (list) {
    const left = a as readonly unknown[];
    const right = b as readonly unknown[];
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (!sameWire(left[i], right[i])) return false;
    }
    return true;
  }
  const left = a as { readonly [key: string]: unknown };
  const right = b as { readonly [key: string]: unknown };
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    if (!Object.hasOwn(right, key) || !sameWire(left[key], right[key])) {
      return false;
    }
  }
  return true;
}

/**
 * THE BOOKING WIRE (Phase 4a 4A-4) — the request the booking callables take
 * and the answers they give, typed (branded) on the web side; the server
 * decodes `unknown` into the raw twins (`SeatInput`, `SubjectInput`) with the
 * primitives' smart constructors. Every placement is the shop's wall clock
 * (`localDate` + minutes, Law 7.3): the pipeline, having loaded the
 * location, computes the instant ONCE. Money is `*Cents`; every
 * discriminator SCREAMING; an optional key is present with `null`.
 *
 * The root type is the commit (`commitBooking`): the shop, the ONE shop day
 * every seat is on, the seats, the client's idempotency key (the new
 * appointment's id), the contact snapshot, the rebooking edge, who places it
 * (`placement` — the appointment's own `Placement` stamp: `SELF` from
 * `/book`, `STAFF` from the staff day; the frozen wire told them apart by
 * the presence of `onBehalfOfUserId`, which the flipped wire always sends)
 * and — for the shop's own placement — the client it books for.
 */
export type BookingCall = BookingCall.Series & {
  readonly locationId: LocationId;
  readonly localDate: LocalDate;
  readonly seats: readonly BookingCall.Seat[];
  readonly attemptId: ClientOperationId;
  readonly contact: BookingContact.Input | null;
  readonly waitlistRequestId: WaitlistRequestId | null;
  readonly offerExpiresAtUtcMs: UtcEpochMs | null;
  readonly bookedFromAppointmentId: AppointmentId | null;
  readonly placement: Placement;
  readonly onBehalfOfUserId: UserId | null;
};

export const BookingCall = {
  single: { repeatSeriesId: null, repeatEveryWeeks: null, repeatSlots: null },
  /* ── builders: the web stores call these instead of hand-building literals ── */

  /** The booker's own seat. */
  selfSubject(): BookingCall.Subject.Self {
    return { requestedSubjectRole: RequestedSubjectRole.Self };
  },

  /**
   * A guest by label. `guestKey` is the cart's seat key text: a key that is
   * not one (`GuestKey.parse`) drops to `null`, never refuses — the guest is
   * then read by label alone, as today. No contact: a client's cart names
   * its guests, it never files their numbers (a walk-in's contact is the
   * shop's to take, {@link staffGuestSubject}).
   */
  guestSubject(
    label: string,
    guestKey: string | null,
  ): BookingCall.Subject.Guest {
    const key = guestKey === null ? null : GuestKey.parse(guestKey);
    return {
      requestedSubjectRole: RequestedSubjectRole.Guest,
      label,
      guestKey: key !== null && key.ok ? key.value : null,
      contact: null,
    };
  },

  /**
   * A guest the SHOP seats (the staff create): by label, read by label alone
   * (no cart key), with the contact the desk took for them — `null` for a
   * name only. A contact makes the server keep a client record for the
   * walk-in (OR-26).
   */
  staffGuestSubject(
    label: string,
    contact: BookingCall.GuestContact | null,
  ): BookingCall.Subject.Guest {
    return {
      requestedSubjectRole: RequestedSubjectRole.Guest,
      label,
      guestKey: null,
      contact,
    };
  },

  /**
   * The contact a guest carries (OR-26): the phone and the e-mail as
   * parsed, or `null` when neither is there — a name-only guest carries no
   * contact at all, never an empty one.
   */
  guestContact(
    phone: E164 | null,
    email: Email | null,
  ): BookingCall.GuestContact | null {
    return phone === null && email === null ? null : { phone, email };
  },

  /**
   * A client's cancel (code-only, D23): whatever the client typed files it
   * as `OTHER`; nothing typed, or only blanks, is `UNSPECIFIED` — the rule
   * the callable's decoder applied to the text until the wire carried the
   * code itself (Phase 4a 4A-4). The INTENT only: the store that sends it
   * names the act (`BookingCall.Operated`, WS-4.1).
   */
  clientCancel(
    appointmentId: AppointmentId,
    typedReason: string,
  ): BookingCall.CancelIntent {
    return {
      appointmentId,
      reason:
        typedReason.trim().length > 0
          ? CancellationReason.Other
          : CancellationReason.Unspecified,
    };
  },

  /**
   * The code a STAFF cancel files (D23 — the call carries the code only):
   * the reason the barber picked, or nothing (`null`, which the server
   * files as `UNSPECIFIED`). «Друго…» (`OTHER`) counts only with words
   * beside it — `OTHER` with a blank note is a door opened and not walked
   * through, so it files no code. The words themselves are the visit's
   * note, never the call's.
   */
  staffCancelReason(
    picked: CancellationReason | null,
    note: string,
  ): CancellationReason | null {
    return picked === CancellationReason.Other && note.trim().length === 0
      ? null
      : picked;
  },

  /** A person with an account of their own (a staff edit's or a carried seat's). */
  companionSubject(companionUserId: UserId): BookingCall.Subject.Companion {
    return {
      requestedSubjectRole: RequestedSubjectRole.Companion,
      companionUserId,
    };
  },

  /** One seat: WHAT, from WHOM, from when on the request's day, for whom. */
  seat(
    lineId: CartLineId,
    serviceId: ServiceId,
    variantId: ServiceVariantId | null,
    barberId: BarberId,
    barberPreference: BarberPreference | null,
    startMinutes: MinuteOfDay,
    subject: BookingCall.Subject,
  ): BookingCall.Seat {
    return {
      lineId,
      serviceId,
      variantId,
      barberId,
      barberPreference,
      startMinutes,
      subject,
    };
  },

  /** `MOVE`: the party (`seatIds: null`) or the named seats to a new start. */
  editMove(
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
    seatIds: readonly SeatId[] | null,
  ): BookingCall.EditCommand.Move {
    return {
      editCommand: EditCommandTag.Move,
      localDate,
      startMinutes,
      seatIds,
    };
  },

  /** `RESIZE` by the START handle: the new start. */
  editResizeStart(
    localDate: LocalDate,
    atMinutes: MinuteOfDay,
    seatIds: readonly SeatId[] | null,
  ): BookingCall.EditCommand.ResizeStart {
    return {
      editCommand: EditCommandTag.Resize,
      resizeEdge: ResizeEdge.Start,
      localDate,
      atMinutes,
      seatIds,
    };
  },

  /** `RESIZE` by the END handle: the new exclusive end. */
  editResizeEnd(
    localDate: LocalDate,
    atMinutes: EndMinute,
    seatIds: readonly SeatId[] | null,
  ): BookingCall.EditCommand.ResizeEnd {
    return {
      editCommand: EditCommandTag.Resize,
      resizeEdge: ResizeEdge.End,
      localDate,
      atMinutes,
      seatIds,
    };
  },

  editReprice(
    seatId: SeatId,
    priceCents: PriceCents,
  ): BookingCall.EditCommand.Reprice {
    return { editCommand: EditCommandTag.Reprice, seatId, priceCents };
  },

  editRedurate(
    seatId: SeatId,
    durationMinutes: DurationMinutes,
  ): BookingCall.EditCommand.Redurate {
    return { editCommand: EditCommandTag.Redurate, seatId, durationMinutes };
  },

  editRestaff(
    seatId: SeatId,
    barberId: BarberId,
  ): BookingCall.EditCommand.Restaff {
    return { editCommand: EditCommandTag.Restaff, seatId, barberId };
  },

  editAddSeat(
    seatId: SeatId,
    serviceId: ServiceId,
    variantId: ServiceVariantId | null,
    barberId: BarberId,
    localDate: LocalDate,
    startMinutes: MinuteOfDay,
    durationMinutes: DurationMinutes,
    addedSubject: BookingCall.AddedSubject,
  ): BookingCall.EditCommand.AddSeat {
    return {
      editCommand: EditCommandTag.AddSeat,
      seatId,
      serviceId,
      variantId,
      barberId,
      localDate,
      startMinutes,
      durationMinutes,
      addedSubject,
    };
  },

  editRemoveSeat(seatId: SeatId): BookingCall.EditCommand.RemoveSeat {
    return { editCommand: EditCommandTag.RemoveSeat, seatId };
  },

  editRelocate(locationId: LocationId): BookingCall.EditCommand.Relocate {
    return { editCommand: EditCommandTag.Relocate, locationId };
  },

  editDiscounts(
    discounts: readonly BookingCall.StaffDiscount[],
  ): BookingCall.EditCommand.Discounts {
    return { editCommand: EditCommandTag.Discounts, discounts };
  },

  editVouchers(
    codes: readonly VoucherCode[],
  ): BookingCall.EditCommand.Vouchers {
    return { editCommand: EditCommandTag.Vouchers, codes };
  },

  /* ── comparison ── */

  /**
   * Two batches that ask the server for the same thing (OR-4): the same
   * commands in the same order, each the same record whatever order its
   * keys were written in. The structural equality that replaced the staff
   * day's `JSON.stringify` text comparison, which called two equal batches
   * different when one command's keys had been built in another order.
   * Order still counts where the wire means it: the batch is folded in
   * order, and a scope names its seats in order.
   */
  // eslint-disable-next-line creativo/no-identity-mapper -- the typed door: callers compare command batches, the walker recurses over unknown
  sameCommands(
    a: readonly BookingCall.EditCommand[],
    b: readonly BookingCall.EditCommand[],
  ): boolean {
    return sameWire(a, b);
  },

  /* ── answer decoders: the only way an answer becomes branded data ── */

  /**
   * `commitBooking`'s answer — and `cancelAppointment`'s and
   * `rescheduleAppointment`'s, the same `{ appointmentId }` shape: an empty
   * or missing id is a failure, never a success.
   */
  decodeCommitted(raw: unknown): Result<BookingCall.Committed, PipelineError> {
    const answer = CallAnswer.read(raw);
    const appointmentId =
      answer === null
        ? null
        : CallAnswer.parsed(answer, 'appointmentId', AppointmentId.parse);
    return appointmentId === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId });
  },

  decodePreview(raw: unknown): Result<BookingCall.Preview, PipelineError> {
    const answer = CallAnswer.read(raw);
    const available = answer && CallAnswer.flag(answer, 'available');
    return available === null
      ? CallAnswer.unusable()
      : Result.ok({ available });
  },

  decodeTransitioned(
    raw: unknown,
  ): Result<BookingCall.Transitioned, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const appointmentId = CallAnswer.parsed(
      answer,
      'appointmentId',
      AppointmentId.parse,
    );
    const toBookingStatus = CallAnswer.tag(
      answer,
      'toBookingStatus',
      BookingStatus,
    );
    return appointmentId === null || toBookingStatus === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId, toBookingStatus });
  },

  decodeArrived(raw: unknown): Result<BookingCall.Arrived, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const appointmentId = CallAnswer.parsed(
      answer,
      'appointmentId',
      AppointmentId.parse,
    );
    const alreadyArrived = CallAnswer.flag(answer, 'alreadyArrived');
    return appointmentId === null || alreadyArrived === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId, alreadyArrived });
  },

  decodeCleared(raw: unknown): Result<BookingCall.Cleared, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const appointmentId = CallAnswer.parsed(
      answer,
      'appointmentId',
      AppointmentId.parse,
    );
    const alreadyClear = CallAnswer.flag(answer, 'alreadyClear');
    return appointmentId === null || alreadyClear === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId, alreadyClear });
  },

  decodeTipRecorded(
    raw: unknown,
  ): Result<BookingCall.TipRecorded, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const appointmentId = CallAnswer.parsed(
      answer,
      'appointmentId',
      AppointmentId.parse,
    );
    const seatId = CallAnswer.parsed(answer, 'seatId', SeatId.parse);
    const unchanged = CallAnswer.flag(answer, 'unchanged');
    return appointmentId === null || seatId === null || unchanged === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId, seatId, unchanged });
  },

  decodeStaffEdited(
    raw: unknown,
  ): Result<BookingCall.StaffEdited, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const appointmentId = CallAnswer.parsed(
      answer,
      'appointmentId',
      AppointmentId.parse,
    );
    const revision = CallAnswer.whole(answer, 'revision', 0);
    return appointmentId === null || revision === null
      ? CallAnswer.unusable()
      : Result.ok({ appointmentId, revision });
  },
} as const;

export namespace BookingCall {
  export type Series = {
    readonly repeatSeriesId: AppointmentId | null;
    readonly repeatEveryWeeks: number | null;
    readonly repeatSlots: readonly RepeatSlot[] | null;
  };
  export type RepeatSlot = {
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
  };
  /**
   * ONE seat shape for every booking call (a commit, a move, the cart):
   * WHAT and from WHOM, never a price or a duration — the server resolves
   * both — its start on the request's shop day, and for whom. The line's
   * barber PREFERENCE rides along: «Ivan, by name» and «whoever is free» are
   * different bookings the morning Ivan calls in sick.
   */
  export type Seat = {
    readonly lineId: CartLineId;
    readonly serviceId: ServiceId;
    readonly variantId: ServiceVariantId | null;
    readonly barberId: BarberId;
    readonly barberPreference: BarberPreference | null;
    readonly startMinutes: MinuteOfDay;
    readonly subject: Subject;
  };

  /**
   * What the desk took down about a guest so the shop can find them again
   * (OR-26) — the phone and the e-mail, each parsed (`PhoneSystem.parse`,
   * `Email.parse`) or `null`, never both `null` ({@link BookingCall.guestContact}).
   * A guest who carries one is a walk-in the server keeps a client record
   * for (`CustomerId.forWalkIn`), seated `WALK_IN`.
   */
  export type GuestContact = {
    readonly phone: E164 | null;
    readonly email: Email | null;
  };

  /**
   * ONE subject shape: the booker, a guest by label (with the cart's
   * `guestKey`, so two guests sharing a label are told apart; `null` reads
   * one label as one person — and, on the shop's own placement, the contact
   * the desk took, OR-26), or an account (a staff edit's or a carried
   * seat's — refused on a client cart, as today).
   */
  export type Subject = Subject.Self | Subject.Guest | Subject.Companion;
  export namespace Subject {
    export type Self = {
      readonly requestedSubjectRole: typeof RequestedSubjectRole.Self;
    };
    export type Guest = {
      readonly requestedSubjectRole: typeof RequestedSubjectRole.Guest;
      readonly label: string;
      readonly guestKey: GuestKey | null;
      /** The contact the desk took (OR-26); `null` for a name only — and always on a client's cart. */
      readonly contact: GuestContact | null;
    };
    export type Companion = {
      readonly requestedSubjectRole: typeof RequestedSubjectRole.Companion;
      readonly companionUserId: UserId;
    };
  }

  /**
   * The server's raw twin of {@link Seat} — foreign input after the edge's
   * `unknown`-decoding step, before the decision parses its ids (the L3
   * `…Input` escape): raw strings, a start that did not parse as `null`.
   */
  export type SeatInput = {
    readonly lineId: string;
    readonly serviceId: string;
    readonly variantId: string | null;
    readonly barberId: string;
    readonly barberPreference: BarberPreference | null;
    readonly startMinutes: number | null;
    readonly subject: SubjectInput;
  };

  /**
   * The raw twin of {@link Subject} — the account id before it is parsed. A
   * guest's contact is parsed already: the callable edge reads it once
   * (OR-26), and a part that does not parse is dropped there.
   */
  export type SubjectInput =
    | { readonly requestedSubjectRole: typeof RequestedSubjectRole.Self }
    | {
        readonly requestedSubjectRole: typeof RequestedSubjectRole.Companion;
        readonly companionUserId: string;
      }
    | {
        readonly requestedSubjectRole: typeof RequestedSubjectRole.Guest;
        readonly label: string;
        readonly guestKey: string | null;
        readonly contact: GuestContact | null;
      };

  /**
   * The client-minted id every mutating booking call carries (WS-4.1) — the
   * name of this ONE act, REQUIRED: the web mints it before the first send
   * and re-sends it on a retry, the edge refuses a call without one, and
   * the server keys the act's audit rows and its replay answer by it.
   */
  export type Operated = { readonly operationId: ClientOperationId };

  /**
   * `rescheduleAppointment`: the visit, the shop and day it moves to, the
   * cart that stands in for it, and the move's name (`attemptId`, required
   * since WS-4.1 — the web always minted one).
   */
  export type Reschedule = {
    readonly appointmentId: AppointmentId;
    /** The reviewed contact. Null preserves the existing appointment's details. */
    readonly contact: BookingContact.Input | null;
    readonly locationId: LocationId;
    readonly localDate: LocalDate;
    readonly seats: readonly Seat[];
    readonly attemptId: ClientOperationId;
  };

  /** What a cancel says — the visit and the code it is filed under — before the act is named. */
  export type CancelIntent = {
    readonly appointmentId: AppointmentId;
    readonly reason: CancellationReason;
  };

  /** `cancelAppointment`: the intent & its operation id. */
  export type Cancel = CancelIntent & Operated;

  /** A series action pins each occurrence to the visit and revision reviewed by staff. */
  export type SeriesReview = {
    readonly repeatSeriesId: AppointmentId | null;
    readonly expectedVersion: number | null;
  };

  /**
   * What a transition says: one seat (`seatId`) or the whole party (`null`).
   * A cancel carries its CODE only (D23): words a barber types beside
   * `OTHER` are the visit's note (`appointmentNotes/{appointmentId}`),
   * written by the staff day once the cancel has landed — never this call's.
   */
  export type TransitionIntent = SeriesReview & {
    readonly appointmentId: AppointmentId;
    readonly toBookingStatus: BookingStatus;
    readonly cancellationReason: CancellationReason | null;
    readonly seatId: SeatId | null;
  };

  /** `transitionAppointment`: the intent & its operation id. */
  export type Transition = TransitionIntent & Operated;

  /** `markArrived` / `clearArrival`: the visit & the act's operation id. */
  export type Arrival = { readonly appointmentId: AppointmentId } & Operated;

  /** What a tip says: `null` clears ("not recorded" — never zero). */
  export type TipIntent = {
    readonly appointmentId: AppointmentId;
    readonly seatId: SeatId;
    readonly amountCents: PriceCents | null;
  };

  /** `recordSeatTip`: the intent & its operation id. */
  export type Tip = TipIntent & Operated;

  /** What a staff edit says: one named intent — always an array of commands. */
  export type StaffEditIntent = SeriesReview & {
    readonly appointmentId: AppointmentId;
    readonly commands: readonly EditCommand[];
    /** «Запази въпреки застъпването» — the ONLY thing that turns the collision check off. */
    readonly acknowledgedOverlap: boolean;
  };

  /**
   * `staffEditAppointment`: the intent & the client's name for it — the
   * same id on every retry of the ONE intent (required since WS-4.1).
   */
  export type StaffEdit = StaffEditIntent & Operated;

  /**
   * Who an added seat is for: the visit's owner, or a guest by label — with
   * the contact the desk took for them (OR-26; `null` for a name only).
   */
  export type AddedSubject =
    | { readonly requestedSubjectRole: typeof RequestedSubjectRole.Self }
    | {
        readonly requestedSubjectRole: typeof RequestedSubjectRole.Guest;
        readonly label: SeatLabel;
        readonly contact: GuestContact | null;
      };

  /** A discount the shop applies in a `DISCOUNTS` command. */
  export type StaffDiscount =
    | {
        readonly discountSource: typeof DiscountSource.Grant;
        readonly grantId: CouponGrantId;
      }
    | {
        readonly discountSource: typeof DiscountSource.Code;
        /** Normalised (trimmed, upper-case). */
        readonly code: VoucherCode;
      }
    | {
        readonly discountSource: typeof DiscountSource.Manual;
        readonly discountMethod: typeof DiscountMethod.PercentOff;
        readonly discountPercent: number;
      }
    | {
        readonly discountSource: typeof DiscountSource.Manual;
        readonly discountMethod: typeof DiscountMethod.FixedAmount;
        readonly discountAmountCents: PriceCents;
      };

  /**
   * One staff command, its placement on the shop's wall clock — a `MOVE`
   * names its day and start, a `RESIZE` its day and the minute its handle
   * lands on (a start for `START`, an exclusive end for `END`), an
   * `ADD_SEAT` its day, start and duration; every other command as today.
   */
  export type EditCommand =
    | EditCommand.Move
    | EditCommand.ResizeStart
    | EditCommand.ResizeEnd
    | EditCommand.Reprice
    | EditCommand.Redurate
    | EditCommand.Restaff
    | EditCommand.AddSeat
    | EditCommand.RemoveSeat
    | EditCommand.Relocate
    | EditCommand.Discounts
    | EditCommand.Vouchers;
  export namespace EditCommand {
    export type Move = {
      readonly editCommand: typeof EditCommandTag.Move;
      readonly localDate: LocalDate;
      readonly startMinutes: MinuteOfDay;
      readonly seatIds: readonly SeatId[] | null;
    };
    export type ResizeStart = {
      readonly editCommand: typeof EditCommandTag.Resize;
      readonly resizeEdge: typeof ResizeEdge.Start;
      readonly localDate: LocalDate;
      readonly atMinutes: MinuteOfDay;
      readonly seatIds: readonly SeatId[] | null;
    };
    export type ResizeEnd = {
      readonly editCommand: typeof EditCommandTag.Resize;
      readonly resizeEdge: typeof ResizeEdge.End;
      readonly localDate: LocalDate;
      readonly atMinutes: EndMinute;
      readonly seatIds: readonly SeatId[] | null;
    };
    export type Reprice = {
      readonly editCommand: typeof EditCommandTag.Reprice;
      readonly seatId: SeatId;
      readonly priceCents: PriceCents;
    };
    export type Redurate = {
      readonly editCommand: typeof EditCommandTag.Redurate;
      readonly seatId: SeatId;
      readonly durationMinutes: DurationMinutes;
    };
    export type Restaff = {
      readonly editCommand: typeof EditCommandTag.Restaff;
      readonly seatId: SeatId;
      readonly barberId: BarberId;
    };
    export type AddSeat = {
      readonly editCommand: typeof EditCommandTag.AddSeat;
      readonly seatId: SeatId;
      readonly serviceId: ServiceId;
      readonly variantId: ServiceVariantId | null;
      readonly barberId: BarberId;
      readonly localDate: LocalDate;
      readonly startMinutes: MinuteOfDay;
      readonly durationMinutes: DurationMinutes;
      readonly addedSubject: AddedSubject;
    };
    export type RemoveSeat = {
      readonly editCommand: typeof EditCommandTag.RemoveSeat;
      readonly seatId: SeatId;
    };
    export type Relocate = {
      readonly editCommand: typeof EditCommandTag.Relocate;
      readonly locationId: LocationId;
    };
    export type Discounts = {
      readonly editCommand: typeof EditCommandTag.Discounts;
      readonly discounts: readonly StaffDiscount[];
    };
    export type Vouchers = {
      readonly editCommand: typeof EditCommandTag.Vouchers;
      /** Normalised, distinct. */
      readonly codes: readonly VoucherCode[];
    };
  }

  /* ── answers ── */
  /**
   * Every booking write's answer — commit, cancel, reschedule: the visit the
   * committed write is about (one decoder, `decodeCommitted`, reads all three).
   */
  export type Committed = { readonly appointmentId: AppointmentId };
  export type Preview = { readonly available: boolean };
  export type Transitioned = {
    readonly appointmentId: AppointmentId;
    readonly toBookingStatus: BookingStatus;
  };
  export type Arrived = {
    readonly appointmentId: AppointmentId;
    /** A second tap: the visit had already arrived — nothing written. */
    readonly alreadyArrived: boolean;
  };
  export type Cleared = {
    readonly appointmentId: AppointmentId;
    /** The visit had no arrival to clear — nothing written. */
    readonly alreadyClear: boolean;
  };
  export type TipRecorded = {
    readonly appointmentId: AppointmentId;
    readonly seatId: SeatId;
    /** The stored figure already was this one — nothing written. */
    readonly unchanged: boolean;
  };
  export type StaffEdited = {
    readonly appointmentId: AppointmentId;
    /** What the sheet sends as `expectedVersion` next. */
    readonly revision: number;
  };
}
