import { type Signal, computed, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { type Observable, from, map, of, switchMap } from 'rxjs';
import {
  Combinability,
  CouponValue,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type {
  Coupon,
  CouponGrant,
  GiftVoucher,
} from '@creativo/domains/loyalty/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  adoptVisitPhoto,
  appendTeamNote as appendTeamNotePipeline,
  attachVisitPhoto,
  saveTeamNote as saveTeamNotePipeline,
  type VisitPhotoSubject,
} from '@creativo/domains/customers/pipelines';
import { loadHeldGrants } from '@creativo/domains/loyalty/pipelines';
import type {
  AppointmentNotePorts,
  AppointmentPhotoPorts,
} from '@creativo/domains/customers/ports';
import {
  PrepaidAction,
  PrepaidState,
} from '@creativo/domains/booking/components';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';
import {
  Callables,
  type ClockPorts,
  type IdPorts,
} from '@creativo/domains/contracts/ports';
import type { CouponVoucherPorts } from '@creativo/domains/loyalty/ports';
import {
  type AppointmentId,
  ClientOperationId,
  type BarberId,
  type CouponGrantId,
  type CustomerId,
  type LocalDate,
  type OtpId,
  Result,
  type TimeZone,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { VoucherRefusal } from '@creativo/domains/loyalty/primitives';
import {
  CouponGrantSystem,
  type HeldGrant,
  VoucherSystem,
} from '@creativo/domains/loyalty/redemption';
import { VisitSidesSystem } from '@creativo/domains/customers/records';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { downscaleImage } from '@creativo/infrastructure/browser';
import type {
  VisitEditorGrantOption,
  VisitEditorPromoOption,
} from '../visit-editor/staff-visit-editor';

/** The same grant ids, in the same order — a sheet re-probing one visit reads nothing again. */
function sameIds(
  a: readonly CouponGrantId[],
  b: readonly CouponGrantId[],
): boolean {
  return a.length === b.length && a.every((id, index) => id === b.at(index));
}

/**
 * The shop's day a held coupon lapses on, or `null` for one that never
 * does. Which grants lapse, and when, is the system's
 * (`CouponGrantSystem.expiresAtUtcMs` — an instant); the card prints a DAY
 * on the shop's calendar («до 28.10»), so the instant is read in the shop's
 * zone here, at the boundary — a grant lapsing at 00:30 Sofia is one more
 * day held here, not one less.
 */
function expiresOnIn(grant: CouponGrant, timeZone: TimeZone): LocalDate | null {
  const expiresAt = CouponGrantSystem.expiresAtUtcMs(grant);
  return expiresAt === null
    ? null
    : ZonedTimeSystem.toLocal(expiresAt, timeZone).localDate;
}

export interface StaffDayVisitSidesDeps {
  readonly notes: AppointmentNotePorts;
  readonly photos: AppointmentPhotoPorts;
  readonly couponsVouchers: CouponVoucherPorts;
  readonly clock: ClockPorts;
  readonly ids: IdPorts;
  readonly gateway: GatewayPorts;
  readonly zone: Signal<TimeZone | null>;
  readonly currentUserId: () => UserId | null;
  readonly sessionRevision: () => OtpId | null;
  readonly readNow: () => UtcEpochMs;
}

export interface StaffDayVisitSides {
  readonly teamNote: Signal<string | null>;
  readonly visitPhotos: Signal<readonly AppointmentPhoto[]>;
  readonly photoBusy: Signal<boolean>;
  readonly grants: Signal<readonly VisitEditorGrantOption[]>;
  readonly promos: Signal<readonly VisitEditorPromoOption[]>;
  readonly probeNote: (appointmentId: AppointmentId | null) => void;
  readonly teamNoteOf: (
    appointmentId: AppointmentId,
  ) => string | null | undefined;
  readonly saveTeamNote: (
    appointmentId: AppointmentId,
    text: string | null,
  ) => Promise<boolean>;
  readonly appendTeamNote: (
    appointmentId: AppointmentId,
    line: string,
  ) => Promise<boolean>;
  readonly probePhotos: (appointmentId: AppointmentId | null) => void;
  readonly attachPhoto: (request: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly file: Blob;
  }) => Promise<boolean>;
  readonly adoptPhoto: (reference: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly path: string;
    readonly url: string;
    readonly label: string | null;
  }) => Promise<boolean>;
  readonly removePhoto: (photo: AppointmentPhoto) => Promise<boolean>;
  readonly probeGrants: (
    customerId: CustomerId | null,
    billGrantIds?: readonly CouponGrantId[],
  ) => void;
  readonly resolveCode: (code: string) => Promise<Coupon | null>;
  readonly resolveVoucher: (
    code: string,
    appointmentId: AppointmentId | null,
  ) => Promise<{
    readonly voucher: Pick<GiftVoucher, 'id' | 'code' | 'balanceCents'>;
    readonly refusal: VoucherRefusal | null;
  } | null>;
}

/**
 * Live team note, visit photos, client grant options, promo codes, and gift
 * voucher lookup for the open visit in `StaffDayStore`. Must be invoked within
 * an Angular injection context (for `toSignal` / `toObservable`).
 */
export function createStaffDayVisitSides(
  deps: StaffDayVisitSidesDeps,
): StaffDayVisitSides {
  /* ── The team's note on the OPEN visit ──────────────────────────── */

  /** The appointment whose note the sheet is reading, or `null`. */
  const _noteFor = signal<AppointmentId | null>(null);

  /**
   * The sheet's own subscription, like `probeDay`: one listener while a
   * visit is open, none when it is not. The note lives in a staff-only
   * sibling collection (see `AppointmentNotes`), so it is read beside the
   * appointment rather than off it.
   */
  const probeNote = (appointmentId: AppointmentId | null): void => {
    if (appointmentId === _noteFor()) return;
    _noteFor.set(appointmentId);
  };

  /**
   * The listener's latest answer, NAMED BY THE VISIT it answers for — a
   * sheet that hops to another visit of the party must not read the last
   * one's note while the new one loads.
   */
  const noteRead = toSignal(
    toObservable(_noteFor).pipe(
      switchMap((id) =>
        id === null
          ? of(null)
          : deps.notes
              .observeAppointmentNote(id)
              .pipe(map((result) => ({ id, result }))),
      ),
    ),
    { initialValue: null },
  );

  /**
   * The stored note of `appointmentId` as this device hears it now, or
   * `undefined` when it cannot say — nobody is listening to that visit's
   * note, it has not answered yet, or it failed. What a save measures a
   * colleague's note against (`VisitSidesSystem.movedUnder`): a note this
   * device does not hear is not judged, never guessed. A stored note of
   * blanks is no note (the write never leaves one).
   */
  const teamNoteOf = (
    appointmentId: AppointmentId,
  ): string | null | undefined => {
    const read = noteRead();
    if (
      read === null ||
      read.id !== appointmentId ||
      read.id !== _noteFor() ||
      !read.result.ok
    ) {
      return undefined;
    }
    const note = read.result.value;
    return note === null || VisitSidesSystem.storedNote(note.text) === null
      ? null
      : note.text;
  };

  /** The note's text, or `null` — while loading, while absent, or with no visit open. */
  const teamNote = computed<string | null>(() => {
    const id = _noteFor();
    return id === null ? null : (teamNoteOf(id) ?? null);
  });

  /* ── The shop's photos of the open visit ────────────────────────── */

  const _photosFor = signal<AppointmentId | null>(null);

  /** Read the visit's photos live beside it, like the note; `null` releases them. */
  const probePhotos = (appointmentId: AppointmentId | null): void => {
    if (appointmentId === _photosFor()) return;
    _photosFor.set(appointmentId);
  };

  const photosResult = toSignal(
    toObservable(_photosFor).pipe(
      switchMap(
        (
          id,
        ): Observable<Result<readonly AppointmentPhoto[], RepositoryError>> =>
          id === null
            ? of(Result.ok([]))
            : deps.photos.observeAppointmentPhotos(id),
      ),
    ),
    { initialValue: undefined },
  );

  /**
   * The open visit's photos in the order they were taken — none while
   * loading, absent, or with no visit open. The order is the port's
   * (`ObserveAppointmentPhotos`: ascending by `takenAtUtcMs`, stably — the
   * adapter's sort stands in for an `orderBy`, which would need a composite
   * index for a list never longer than a visit).
   */
  const visitPhotos = computed<readonly AppointmentPhoto[]>(() => {
    const result = photosResult();
    if (result === undefined || !result.ok) return [];
    return result.value;
  });

  const _photoWork = signal(0);
  /** A photo is going up or coming down. */
  const photoBusy = computed(() => _photoWork() > 0);

  /** The visit a picture goes onto, its ids as the caller read them off it, and the session's taker. */
  const photoSubjectOf = (request: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
  }): VisitPhotoSubject => ({
    appointmentId: request.appointmentId,
    barberId: request.barberId,
    clientCustomerId: request.clientCustomerId,
    clientLabel: request.clientLabel,
    takenByUserId: deps.currentUserId(),
  });

  /**
   * A shutter press: the picture sized for the wire HERE (`downscaleImage`
   * — the guard judges the downscaled blob), then `attachVisitPhoto`: the
   * upload guard BEFORE anything is read or sent (`media.port.ts`: limits
   * are never the adapter's), the photo's id and instant stamped from the
   * store's id source and clock, its taker from the session
   * (`notes-photos.port.ts`), its bytes up and its document written. `true`
   * once the photo is on the visit — the live read draws it; the caller has
   * no thumbnail to place. A refusal or a failure is `false`.
   */
  const attachPhoto = async (request: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly file: Blob;
  }): Promise<boolean> => {
    _photoWork.update((count) => count + 1);
    try {
      const sized = await downscaleImage(request.file);
      const result = await attachVisitPhoto({
        ...deps.photos,
        ...deps.ids,
        ...deps.clock,
      })({
        ...photoSubjectOf(request),
        sessionRevision: deps.sessionRevision(),
        image: sized.image,
        width: sized.width,
        height: sized.height,
      });
      return result.ok;
    } finally {
      _photoWork.update((count) => count - 1);
    }
  };

  /**
   * One of the shop's own pictures onto the visit: a document, no bytes
   * (`adoptVisitPhoto` — the same record builder as a shot, a `LIBRARY`
   * origin).
   */
  const adoptPhoto = async (reference: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly path: string;
    readonly url: string;
    readonly label: string | null;
  }): Promise<boolean> => {
    _photoWork.update((count) => count + 1);
    try {
      const result = await adoptVisitPhoto({
        ...deps.photos,
        ...deps.ids,
        ...deps.clock,
      })({
        ...photoSubjectOf(reference),
        path: reference.path,
        url: reference.url,
        label: reference.label,
      });
      return result.ok;
    } finally {
      _photoWork.update((count) => count - 1);
    }
  };

  const removePhoto = async (photo: AppointmentPhoto): Promise<boolean> => {
    _photoWork.update((count) => count + 1);
    try {
      const result = await deps.photos.deleteAppointmentPhoto(photo);
      return result.ok;
    } finally {
      _photoWork.update((count) => count - 1);
    }
  };

  /* ── Grants, promo codes, and gift vouchers ─────────────────────── */

  /**
   * The client RECORD whose usable coupons the sheet is offering, with the
   * grants the open visit's SAVED bill names — or `null`.
   */
  const _grantsFor = signal<{
    readonly customerId: CustomerId;
    readonly billGrantIds: readonly CouponGrantId[];
  } | null>(null);

  /**
   * THE CLIENT'S PROMISES, read while a visit is open (2026-09-10).
   *
   * The sheet's «Отстъпка» row offers the coupons the client already holds
   * — the shop keeping its own word, which a barber may do at the chair —
   * so they are read beside the visit, like the team note, and released
   * with it. They are held by the client RECORD (D29): the seat's
   * `subjectCustomerId`. A walk-in has no record and no grants; `null`
   * reads as none. One read per client rather than a listener: a grant does
   * not change under an open sheet, and the save re-checks it on the server
   * anyway.
   *
   * THE SAVED BILL'S GRANTS ride along (OR-13): a save burns the grant a
   * bill line names (`USED`), so the usable list no longer holds it — the
   * open visit's own grant-line ids (`billGrantIds`) are read beside it,
   * whatever their status (`loadHeldGrants`), so a burned reward still
   * shows on the visit that spent it.
   */
  const probeGrants = (
    customerId: CustomerId | null,
    billGrantIds: readonly CouponGrantId[] = [],
  ): void => {
    const current = _grantsFor();
    if (customerId === null) {
      if (current !== null) _grantsFor.set(null);
      return;
    }
    if (
      current !== null &&
      current.customerId === customerId &&
      sameIds(current.billGrantIds, billGrantIds)
    ) {
      return;
    }
    _grantsFor.set({ customerId, billGrantIds });
  };

  const grantsResult = toSignal(
    toObservable(_grantsFor).pipe(
      switchMap((probe) =>
        probe === null
          ? of(Result.ok<readonly HeldGrant[]>([]))
          : from(
              loadHeldGrants({ ...deps.couponsVouchers, ...deps.clock })(
                probe.customerId,
                probe.billGrantIds,
              ),
            ),
      ),
    ),
    { initialValue: undefined },
  );

  /** What the sheet's discount menu offers — empty while loading, on failure, or for nobody. */
  const grants = computed<readonly VisitEditorGrantOption[]>(() => {
    const result = grantsResult();
    if (result === undefined || !result.ok) return [];
    const zone = deps.zone();
    return result.value.map(({ grant, coupon }) => ({
      grantId: grant.id,
      couponId: coupon.id,
      label: coupon.name,
      value: CouponValue.sliceOf(grant),
      exclusive: Combinability.isExclusive(coupon.combinability),
      // The coupon's moment (revision 3 §4.6): the client card heads a
      // birthday gift with its band only when the coupon says so — a
      // grant that reaches it without one is a plain ticket, every day.
      couponOccasion: coupon.couponOccasion ?? null,
      // When it lapses, on the shop's calendar: the card's tickets print
      // it as their chip («до 28.10») and put the soonest first; a grant
      // that never lapses prints none (review 2: every ticket was chipless).
      expiresOn: zone === null ? null : expiresOnIn(grant, zone),
    }));
  });

  /**
   * THE SHOP'S LIVE CODES, read once for the day (owner, 2026-09-16: "you
   * are the staff — you know the valid promo codes; list them"): what the
   * sheet's «Промо код» kind offers as rows, so nobody types a code the
   * shop published. A failed read is an empty list — the voucher field
   * still takes a typed code, and the save re-resolves on the server.
   */
  const promosResult = toSignal(from(deps.couponsVouchers.listOpenCoupons()), {
    initialValue: undefined,
  });

  const promos = computed<readonly VisitEditorPromoOption[]>(() => {
    const result = promosResult();
    if (result === undefined || !result.ok) return [];
    return (
      result.value
        .map((coupon) => ({
          code: coupon.code,
          couponId: coupon.id,
          label: coupon.name,
          value: CouponValue.sliceOf(coupon),
          exclusive: Combinability.isExclusive(coupon.combinability),
        }))
        // By name, the way a barber says them — not by the store's own ids.
        .sort((a, b) => a.label.localeCompare(b.label, 'bg'))
    );
  });

  /**
   * A promo code typed at the counter → the enabled coupon it opens, or
   * `null` for no such code. A failed read is `null` too: at the chair,
   * "could not check" and "no such code" call for the same next move —
   * try again — and the save re-resolves the code on the server regardless.
   * A typed code that is not a code's shape opens nothing.
   */
  const resolveCode = async (code: string): Promise<Coupon | null> => {
    const typed = VoucherCode.parseTyped(code);
    if (!typed.ok || VoucherCode.prepaid(typed.value)) return null;
    const result = await deps.couponsVouchers.findCouponByCode(typed.value);
    return result.ok ? result.value : null;
  };

  /**
   * The other thing a typed code can be: a gift voucher, WHATEVER its state
   * — the sheet says why an empty or a void one will not take, which "no
   * such code" cannot (`VoucherSystem.refusal`, at the store's clock).
   */
  const resolveVoucher = async (
    code: string,
    appointmentId: AppointmentId | null,
  ): Promise<{
    readonly voucher: Pick<GiftVoucher, 'id' | 'code' | 'balanceCents'>;
    readonly refusal: VoucherRefusal | null;
  } | null> => {
    const typed = VoucherCode.parseTyped(code);
    if (!typed.ok) return null;
    if (VoucherCode.prepaid(typed.value)) {
      const op = ClientOperationId.parse(deps.ids.nextId());
      if (!op.ok || !appointmentId) return null;
      const answer = await deps.gateway.callableClient(Callables.ManagePrepaid)(
        {
          prepaidAction: PrepaidAction.Resolve,
          code: typed.value,
          appointmentId,
          operationId: op.value,
          customerId: null,
        },
      );
      const row = answer.ok ? answer.value.items[0] : null;
      if (!row || row.prepaidState !== PrepaidState.Available) return null;
      return {
        voucher: {
          id: row.id,
          code: typed.value,
          balanceCents: row.balanceCents,
        },
        refusal: null,
      };
    }
    const result = await deps.couponsVouchers.findGiftVoucherByCode(
      typed.value,
    );
    if (!result.ok || result.value === null) return null;
    return {
      voucher: result.value,
      refusal: VoucherSystem.refusal(result.value, deps.readNow()),
    };
  };

  /**
   * Writes straight through; an empty text deletes — `saveTeamNote`
   * (`@creativo/domains/<owner>/pipelines`, D-10.2: the one record builder it shares with
   * `appendTeamNote`), its author from the store's session and its instant
   * from the store's clock. `true` once the note is written.
   */
  const saveTeamNote = async (
    appointmentId: AppointmentId,
    text: string | null,
  ): Promise<boolean> => {
    const result = await saveTeamNotePipeline({
      ...deps.notes,
      ...deps.clock,
    })({ appointmentId, text, authorUserId: deps.currentUserId() });
    return result.ok;
  };

  /**
   * A line added BELOW the visit's note, never over it — what a cancel's
   * «Друго…» files (D23: the words staff type are the visit's note, not
   * the seat's reason): `appendTeamNote` (`@creativo/domains/<owner>/pipelines`) reads the note
   * on the server, joins the line below it and writes the joined text —
   * stamped from the session and the store's clock — in ONE transaction, so
   * a concurrent edit is re-read and kept above the line, never lost.
   * Offline the transaction refuses and nothing is written over the
   * server's note: a failure the sheet says (`false`); blank text writes
   * nothing and is none (the pipeline's `ok(null)`), saying nothing.
   */
  const appendTeamNote = async (
    appointmentId: AppointmentId,
    line: string,
  ): Promise<boolean> => {
    const result = await appendTeamNotePipeline({
      ...deps.notes,
      ...deps.clock,
    })({
      appointmentId,
      line,
      authorUserId: deps.currentUserId(),
    });
    return result.ok;
  };

  return {
    teamNote,
    visitPhotos,
    photoBusy,
    grants,
    promos,
    probeNote,
    teamNoteOf,
    saveTeamNote,
    appendTeamNote,
    probePhotos,
    attachPhoto,
    adoptPhoto,
    removePhoto,
    probeGrants,
    resolveCode,
    resolveVoucher,
  };
}
