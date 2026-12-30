import type { CancelledSide } from '@creativo/domains/booking/components';
import type { Daypart } from '@creativo/domains/foundation/components';
import type { VisitRowOutcome } from '@creativo/domains/customers/components';
import type {
  AppointmentId,
  AppointmentPhotoId,
  LocalDate,
  MinuteOfDay,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import type { BookingStatus } from '@creativo/domains/booking/primitives';
import type { UiIconName } from '@creativo/ui/foundations';
import type {
  StaffEventLine,
  StaffEventRun,
} from './event-head/staff-event-line';

/*
 * ONE VISITS LIST, TWO PERSPECTIVES (client-card redesign §5.3, D5).
 *
 * «Моите часове» (a client reading their own bookings) and a client's
 * history on the staff card (a barber reading someone else's) draw the same
 * rows under the same section heads: a date tile that says what the section
 * does not, the event head's title and fact lines, one thing on the
 * trailing edge. What differs is data, never markup: the perspective picks
 * the row element and the words, the grain picks the section and the tile's
 * caption.
 *
 * The rows are built by pure functions that take the translated words
 * (`VisitWords`) and the catalogue (`VisitLookup`, its own contracts file)
 * as arguments, so a row
 * builds the same in a spec, in the client's page and in the staff sheet —
 * no DI anywhere, no NullInjectorError in anyone's TestBed.
 *
 * The list's own vocabulary is the visit family of `@creativo/domains/<owner>/components`: who
 * reads (`VisitPerspective`), what a section heads (`VisitGrain`), how a
 * visit went (`VisitRowOutcome`) and the funnel's choice (`VisitFilter`),
 * SCREAMING tags re-exported here for the templates and hosts. A row IS a
 * `SectionRow` and a `FilterRow` — its shop day and minute, its outcome — so
 * it goes to the system as it is (Law 3, zero inbound mapping). Where a tag
 * reaches the DOM or a key, its lower-case word comes from ONE table
 * (`visitFilterWords`, `visitGrainWords`, `visitPerspectiveWords` of
 * `@creativo/infrastructure/i18n`).
 */

export {
  VisitFilter,
  VisitGrain,
  VisitPerspective,
  VisitRowOutcome,
} from '@creativo/domains/customers/components';

/**
 * ≙ SwiftUI's `.listStyle(…)`. `insetGrouped` runs the rows as one
 * segmented group per section (the client's look); `plain` sets them on the
 * page under pinned heads (the staff history, the glance's rows). Values:
 * external contract — hosts set the input as a static template attribute
 * (`listStyle="insetGrouped"`), so the dictionary keeps that spelling
 * (pass D, D-8.8).
 */
export const VisitListStyle = {
  InsetGrouped: 'insetGrouped',
  Plain: 'plain',
} as const;
export type VisitListStyle =
  (typeof VisitListStyle)[keyof typeof VisitListStyle];

/** What a row of the list is — the field `visitRowEntry`, the ONLY source of these strings. */
export const VisitRowEntry = {
  /** An appointment: a tile, the event head, a fact or a face. */
  Visit: 'VISIT',
  /** A request waiting for a free slot: a glyph in place of the tile. */
  Waitlist: 'WAITLIST',
} as const;
export type VisitRowEntry = (typeof VisitRowEntry)[keyof typeof VisitRowEntry];

/** Which fact ends a staff row's second line — the field `trailingFactFace`. */
export const TrailingFactFace = {
  /** Money, `formatCents`'s «27,50 €». */
  Amount: 'AMOUNT',
  /** A state in words beside its glyph — «Заявен», «Не дойде». */
  Status: 'STATUS',
  /** «Този час»: the appointment the sheet is open on. */
  Badge: 'BADGE',
} as const;
export type TrailingFactFace =
  (typeof TrailingFactFace)[keyof typeof TrailingFactFace];

/**
 * The tone of a staff row's state-in-words fact (`VisitTrailingFact`'s
 * `STATUS` face): `warning` tints the glyph, `neutral` keeps it detail.
 * Values: external contract — the fact's `data-tone` CSS hook, so the
 * dictionary keeps that spelling (pass D, D-8.2).
 */
export const StatusFactTone = {
  Neutral: 'neutral',
  Warning: 'warning',
} as const;
export type StatusFactTone =
  (typeof StatusFactTone)[keyof typeof StatusFactTone];

/**
 * A 16 px glyph at the end of a staff row's second line, before its fact —
 * staff only: the visit's photos (`client.photos`, counted), a discount
 * (`promo.coupon`), a voucher (`promo.voucher`). The glyph is drawn;
 * `label` is its visually hidden word.
 */
export interface VisitRowMark {
  readonly icon: UiIconName;
  readonly label: string;
  /** Printed beside the glyph; null for a mark that counts nothing. */
  readonly count: number | null;
}

/**
 * The trailing edge: who cut, as a small face, in BOTH perspectives
 * (revision 3 §2.5, §3.11: that is the sameness of the two screens), or
 * nothing where the row names nobody. `several` is a party with more than
 * one barber — its name is the group’s and the portraits are on barberGroup. Money, a state in words
 * and «Този час» are never here: they are the staff's fact, at the end of
 * the row's second line (`VisitTrailingFact`).
 */
export type VisitTrailing = {
  readonly avatarSrc: string | null;
  readonly name: string;
  readonly several: boolean;
} | null;

/**
 * What ends a STAFF row's second line (revision 3 §2.5, §3.11): money, a
 * state in words, or «Този час». At most one, and never the barber: the
 * face keeps the trailing edge in both perspectives (`trailing`), in a
 * column reserved on every row, so these facts end on one vertical line
 * and the amounts read as a column.
 */
export type VisitTrailingFact =
  /**
   * Money, always `formatCents` («27,50 €»): charged and primary on a worked
   * visit, booked, secondary and struck on a cancelled one.
   */
  | {
      readonly trailingFactFace: typeof TrailingFactFace.Amount;
      readonly text: string;
      readonly emphasis: 'primary' | 'secondary';
      readonly struck: boolean;
    }
  /**
   * A state in words beside its glyph — «Заявен», «Не дойде». `warning`
   * tints the GLYPH only; the word keeps the primary ink.
   */
  | {
      readonly trailingFactFace: typeof TrailingFactFace.Status;
      readonly icon: UiIconName;
      readonly text: string;
      readonly tone: StatusFactTone;
    }
  /** «Този час»: the appointment the sheet is open on. */
  | {
      readonly trailingFactFace: typeof TrailingFactFace.Badge;
      readonly text: string;
    }
  | null;

/** A thumb on `lib-visit-card` (`VisitCardVm.photos`); each opens its photo. */
export interface VisitRowPhoto {
  readonly id: AppointmentPhotoId;
  readonly url: string;
  readonly alt: string;
}

/**
 * What every row of the list carries, whichever entry it is — the two
 * entries below add their id, discriminated by `visitRowEntry`.
 */
export interface VisitRowFields {
  /** Available only when the subject's seats name more than one barber. */
  readonly barberGroup?: readonly {
    readonly name: string;
    readonly avatarSrc: string | null;
  }[];
  /**
   * The shop day the visit starts on (Law 7.3) — with `startMinutes`, the
   * order within a section (`VisitListSystem.sections`). A waiting request
   * starts on the first day it still watches.
   */
  readonly localDate: LocalDate;
  /** The minute of that shop day it starts at; a waiting request's is 0. */
  readonly startMinutes: MinuteOfDay;
  /** The section the row files under: `upcoming`, `YYYY-MM` or `YYYY`. */
  readonly sectionKey: string;
  readonly upcoming: boolean;
  /**
   * The date tile. Its caption says what the section does not: the weekday
   * under a month, the short month under a year (and on the glance). Null
   * on a waitlist row, which leads with a glyph instead.
   */
  readonly tile: {
    readonly caption: string;
    readonly day: number;
    readonly tone: 'upcoming' | 'past' | 'hollow';
  } | null;
  /** The waitlist row's leading glyph (`calendar.watching`); null beside a tile. */
  readonly leadingIcon: UiIconName | null;
  /** The services, deduplicated — what the visit IS. */
  readonly title: string;
  /**
   * An hour that did not happen (cancelled, no-show): the title is struck
   * through. The ONE mark — the row never fades as well (struck AND greyed
   * says one fact twice, and the fade took the stamp's caption and the
   * struck amount under 4.5:1).
   */
  readonly struck: boolean;
  /**
   * The event head's fact lines — never the date, which the tile and the
   * section already own. A staff row's first line carries the row's fact
   * at its end; a cancelled one puts its status word there, whole, and
   * the barber on the line under it (review r5).
   */
  readonly lines: readonly StaffEventLine[];
  /**
   * The title as runs, the matched ones marked — a search row whose service
   * name was what the query found. Absent draws the plain `title`.
   */
  readonly titleParts?: readonly StaffEventRun[];
  /** Search matches are identifying details. Let them wrap when zoomed. */
  readonly wrapMatchDetails?: true;
  /**
   * The client's own words, already in the locale's quotation marks
   * (`visits.quote`) — only where this subject booked the visit.
   */
  readonly quote: string | null;
  readonly trailing: VisitTrailing;
  /** The staff's fact at the end of the second line; `null` on the client's row. */
  readonly trailingFact: VisitTrailingFact;
  readonly marks: readonly VisitRowMark[];
  /** Null on a waitlist row. */
  readonly outcome: VisitRowOutcome | null;
  /**
   * The appointment's STORED `bookingStatus` — `'CONFIRMED'`, `'CANCELLED'`
   * … (F1-9), the client row's `data-status`; null on a waitlist row.
   */
  readonly bookingStatus: BookingStatus | null;
  /**
   * The STATIC row as one sentence — every fact, the status word, the price
   * and the whole quote included, since no row carries a visible `›` or a
   * tooltip to say the rest. A row that is a button does not wear it: it is
   * named by the words it prints, then {@link drawnName} (WCAG 2.5.3).
   */
  readonly accessibleName: string;
  /**
   * What the row DRAWS but does not write, worded to follow its words in a
   * button's name, carrying its own leading «, »: the tile's day, and on
   * the client's row the state its struck title shows — «, 1 юни 2030 г.,
   * отменен от салона». `null` when the words say it all (a waiting
   * request: its glyph is decoration).
   */
  readonly drawnName: string | null;
  readonly testId: string;
}

/**
 * What a search found in a visit, to set on its row: the typed words to mark
 * in the title (a service name that matched) and the lines the search adds
 * (client, phone, e-mail, note), each with its own marked runs.
 */
export interface VisitRowMatch {
  readonly titleTerms: readonly string[];
  readonly matchLines: readonly StaffEventLine[];
}

/** An appointment's row: its id is the appointment's (`data-appointment-id`). */
export interface AppointmentRowVm extends VisitRowFields {
  readonly visitRowEntry: typeof VisitRowEntry.Visit;
  readonly id: AppointmentId;
}

/** A waiting request's row: its id is the request's. */
export interface WaitlistRowVm extends VisitRowFields {
  readonly visitRowEntry: typeof VisitRowEntry.Waitlist;
  readonly id: WaitlistRequestId;
}

/**
 * One row of the list: a visit, or a request waiting for a free slot — the
 * id branded by the entry (Law 7.4), told apart by `visitRowEntry`.
 */
export type VisitRowVm = AppointmentRowVm | WaitlistRowVm;

/** A run of rows under one heading. */
export interface VisitSectionVm {
  /** `upcoming` · `YYYY-MM` · `YYYY` — also the `data-section-key` the client's pills jump to. */
  readonly key: string;
  /** «Предстоящи» · «Септември 2026 г.» · «2026». */
  readonly label: string;
  /** Staff: the worked visits in the section, absent at zero; the client: null. */
  readonly detail: string | null;
  readonly rows: readonly VisitRowVm[];
  readonly testId: string;
}

/**
 * The slots of the row's one sentence (`visits.rowName`): «{{title}},
 * {{when}}, {{barber}}» and then each fact that applies, carrying its own
 * leading «, », or empty. A type alias, not an interface, so it goes
 * straight into Transloco's params.
 */
export type VisitRowNameParts = {
  readonly title: string;
  readonly when: string;
  /** Who, and where: the barber, then the shop and the party when the row shows them. */
  readonly barber: string;
  readonly outcome: string;
  readonly price: string;
  readonly marks: string;
  readonly quote: string;
};

/**
 * The translated words the row builders take — the host reads them from
 * the catalogue once, so a builder never injects and never holds copy.
 * The host picks the perspective's words (the staff sheet's «Не дойде», the
 * client's own status word).
 */
export interface VisitWords {
  /** «днес» — this appointment's day in the fact line (`visits.today`). */
  readonly today: string;
  /** «Този час» — the badge on the appointment the sheet is open on (`visits.thisVisit`). */
  readonly thisVisit: string;
  /**
   * «септ.» — the date tile's caption under a year, for the visit's month
   * (1 = January, `visits.tile.month.{1…12}`; LR4, DV9). A table, not
   * `Intl`: Bulgarian's short month is numeric («09»), and a tile's caption
   * is a label, not a fact line — R59 still holds for every sentence.
   */
  readonly tileMonth: (month: number) => string;
  /**
   * «Посещение» — the title of a visit whose services the catalogue no
   * longer lists (`appointments.visit.unknownService`).
   */
  readonly unknownService: string;
  /**
   * «Бръснар» — ONE barber the catalogue does not list (they left the shop,
   * or the catalogue has not answered yet): still one barber, never
   * «1 бръснари» (`appointments.visit.barberRole`).
   */
  readonly barberRole: string;
  /** «2 бръснари» — the client's row for a party cut by several (`appointments.visit.severalBarbers`). */
  readonly severalBarbers: (count: number) => string;
  /** «Снимка от 4 септември» — a card thumb's name (`staff.visit.photoOpen`, `{{when}}`). */
  readonly photoName: (when: string) => string;
  /** «с още 1» — the other people on the subject's party (`visits.withPeers.*`). */
  readonly withPeers: (count: number) => string;
  /** «3 снимки» — the photos mark's hidden word (`visits.marks.photos.*`). */
  readonly photos: (count: number) => string;
  /** «с отстъпка» — the discount mark's hidden word (`visits.marks.discount`). */
  readonly discount: string;
  /** «Заявен» (`appointments.status.pending`). */
  readonly statusPending: string;
  /**
   * «Потвърден» (`appointments.status.confirmed`) — the capsule of a next
   * visit on `lib-visit-card`, where a status is news. NEW in revision 3
   * (W0) and optional until `visitWordsOf` fills it; a card built from
   * words without it draws no capsule for a confirmed visit.
   */
  readonly statusConfirmed?: string;
  /** «Не дойде» (`staff.visit.resolution.noShow`). */
  readonly noShow: string;
  /**
   * «Отказан от клиента» · «Отказан от салона»
   * (`staff.visit.resolution.cancelledByClient` / `.cancelledByStaff`).
   */
  readonly cancelledBy: (side: CancelledSide) => string;
  /** «„…“» — the client's words under the facts (`visits.quote`). */
  readonly quote: (text: string) => string;
  /** «, от клиента: „…“» — the quote inside the row's sentence (`visits.quoteName`). */
  readonly quoteName: (text: string) => string;
  /** The row's one sentence (`visits.rowName`). */
  readonly rowName: (parts: VisitRowNameParts) => string;
}

/**
 * The words of the row a waiting request draws on the staff glance
 * (`clientCard.visits.waitlist*`, `.daypart.*`) — its own set, so the
 * client's list, which never shows one, is never asked for them. The one
 * word it shares with a visit's row is the fallback title.
 */
export interface VisitWaitlistWords extends Pick<VisitWords, 'unknownService'> {
  /**
   * «Чака свободен час» — the state, on a fact line of its own over the
   * days, so no ellipsis can take the one thing that says this row is a
   * request and not a booked visit (wave D r3).
   */
  readonly waiting: string;
  /** «{{services}}, чака свободен час: {{when}}» — the row's sentence, the days spelled out. */
  readonly name: (services: string, when: string) => string;
  /** «сутрин» · «следобед» · «вечер» — the domain's parts (`Daypart.touchedBy`). */
  readonly daypart: (part: Daypart) => string;
  /** «и още 2» — the watched days past the first three. */
  readonly moreDays: (count: number) => string;
  /** «· още 1» — the person's other watching requests, after the newest one's line. */
  readonly moreRequests: (count: number) => string;
}
