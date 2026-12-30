import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import {
  type AppointmentId,
  type AppointmentPhotoId,
  type BarberId,
  type CouponGrantId,
  type CouponId,
  type Currency,
  type CustomerId,
  type DraftPersonKey,
  type DurationMinutes,
  type LocalDate,
  type LocationId,
  type MinuteOfDay,
  type PriceCents,
  type SeatId,
  type ServiceId,
  type ServiceVariantId,
  Tag,
  type TimeZone,
  type TrackMinute,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type { VoucherRefusal } from '@creativo/domains/loyalty/primitives';
import {
  CancelledSide,
  type StaffEditDraft,
} from '@creativo/domains/booking/components';
import {
  CouponOccasion,
  CouponValue,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import { Email, type ShopNow } from '@creativo/domains/foundation/components';
import type { VisitSides } from '@creativo/domains/customers/components';
import type { RowVerb } from '../row-verb';
import type { EditorPage } from './visit-editor.vm';

/* ────────────────────────────────────────────────────────────────────────
 * THE INPUT CONTRACT & SHARED DRAFT / STACK TYPES
 * ──────────────────────────────────────────────────────────────────────── */

/** One sold service inside the visit — a seat, in the domain's vocabulary. */
export interface VisitEditorLeg {
  /** The seat — a stored one, or one the sheet minted (`draft-…`, a seat id by construction). */
  readonly seatId: SeatId;
  /** The catalogue's id — what an ADDED leg is priced and timed by. */
  readonly serviceId: ServiceId;
  /**
   * The variant chosen, or `null` for a service that declares none. A
   * service WITH variants is only ever offered per variant — the server
   * refuses a bare seat on it, because the price moves with the choice.
   */
  readonly variantId: ServiceVariantId | null;
  /**
   * WHOSE seat, as the owner of this sheet keys people (`vm.people`, the
   * sheet's own draft key). Absent on a leg the sheet minted itself; the
   * draft seeds it to the first person.
   */
  readonly clientId?: DraftPersonKey;
  readonly serviceLabel: string;
  readonly durationMinutes: DurationMinutes;
  /**
   * The chair's CATALOGUE minutes for this seat, as the dashboard resolved
   * them — the base terms for a seat booked without a variant on a service
   * that has some.
   */
  readonly catalogMinutes?: DurationMinutes | null;
  /**
   * The leg's PRICE — the seat's stored one, or the catalogue's for a leg
   * the sheet added — in its currency; `null` when unknown («по договорка»).
   */
  readonly priceCents: PriceCents | null;
  readonly currency: Currency;
  /** The price as the owner worded it — display only, never parsed back. */
  readonly priceLabel: string | null;
  /** The seat's chair. */
  readonly barberId: BarberId;
  readonly barberName: string;
  readonly barberTone: number;
  /** The stored terms differ from the catalogue's — staff repriced or re-timed this seat. */
  readonly overridden: boolean;
}

/** One status transition the graph currently allows, already named. */
export interface VisitEditorVerb {
  readonly rowVerb: RowVerb;
  readonly label: string;
  readonly destructive: boolean;
}

/** `Запази` — the whole draft, as ONE intent, and the sheet's ONLY commit. */
export type VisitEditorCommit = StaffEditDraft;

/** WHAT SETTLED THIS CHAIR — the head of a cancelled or no-showed sheet. */
export interface VisitEditorResolution {
  readonly bookingStatus:
    typeof BookingStatus.Cancelled | typeof BookingStatus.NoShow;
  readonly by: CancelledSide | null;
  readonly whenLabel: string;
  readonly detail: string | null;
}

export interface VisitEditorPeer {
  /** The row this pushes the sheet to — `appointmentId#barberId`. */
  readonly rowId: string;
  /** Who is in that chair. On a party this is usually NOT this sheet's client. */
  readonly clientLabel: string;
  readonly chairName: string;
  readonly chairAvatarSrc?: string | null;
  readonly clientAvatarSrc?: string | null;
  readonly chairTone: number;
  /** `16:00 – 16:30`, already localized. */
  readonly timeLabel: string;
}

export interface VisitEditorVm {
  readonly repeatSeriesId?: AppointmentId;
  readonly appointmentId: AppointmentId | null;
  readonly revision?: number | null;
  readonly rowId: string;
  readonly peers: readonly VisitEditorPeer[];
  readonly dayKey: LocalDate;
  readonly dayLabel: string;
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
  readonly legs: readonly VisitEditorLeg[];
  readonly clientLabel: string;
  readonly people?: readonly VisitEditorClientOption[];
  readonly leftOffServices?: readonly {
    readonly serviceId: ServiceId;
    readonly serviceLabel: string;
  }[];
  readonly clientUserId: UserId | null;
  readonly clientCustomerId: CustomerId | null;
  readonly phone: string | null;
  readonly phoneHref: string | null;
  readonly clientMeta: string | null;
  readonly note: string | null;
  readonly teamNote: string | null;
  readonly attachmentsClosed: boolean;
  readonly photos?: readonly VisitEditorPhoto[];
  readonly photoBusy?: boolean;
  readonly priceLabel: string | null;
  readonly priceCents: PriceCents | null;
  readonly currency: Currency;
  readonly tipLabel: string | null;
  readonly tipCents: PriceCents | null;
  readonly discounts: readonly VisitEditorDiscount[];
  readonly vouchers: readonly VisitEditorVoucher[];
  readonly resolution: VisitEditorResolution | null;
  readonly bookingStatus: BookingStatus | null;
  readonly statusLabel: string;
  readonly arrivedMinute: MinuteOfDay | null;
  readonly locationId: LocationId | null;
  readonly timeZone: TimeZone | null;
  readonly chairId: BarberId | null;
  readonly chairName: string;
  readonly chairTone: number;
  readonly neighbours: readonly VisitEditorNeighbour[];
  readonly rosterStartMinute: TrackMinute;
  readonly rosterEndMinute: TrackMinute;
  readonly now: ShopNow | null;
  readonly primaryVerb: VisitEditorVerb | null;
  readonly overflowVerbs: readonly VisitEditorVerb[];
  readonly acting: boolean;
}

/** The surroundings of whatever day the frame is currently drawing. */
export interface VisitEditorFrameDay {
  readonly neighbours: readonly VisitEditorNeighbour[];
  readonly rosterStartMinute: TrackMinute;
  readonly rosterEndMinute: TrackMinute;
  readonly nowMinute: MinuteOfDay | null;
}

/** Another booking in the frame's chair that day — drawn around the block, on the frame's axis. */
export interface VisitEditorNeighbour {
  readonly name: string;
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
  readonly tone: number;
}

/** One catalogue row for the pushed add-service page. */
export interface VisitEditorServiceOption {
  readonly id: string;
  readonly serviceId: ServiceId;
  readonly variantId: ServiceVariantId | null;
  readonly label: string;
  readonly serviceLabel?: string;
  readonly variantLabel?: string | null;
  readonly minutes: DurationMinutes;
  readonly priceCents: PriceCents | null;
  readonly currency: Currency;
  readonly priceLabel: string | null;
  readonly coverSrc?: string | null;
  /** An ADD-ON (`ServiceAddOn.upsellOnly`): sold beside another service, seated right after it. */
  readonly upsellOnly?: boolean;
  /**
   * The add-ons offered beside this service (`AddOnSystem.offeredWith`), in
   * catalogue order — none for a service that offers none, nor for an
   * add-on itself.
   */
  readonly addOnIds?: readonly ServiceId[];
}

/** One of the shop's photos of the visit, as the sheet shows it. */
export type VisitEditorPhoto = AppointmentPhoto & {
  readonly barberName: string | null;
  readonly clientAvatarSrc?: string | null;
  /** Its way into a service's gallery; absent or `null` — the page offers none. */
  readonly gallery?: VisitEditorPhotoGallery | null;
};

/** A service whose gallery a visit photo may go into, named. */
export interface VisitEditorGalleryService {
  readonly id: ServiceId;
  readonly label: string;
}

/**
 * «Добави в галерията на услугата» on a visit photo's page: the services
 * the system offers it to for the person at the book
 * (`ServicePhotoSystem.galleryServicesOf` — never empty here), and what
 * becomes of it there, said before the tap.
 */
export interface VisitEditorPhotoGallery {
  readonly services: readonly VisitEditorGalleryService[];
  /**
   * The client's record lets it show (`ServicePhotoSystem.consentHolds`):
   * `true` it shows at once, `false` it waits for their yes, seen only by
   * the team; `null` while the record is unread or could not be read.
   */
  readonly showsNow: boolean | null;
  /** An add is on its way. */
  readonly busy: boolean;
}

/** «Добави в галерията на услугата», picked: this photo, that service's gallery. */
export interface VisitEditorGalleryPick {
  readonly photoId: AppointmentPhotoId;
  readonly serviceId: ServiceId;
}

/** One of the shop's own pictures — a catalogue cover, a work shot — on offer to a visit. */
export interface VisitEditorLibraryImage {
  readonly id: string;
  readonly url: string;
  readonly path: string;
  readonly label: string;
}

/** One person for the pushed add-client page. */
export interface VisitEditorClientOption {
  readonly id: DraftPersonKey;
  readonly label: string;
  readonly phone: string | null;
  readonly phoneHref: string | null;
  readonly meta: string | null;
  readonly avatarSrc?: string | null;
  readonly email: Email | null;
  readonly noAccount?: boolean;
  readonly customerId?: CustomerId | null;
}

/** A section of the add-client page before anything is typed. */
export interface VisitEditorClientSection {
  readonly id: string;
  readonly title: string;
  readonly clients: readonly VisitEditorClientOption[];
}

export type VisitEditorDiscount = StaffEditDraft.Discount;
export type VisitEditorVoucher = StaffEditDraft.Voucher;

/** A coupon THIS client already holds — one option in the discount menu. */
export interface VisitEditorGrantOption {
  readonly grantId: CouponGrantId;
  readonly couponId: CouponId;
  readonly label: string;
  readonly value: CouponValue;
  readonly exclusive: boolean;
  readonly couponOccasion: CouponOccasion | null;
  readonly expiresOn?: LocalDate | null;
}

/** One of the shop's live promo codes — offered as a row, never typed. */
export interface VisitEditorPromoOption {
  readonly code: VoucherCode;
  readonly couponId: CouponId;
  readonly label: string;
  readonly value: CouponValue;
  readonly exclusive: boolean;
}

/** The answer to a typed code, keyed by the code it answers. */
export interface VisitEditorCodeResult {
  readonly code: string;
  readonly promo: {
    readonly label: string;
    readonly value: CouponValue;
    readonly exclusive: boolean;
  } | null;
  readonly voucher: VisitEditorVoucher | null;
  readonly refusal: VoucherRefusal | null;
}

/* ── The draft ─────────────────────────────────────────────────────────── */

export type DraftLeg = Omit<VisitEditorLeg, 'barberId'> & {
  readonly barberId: BarberId | null;
  readonly clientId: DraftPersonKey;
  readonly typedPriceCents: PriceCents | null;
};

export interface DraftClient {
  readonly id: DraftPersonKey;
  readonly label: string;
  readonly phone: string | null;
  readonly phoneHref: string | null;
  readonly meta: string | null;
  readonly avatarSrc?: string | null;
  readonly email: Email | null;
  readonly noAccount?: boolean;
  readonly customerId?: CustomerId | null;
}

export interface VisitDraft {
  readonly revision: number | null;
  readonly dayKey: LocalDate;
  readonly dayLabel: string;
  readonly startMinute: TrackMinute;
  readonly durationOverride: DurationMinutes | null;
  readonly chairId: BarberId | null;
  readonly locationId: LocationId | null;
  readonly legs: readonly DraftLeg[];
  readonly clients: readonly DraftClient[];
  readonly note: string | null;
  readonly discounts: readonly VisitEditorDiscount[];
  readonly vouchers: readonly VisitEditorVoucher[];
  readonly tipCents: PriceCents | null;
  readonly drawn: VisitSides;
}

/** A chair the picker offers — the shop's roster, not this visit's. */
export interface VisitEditorBarberOption {
  readonly id: BarberId;
  readonly label: string;
  readonly tone: number;
  readonly avatarSrc: string | null;
}

/** A shop, as the «Салон» row offers it. */
export interface VisitEditorShopOption {
  readonly id: LocationId;
  readonly label: string;
  readonly address: string;
  readonly lat: number;
  readonly lng: number;
}

/** How deep the client stack goes; a push past it replaces the top page (§2.2). */
export const MAX_PAGE_DEPTH = 4;

/** Where a pushed page's focus arrives (§2.3). */
export const PageArrival = {
  Container: 'CONTAINER',
  Section: 'SECTION',
} as const;
export type PageArrival = Tag<typeof PageArrival>;

export interface EditorStackPage {
  readonly editorPage: EditorPage;
  readonly subjectId: string | null;
  readonly originTestId: string | null;
  readonly returnTo: EditorStackPage | null;
  readonly returnScrollTop: number;
}

/** Which of a ladder leg's chips has its menu open — the field `legMenuFace`. */
export const LegMenuFace = {
  Variant: 'VARIANT',
  Client: 'CLIENT',
} as const;
export type LegMenuFace = (typeof LegMenuFace)[keyof typeof LegMenuFace];

/** The one open leg menu: whose seat, and which chip. */
export type LegMenu = {
  readonly seatId: SeatId;
  readonly legMenuFace: LegMenuFace;
};
