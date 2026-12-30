import type { UiSymbolVariant } from '../../environment/environment';
import {
  UI_ICON_MANIFEST_SCHEMA_VERSION,
  UiIconAsset,
  normalizeIconEntry,
  type UiIconManifest,
  type UiLogoEntry,
  type UiVectorAsset,
} from './icon-manifest';

/**
 * Semantic icon vocabulary — the BUNDLED manifest's icon table.
 *
 * Pure data, no Angular: `tools/icons/build-material-glyphs.mjs` imports
 * this module under Node's type stripping to know which glyphs to fetch, and
 * `icon-vocabulary.spec.ts` checks every value against the generated table.
 * Angular wiring (DI overrides, the registry service) lives in
 * `../registry`.
 *
 * Call sites name the INTENT (`'sheet.close'`, `'location.directions'`),
 * never the glyph (`'close'`, `'near_me'`). Two intents may share a glyph
 * today and diverge later by editing ONE line here — e.g. if
 * `'account.reservations'` should stop riding `event_available` and get
 * its own mark, no call site moves. This is the same indirection SF
 * Symbols' semantic names give SwiftUI (`systemName:` is already a
 * vocabulary, not a font codepoint).
 *
 * Naming: `domain.action` (dot-separated, intent-first). Add new keys for
 * new INTENTS even when the glyph already appears in the map — sharing a
 * key across unrelated intents is the exact coupling this registry exists
 * to prevent.
 *
 * `as const satisfies Record<string, string>` keeps every value a literal
 * (so `UiIconName` is the closed union of keys) while still type-checking
 * the shape. Every value is a Material Symbols Rounded glyph NAME; the
 * artwork itself is the generated `material-glyphs.generated.ts`, fetched
 * at a pinned revision by `pnpm icons:glyphs` — a name that revision does
 * not carry fails generation loudly instead of rendering its own name in
 * capitals the way the old ligature font did.
 */
export const UI_ICON_REGISTRY = {
  /* ── Appointments / booking ─────────────────────────────────────── */
  /** Booking identity glyph — leading icon on "book" CTAs. */
  'appointment.book': 'calendar_month',
  /** Trailing departure affordance on booking CTAs (the flow leaves the
   *  landing surface for the client app). */
  'appointment.launch': 'arrow_outward',
  /** Add someone to the booking party. Distinct from `account.profile`:
   *  this is a companion being brought along, not the signed-in person. */
  'party.addGuest': 'person_add',
  /** Take a guest back out of the party. Shares the `close` glyph with
   *  `sheet.close` today; the intents are unrelated and may diverge. */
  'party.removeGuest': 'close',
  /** Drop something already committed — a cart line, a saved choice. Distinct
   *  from `party.removeGuest`: that dismisses a row being assembled, this
   *  destroys a thing the user already has. */
  'booking.removeLine': 'delete',
  /** Rename a guest in place — the pencil, not `account.profile`'s dial. */
  'party.renameGuest': 'edit',
  /** The booking bag — the running selection across the whole party. */
  'booking.bag': 'shopping_bag',
  /** One bookable time. Distinct from `appointment.book` (the CTA mark). */
  'booking.slot': 'schedule',
  /** "Anyone available" — the barber preference that names no one. */
  'booking.anyBarber': 'groups',
  /** A service that cannot combine with what is already selected. */
  'booking.blocked': 'block',
  /**
   * Placed, but outside the hours it belongs in — a booking that runs past
   * closing or lands on a day off.
   *
   * NOT `booking.blocked`: that glyph means the thing cannot happen, and this
   * one has already happened. It is the shop's own book, so a barber working
   * late is recorded rather than argued with; the mark says so out loud so
   * nobody reads it as an ordinary hour.
   */
  'schedule.outsideShift': 'running_with_errors',
  /** Go back and change what was chosen — the summary's own pencil. Distinct
   *  from `party.renameGuest`: that edits a label in place, this rewinds the
   *  flow to the step that owns the answer. */
  'booking.edit': 'edit',

  /* ── Account ────────────────────────────────────────────────────── */
  'account.reservations': 'event_available',
  'account.rewards': 'redeem',
  /** A coupon or a promo code — the ticket on an offer's card. */
  'promo.coupon': 'confirmation_number',
  'promo.percent': 'percent',
  'promo.sum': 'sell',
  'promo.voucher': 'redeem',
  /** Read a QR code or a barcode with the camera. */
  'action.scan': 'qr_code_scanner',
  /** Personal-information surface — the menu's profile chip, the row that
   *  opens it. Distinct from `prefs.*` on purpose: this is WHO you are, not
   *  how the app behaves. */
  'account.profile': 'manage_accounts',
  /** Someone whose name we do not have yet — the avatar's own fallback. */
  'account.anonymous': 'person',
  /** Profile photo affordances — pick/replace, and drop back to the monogram. */
  'account.photo': 'photo_camera',
  'account.photoRemove': 'delete',
  /** The notification inbox — what has been delivered TO you, as opposed
   *  to `account.reservations` (what you booked) or `account.rewards`
   *  (what you earned). Its own key so an unread/read mark can diverge
   *  later without touching a call site. */
  'account.notifications': 'notifications',
  /** A check: an item done, a choice made. The completion checklist's
   *  done item is `checklist.complete`, the filled disc of its pending
   *  ring's diameter (UI_ICON_VECTORS below). */
  'checklist.done': 'check',
  /** The selection mark's «cannot be chosen now» (`ui-selection-mark`
   *  `uiUnavailable`): the ring that holds the check holds this instead
   *  (≙ SF Symbols' `nosign`). The mark's own key, so the design system
   *  never draws a feature's intent (`booking.blocked` shares the glyph). */
  'selection.unavailable': 'block',
  /** Guest-locked affordance — login pill, locked menu rows. */
  'auth.locked': 'lock',

  /* ── Auth flow (/auth + /onboarding) ────────────────────────────── */
  /** Email OTP channel identity glyph (identify screen, code lede). */
  'auth.email': 'mail',
  /** Phone OTP channel identity glyph (phone deployments, phone field). */
  'auth.phone': 'call',
  /** A CLIENT'S own address and number — the contact details on a booking.
   *  Distinct from `auth.*`, which identifies an OTP channel: the same two
   *  marks today, but they answer different questions and must be free to
   *  diverge. */
  'contact.email': 'mail',
  'contact.phone': 'call',
  /** Text this client — the client card's `sms:` tile. */
  'contact.sms': 'sms',
  /**
   * Message this client on Viber — the card's `viber://` tile.
   *
   * Two bubbles, not a brand mark: Material carries no Viber glyph, and a
   * hand-drawn logo would be a vector entry to keep in step with someone
   * else's brand book. `forum` is told apart from `contact.sms` by SHAPE (one
   * bubble against two), so the pair still reads without their captions.
   */
  'contact.viber': 'forum',
  /** The person themselves — the third part an omnibox can detect. */
  'contact.person': 'person',
  /** "Resend code" affordance on the OTP screen. */
  'auth.resend': 'refresh',
  /** "Edit" affordance next to the sent-to identifier on the OTP screen. */
  'auth.editIdentifier': 'edit',
  'auth.signOut': 'logout',

  /* ── Client tab bar (prototype) ─────────────────────────────────── */
  'tab.home': 'storefront',
  'tab.visits': 'event_available',
  'tab.profile': 'person',
  'tab.schedule': 'event_note',
  'tab.analytics': 'bar_chart',

  /* ── Site navigation (menu rows / anchors) ──────────────────────── */
  'nav.work': 'photo_library',
  'nav.team': 'group',
  'nav.services': 'layers',
  'nav.visit': 'location_on',
  'nav.careers': 'work',
  /** In-page "explore / open detail" affordance (team cards). */
  'nav.explore': 'arrow_forward',
  /** In-flow back affordance (auth code screen → identify). */
  'nav.back': 'chevron_left',
  /** Trailing disclosure on interactive list rows (iOS chevron). */
  'nav.disclosure': 'chevron_right',
  /** The menu's admin entry for the loyalty programme's rules («Ритъм»).
   *  Shares `loyalty` with `loyalty.program` (the programme as the client
   *  card shows it): this one is the place an admin MANAGES it from. */
  'admin.loyalty': 'loyalty',
  /** The menu's entry for the team page («Екип»: the people, their
   *  rights and schedules). Its own glyph, not `nav.team`'s: a manager's
   *  menu also lists the landing's «Екип» section, and two rows of one
   *  word and one glyph read as one place (2026-12-17). The staff badge is
   *  the crew as it is RUN, the pair of people the crew as it is met. */
  'admin.team': 'badge',
  /** The menu's entry for the client list («Клиенти»: everyone with a
   *  record in the shop). The address book: a list of people to look up,
   *  told apart from the pair of `nav.team` and the badge of `admin.team`,
   *  which one manager's menu lists beside it. */
  'staff.clients': 'contacts',
  /** The menu's entry for the programs page («Програми»: open positions,
   *  courses, events) — the list they are MANAGED from. Its own glyph, not
   *  `nav.careers`' briefcase: one menu lists both, and «Програми» and
   *  «Отворени позиции» drawn alike read as one place (2026-12-17). */
  'admin.programs': 'list_alt',
  /** The menu's entry for the service catalogue («Услуги»: categories,
   *  services, their prices and times) — where it is MANAGED from. The
   *  scissors the client's usual services and visits already wear; not
   *  `nav.services`' layers, which the landing's «Услуги» section keeps
   *  (one menu lists both, 2026-12-17). */
  'admin.services': 'content_cut',
  /** The menu's entry for support's read-as page («Поддръжка», OR-24): the
   *  account a session is opened for. Shares `manage_accounts` with the
   *  profile intents; this one is where support opens one. */
  'admin.support': 'manage_accounts',
  /** Marker on links that leave the site (≙ a SwiftUI `Link`'s
   *  `arrow.up.right`), wherever it stands: ↗, never `nav.explore`'s →,
   *  which goes on inside the app. */
  'link.external': 'arrow_outward',
  /** Apply-via-Instagram CTA on the hiring section. */
  'hiring.apply': 'arrow_right_alt',

  /* ── Rich text (the editor's toolbar) ───────────────────────────── */
  /** What a block of a description is: the two heading levels and plain text. */
  'richText.heading1': 'format_h1',
  'richText.heading2': 'format_h2',
  'richText.paragraph': 'format_paragraph',
  /** How a run is set. */
  'richText.bold': 'format_bold',
  'richText.italic': 'format_italic',
  /** The two lists and the quote. */
  'richText.bulletList': 'format_list_bulleted',
  'richText.orderedList': 'format_list_numbered',
  'richText.quote': 'format_quote',
  /** Turns the chosen words into a link, or edits the one under the caret. */
  'richText.link': 'link',
  /** Takes a link off the words it is on. */
  'richText.unlink': 'link_off',
  /** A picture put into the text, and one taken out of it. */
  'richText.image': 'image',
  'richText.imageRemove': 'delete',
  'richText.undo': 'undo',
  'richText.redo': 'redo',

  /* ── A button's role ──────────────────────────────────────────────── */
  /** The standard glyph of a `close` button (≙ SwiftUI's `ButtonRole.close`
   *  default label, the ✕): drawn by the button itself when its caller
   *  names no glyph. Shares `close` with `sheet.close` today. */
  'role.close': 'close',
  /** The standard glyph of a `confirm` button (≙ `ButtonRole.confirm`'s
   *  default label, the ✓ of a bar's Done). */
  'role.confirm': 'check',

  /* ── Sheets / overlays ──────────────────────────────────────────── */
  'sheet.close': 'close',
  /** Send a toast away before its clock runs out. Its own intent: a toast is
   *  not a sheet, and the two marks may diverge (a sheet's ✕ could become a
   *  circled one without the toast following). Shares `close` today. */
  'toast.dismiss': 'close',

  /* ── Composite fields ───────────────────────────────────────────── */
  /** Disclosure caret on a field-embedded picker trigger (the "▾" on
   *  ui-phone-field's country trigger). */
  /**
   * ONE chevron family, owner ruling 2026-08-26.
   *
   * This was `arrow_drop_down` — a FILLED TRIANGLE — while every other
   * direction glyph in the registry (`nav.back`, `nav.disclosure`,
   * `calendar.previous`, `calendar.next`) is a STROKE CHEVRON. Two shapes for
   * one idea read as two systems, which is exactly what the owner saw. The
   * meanings still differ and must: `field.expand` drops a menu where you
   * stand, `nav.disclosure` takes you somewhere and brings you back. Only the
   * drawing is now consistent.
   */
  /**
   * ⚠ `keyboard_arrow_down`, not `expand_more`. Both draw the same chevron,
   * and only one of them is in the PINNED font: `material-symbols@0.45.8`
   * ships no `expand_more`, and an unresolvable ligature does not tofu or
   * throw — it renders its own NAME in capitals. It happened to look right
   * in the browser because the CDN face is newer than the pinned package.
   * `icon.spec.ts` checks every value against the package's own `index.d.ts`
   * and is the only thing that catches this.
   *
   * It now shares a glyph with `frame.handleEnd`, which is fine and is the
   * reason the registry is keyed on INTENT: the chevron-rotation rule in
   * icon.css matches `data-name='field.expand'`, so the frame's drag handles
   * — which mean a direction, not a menu — are untouched by it.
   */
  'field.expand': 'keyboard_arrow_down',
  /**
   * THE POP-UP BUTTON'S MARK — HIG's `chevron.up.chevron.down`: a control
   * whose value is CHOSEN from a short list (a `ui-choice-menu` trigger, a
   * country picker, a booking select). Distinct from `field.expand`, which
   * discloses something in place and rotates when open, and from
   * `nav.disclosure`, which travels (owner, 2026-09-15: "the dropdown/choice
   * inputs should have the chevron up-and-down icon"). `unfold_more` is the
   * pinned font's stacked pair; it never rotates.
   */
  'field.popUp': 'unfold_more',
  /** The search field's own clear — the circled ✕ of the platform's field. */
  'field.clear': 'cancel',
  /**
   * WORDS WRITTEN IN EVERY LANGUAGE — the 文A of SF Symbols' `translate`,
   * leading a catalogue sheet's «Преводи» row and, in the sheet it opens,
   * each language's heading (owner, 2026-12-18). Not `prefs.language`'s
   * globe, which picks the language the app speaks.
   */
  'field.translation': 'translate',
  /**
   * SOMETHING IN IT IS STILL MISSING OR WRONG — the warning triangle at the
   * trailing edge of a row whose content asks for a hand («⚠ Липсва:
   * English» on «Преводи»), drawn by `ui-status-indicator` in the warning
   * ink (owner, 2026-12-18). A glyph a notice already wears
   * (`notice.warning`), named for this intent.
   */
  'field.incomplete': 'warning',

  /* ── Lists ──────────────────────────────────────────────────────── */
  /**
   * THE REORDER HANDLE — the platform's three bars at a row's trailing
   * edge while a list is being arranged (`List` in edit mode with
   * `.onMove`). It means "drag me, or tap for where to put me"; never a
   * menu on its own.
   */
  'list.reorder': 'drag_handle',
  /** Enter a list's arrange mode — HIG's `arrow.up.arrow.down`: the mark on
   *  the button that turns rows into movable ones, never on a row itself
   *  (a row's grip is `list.reorder`). */
  'list.arrange': 'swap_vert',
  /** A list row's selection checkmark at its trailing edge — the row that
   *  is chosen in a pick-one or pick-many list (≙ an inline Picker's
   *  checkmark, UITableViewCell's `.checkmark` accessory). A trailing
   *  accessory, so it ends where the disclosure chevron ends (icon.css
   *  trims its bearing). A check that is not a row's last, margin-ending
   *  item stays `checklist.done`: a stepper's, a gauge's or a badge's
   *  centred check, a menu's check (a menu row's trailing slot is a
   *  centred, held-open column), a check followed by more content (the
   *  phone field's country row, before its dial code). */
  'list.checkmark': 'check',
  /** Take a program off the public site / put it back — a closed role is
   *  not shown there. The eye, struck and open: the two halves of one
   *  quick action on a row. */
  'program.hide': 'visibility_off',
  'program.show': 'visibility',
  /** Start a new program from a copy of this one — an event that comes
   *  round again. */
  'program.duplicate': 'content_copy',

  /* ── The visit frame's resize handles ───────────────────────────── */
  /**
   * The two chevrons on the edges of a draggable time block.
   *
   * Their own keys rather than a reuse of `nav.back`/`field.expand`: these
   * are the ONLY glyphs in the vocabulary that name a DIRECTION A GESTURE
   * MOVES rather than a place navigation goes or a menu that drops. The
   * distinction is what lets the handle's arrow diverge from the disclosure
   * chevron later without moving a call site — and it keeps the same
   * stroke-chevron family the 2026-08-26 ruling above settled on.
   */
  'frame.handleStart': 'keyboard_arrow_up',
  'frame.handleEnd': 'keyboard_arrow_down',

  /* ── Views / additive actions ───────────────────────────────────── */
  /** The two ways to read one set of dated things — a segmented pair, so the
   *  glyphs have to be legible against EACH OTHER, not merely on their own. */
  'view.list': 'format_list_bulleted',
  'view.calendar': 'calendar_month',
  /** The same set as a map — the other half of a map | list pill. */
  'view.map': 'map',
  /** "One more of these" — the additive action at a bar's trailing edge. */
  'action.add': 'add',
  /** One fewer — the count stepper's minus. */
  'action.remove': 'remove',
  /** Narrow what a list shows. The funnel, not the sliders: sliders promise
   *  several dials, a funnel promises one choice. */
  'action.filter': 'filter_list',
  /** Find something in a list the eye cannot scan — the staff book's search.
   *  Distinct from `calendar.flexible`'s `manage_search`, which promises a
   *  search ACROSS DAYS rather than a plain lookup. */
  'action.search': 'search',
  /** Take what is typed as it stands — the search's ✓ beside its ✕, Return's twin. */
  'action.apply': 'check',
  /** A search run before, offered to run again — Mail's «Recent Searches» rows. */
  'search.recent': 'history',

  /* ── A chart's views ────────────────────────────────────────────────── */
  /** Show this figure as a LINE over time — the analytics detail's view
   *  switch. Its own glyph; no other key shares it. */
  'chart.line': 'show_chart',
  /** Show this figure as BARS, one per period — the same switch. Shares
   *  `bar_chart` with `analytics.chart` today: that one opens the whole
   *  analytics screen, this one picks a drawing on it, and they may diverge. */
  'chart.bars': 'bar_chart',
  /** Show this figure as a RING of shares — the same switch's radial view.
   *  Its own glyph; no other key shares it. */
  'chart.ring': 'donut_large',

  /* ── A booked visit's own verbs and facts ───────────────────────────── */
  /** Put this visit in the device's calendar (an `.ics` hand-off). */
  'visit.calendar': 'event_available',
  /**
   * The staff day sheet — the shop's own book. A calendar page WITH written
   * entries, which is what a day sheet is; `calendar_month` (a bare grid) is
   * already `view.calendar` and would say the wrong thing here anyway.
   *
   * NOT `contact_calendar`, however well it fits: that glyph does not exist
   * in the pinned `material-symbols` package, and a ligature the font cannot
   * resolve renders as its own NAME in 24px caps — the row read
   * "CONTACT_CALENDAR" in the live menu. Ligature fonts fail loudly but
   * silently at build time, so any new value here has to be checked against
   * the installed set. `icon.spec.ts` now does that for every entry.
   */
  /** The book's figures — «Анализи», a tap from the schedule's toolbar
   *  (staff-analytics-v2). Bars, not a line: the screen leads with a
   *  stacked bar of the day's time, and a line glyph reads as "trend". */
  'analytics.chart': 'bar_chart',
  'staff.day': 'event_note',
  /** A chair standing empty ALL DAY — the barber is off. Not `visit.noShow`
   *  (that is a client who did not come) and not `visit.cancelled` (that is
   *  one booking): this is the whole day, and it was never booked.
   *  A cup rather than the sofa this started as: at 16px a sofa is a broad
   *  blob, and `beach_access` — the other candidate — claims a HOLIDAY, which
   *  an ordinary Monday off is not. (`palm_tree` does not ship in the pinned
   *  font; `coffee`, `beach_access`, `sunny` and `deck` all do.) */
  'staff.off': 'coffee',
  /** A chair whose day the sheet could not read in full — its read failed,
   *  or it holds visits that cannot be shown (OR-2): the error mark in the
   *  all-day row's disc, where `staff.off` puts its cup. Not
   *  `schedule.outsideShift`, which shares the glyph today: that marks a
   *  booking placed out of hours, this a day the sheet cannot vouch for. */
  'staff.dayHealth': 'running_with_errors',
  /** What the client asked the shop to know before the chair. */
  'visit.note': 'sticky_note_2',
  /** The chair was held and nobody came. Distinct from a cancellation, which
   *  freed the time — this one consumed it. */
  'visit.noShow': 'person_off',
  /**
   * The rest of a row's verbs, behind an overflow trigger.
   *
   * Its own intent rather than a reuse of `service.details`: this opens a
   * MENU of actions, not a description, and the two would diverge the first
   * time either wanted its own mark.
   */
  'action.more': 'more_horiz',
  /** What it comes to — money, stated not charged. */
  'visit.price': 'payments',
  /** "The same again" — book a past visit's services with the same barber. */
  'visit.repeat': 'replay',
  /** Move THIS booking to another time — the same visit, not a new one. */
  'visit.reschedule': 'edit_calendar',
  /**
   * The agenda's row VERBS, as marks rather than words.
   *
   * A schedule card is read at arm's length between cuts, and a run of
   * "Готово"/"Дойде" pills spends the card's width restating a small set of
   * acts the reader learns once. These are the same three acts as glyphs —
   * distinct silhouettes, not three variations on a tick, so they separate
   * without being read.
   */
  /** The person is HERE — check-in, not completion. */
  'visit.arrived': 'how_to_reg',
  /** A visit happening now, by the book — inside its window, no stamp yet. */
  'visit.now': 'timelapse',
  /** When a person was last here — the add-client page's «посл. 22.09» line. */
  'visit.last': 'history',
  /** The work is done. A filled mark, so it reads as an end rather than a tick. */
  'visit.completed': 'task_alt',
  /** The shop accepts a booking it had been vetting. */
  'visit.confirmed': 'check',
  /** A booking that was withdrawn — a calendar with the day struck out,
   *  distinct from `visit.noShow`, where the chair was held and nobody came. */
  'visit.cancelled': 'event_busy',
  /** Requested, not yet accepted — the state that is waiting on someone. */
  'visit.pending': 'hourglass_top',
  /** Take a no-show back — the lifecycle's one correction edge. */
  'visit.reopen': 'undo',
  /** A visit that left this barber's chair for another's — the inbox's
   *  «час мина при друг бръснар» row. Shares `person_remove` with
   *  `client.remove` today; the intents differ. */
  'visit.released': 'person_remove',

  /* ── A client, as the staff sees them (the client card) ─────────── */
  /** Take this person off THIS visit — the card's destructive row. Not
   *  `party.removeGuest` (a ✕ on a row still being assembled): this undoes a
   *  seat that is already booked, so it names the person it removes. */
  'client.remove': 'person_remove',
  /** A client's past cuts — the card's photo rail heading AND the history
   *  row's photo mark. One concept, one key: the two must never disagree.
   *  Shares `photo_library` with `media.library` (the phone's own photos)
   *  and `nav.work` (the shop's portfolio) today; the intents differ. */
  'client.photos': 'photo_library',
  /** A client's birthday, as the staff meets it: the disc on the occasion
   *  band («Рожден ден днес») and the notice of one coming up. Shares
   *  `cake` with `loyalty.badge.birthday`, the birthday MEDAL's face: that
   *  one is an achievement, this one is a day. */
  'client.birthday': 'cake',
  /** An admin's download of everything the shop holds about the person
   *  (GDPR Art. 15 / 20, the card's «Лични данни» group). Shares
   *  `receipt_long` with `loyalty.ledger` (the points activity): both are a
   *  record read out line by line; the intents differ. */
  'client.export': 'receipt_long',
  /** An admin's erasure of the person's personal data (GDPR Art. 17, the
   *  card's «Лични данни» group) — and the same act on a record sharing the
   *  person's phone or e-mail. Shares `delete` with `booking.removeLine` and
   *  `account.photoRemove`: each removes something; the intents differ. */
  'client.erase': 'delete',
  /* `client.visits` is an ALIAS of `account.reservations` — see
     UI_ICON_ALIASES. */

  /* ── Calendars / paging ─────────────────────────────────────────── */
  'calendar.previous': 'chevron_left',
  'calendar.next': 'chevron_right',
  /* Full screen and the way back — Apple's diagonal arrows, in Material. */
  'frame.expand': 'open_in_full',
  'frame.collapse': 'close_fullscreen',
  /** Jump the scrolling calendar back to the current month. */
  'calendar.today': 'today',
  /** "Search several days for me" — the booking flow's multi-day declaration.
   *  A search-flavoured glyph rather than a calendar one (owner ruling
   *  2026-08-01): the mode's promise is the SEARCH across days, and next to a
   *  month grid a calendar icon disappears into its surroundings. */
  'calendar.flexible': 'manage_search',
  /** A standing waitlist request: we are watching these days for you. */
  'calendar.watching': 'notifications_active',
  /* The staff schedule's four renderings. Separate intents rather than one
     `calendar.view` key, because the switcher shows the CURRENT one and the
     four must be distinguishable at a glance in a 44pt target. */
  /** The complete run as a list — visits and sellable gaps in clock order.
   *  A bulleted list (≙ `list.bullet`), open line art like the toolbar's
   *  search and filter beside it: FILL 1's `view_agenda` is two solid
   *  slabs, the heaviest thing in the bar, as if it were selected (the
   *  `stairs` → `signpost` precedent below). */
  'calendar.viewAgenda': 'format_list_bulleted',
  /* One day (`calendar.viewDay`), three days side by side
     (`calendar.viewThreeDay`) and a Monday-first week (`calendar.viewWeek`)
     are drawn by hand, open line art for the same reason (UI_ICON_VECTORS
     below). */
  /** Which facts each agenda card carries — several dials, the sliders
   *  (distinct from `action.filter`'s funnel, which narrows WHAT is drawn). */
  'calendar.cardFields': 'tune',

  /* ── Locations ──────────────────────────────────────────────────── */
  /** Place/address identity glyph on location cards and sheet rows. */
  'location.place': 'location_on',
  'location.call': 'call',
  'location.directions': 'near_me',
  /** Map marker head (imperative MapLibre DOM). */
  'location.pin': 'storefront',
  /** Offscreen-location edge indicator arrow (imperative MapLibre DOM;
   *  rotated in code to point at the location, clicking recenters). */
  'location.recenter': 'arrow_upward',
  /** "Any location" — the booking flow's first-class "wherever is soonest". */
  'location.any': 'travel_explore',
  /** The whole shop as an ANSWER — the analytics scope «Салон» / «Всички
   *  салони», drawn in an avatar disc beside the barbers' faces. */
  'location.shop': 'storefront',

  /* ── Galleries & layout toggles ─────────────────────────────────── */
  /* `gallery.grid` is an ALIAS of `layout.grid` — see UI_ICON_ALIASES. */
  /** Showcase gallery: switch back to the film-strip carousel. */
  'gallery.strip': 'view_carousel',
  /** Generic list/grid layout toggle (service performers roster). */
  'layout.grid': 'grid_view',
  'layout.list': 'view_agenda',

  /* ── Services ───────────────────────────────────────────────────── */
  /** Bundle badge — a service composed of several services. */
  'service.bundle': 'layers',
  /** Fallback mark for a service tile without imagery (scissors — the
   *  craft itself). */
  'service.placeholder': 'content_cut',
  /** Duration meta rows (sheet summary, per-performer terms). */
  'service.duration': 'schedule',
  /** Variant-count meta on service tiles. */
  'service.variants': 'tune',
  /**
   * A SERVICE VARIANT'S OWN ICON, chosen in the catalogue editor or none at
   * all, the way Microsoft Calendar lets an event wear an icon (owner,
   * 2026-12-18): one intent per `VariantIcon` tag, mapped in
   * `VARIANT_ICON_GLYPHS` (`features/catalog-browser`). Drawn where a variant
   * is listed or chosen — the editor's variant rows and picker, the booking
   * page's variant menu, the service's option capsules. The length is a
   * ruler, one for short and long alike (owner, 2026-12-18: «a ruler for the
   * size, not a face»). Material carries no beard, razor or clipper: curly
   * hair is told by the face's own hair (`face_2`), the clipper by the
   * buzz cut's (`face_5`), the rest by the tool or the care.
   */
  'service.variant.length': 'straighten',
  'service.variant.curlyHair': 'face_2',
  'service.variant.clipper': 'face_5',
  /** Scissors — `service.placeholder`'s glyph, a variant's own intent. */
  'service.variant.scissors': 'content_cut',
  'service.variant.colour': 'palette',
  'service.variant.wash': 'water_drop',
  'service.variant.blowDry': 'air',
  /** Care — the spa medal's leaves, a variant's own intent. */
  'service.variant.care': 'spa',
  /** Quiet details affordance on selectable service cards (onboarding). */
  'service.details': 'info',

  /* ── Preferences ────────────────────────────────────────────────── */
  'prefs.language': 'language',
  'prefs.theme.light': 'light_mode',
  'prefs.theme.dark': 'dark_mode',

  /* ── Stats / media (reserved for known upcoming intents) ────────── */
  /** UiRating's star (today a raw ligature in rating.ts — migrate here). */
  'rating.star': 'star',
  /** Ambient-video / media play affordance. */
  'media.play': 'play_arrow',
  /** Two doors to a picture: the camera, and what the phone already holds. */
  'media.camera': 'photo_camera',
  'media.library': 'photo_library',
  /** The shop's own pictures — the catalogue's covers and work. An album,
   *  not `collections`: that name exists in the legacy Material Icons set only,
   *  and the ligature font rendered it as the WORD in capitals on the visit
   *  editor's photo door. The glyph generator now refuses such a name. */
  'media.gallery': 'photo_album',

  /* ── Connection ─────────────────────────────────────────────────── */
  /** What the reader sees is the last copy this device saved, not a live
   *  read — the offline notice on a page that could not reach the server. */
  'connection.offline': 'cloud_off',

  /* ── Notices: what a toned notice wears by default ──────────────── */
  /** A restriction in force, or a consequence to weigh before saving —
   *  the warning notice's own mark, so a warning reads as one on every
   *  screen (`ui-notice`, `uiTone="warning"`). */
  'notice.warning': 'warning',
  /** A refusal: the thing asked for did not happen — the destructive
   *  notice's own mark (`ui-notice`, `uiTone="destructive"`). */
  'notice.refusal': 'error',
  /** A fact worth a panel of its own — what a choice will do, said beside
   *  the warning it may also raise. Never a default: a neutral notice names
   *  it only when it stands next to a toned one and has to match its shape. */
  'notice.info': 'info',
  /** A date coming up that someone has to decide about — a reminder's
   *  mark (the Team page's last days within a week, «Удължи»): the
   *  calendar with a pen, the glyph a visit's move already wears, so no
   *  new glyph rides in the table every route loads. */
  'notice.reminder': 'edit_calendar',

  /* ── Loyalty: the programme, its currency, its rhythm ───────────── */
  /**
   * The loyalty module as a whole — its row and its page.
   *
   * Keep the razor specific to a client's current run. The crown ranks
   * people, and auto_awesome uses an unsupported viewBox at this pin.
   */
  'loyalty.program': 'loyalty',
  /** The points balance — the figure beside the gauge. */
  'loyalty.points': 'stars',
  /** A period the streak is protected over, or frozen through. */
  'loyalty.freeze': 'ac_unit',
  /** The tier capsule on the balance. */
  'loyalty.tier': 'workspace_premium',
  /** Something the points buy. Shares `redeem` with `account.rewards` (the
   *  client's own menu row) and `promo.voucher`; the staff card's catalogue
   *  row is its own intent. */
  'loyalty.reward': 'redeem',
  /**
   * A reward the balance cannot buy yet — ONLY on an unaffordable catalogue
   * row.
   *
   * Never on a medal: one not started yet is its own emblem, greyed inside a
   * dashed ring — nothing is locked, it is simply not done. Shares `lock`
   * with `auth.locked`, which gates a guest out of a feature — a different
   * question.
   */
  'loyalty.locked': 'lock',
  /** The stamp cards — «every tenth visit», counted by stamps. */
  'loyalty.stampCard': 'approval',
  /** The points activity — what was earned and spent, line by line. */
  'loyalty.ledger': 'receipt_long',
  /** The wallet's «Код»: type or scan a code, which opens the discount
   *  page. Shares `qr_code_scanner` with `action.scan`, the scan button
   *  there; this one is a verb on the wallet, not the scanner's own mark. */
  'loyalty.enterCode': 'qr_code_scanner',

  /* ── Loyalty: records ───────────────────────────────────────────── */
  /**
   * «Рекорди» — a client's own bests and habits. The first four are the
   * record CARDS' emblems (one per `PersonalRecord` kind), the rest the
   * rows of the records page.
   *
   * A record is not a medal: none of these keys sits under
   * `loyalty.badge.`, so a record may share a glyph with a medal's face
   * (`event_repeat`, `waving_hand`, `content_cut`) without cloning it on a
   * shelf — the two are never drawn in one row.
   */
  'loyalty.record.longestRhythm': 'event_repeat',
  'loyalty.record.mostVisitsInYear': 'calendar_month',
  /** Drawn only when the favourite service has no cover of its own. */
  'loyalty.record.favouriteService': 'favorite',
  'loyalty.record.firstVisit': 'waving_hand',
  'loyalty.record.currentRhythm': 'event_repeat',
  'loyalty.record.totalVisits': 'event_available',
  'loyalty.record.last12Months': 'history',
  /** The row's disc when the barber has no picture. */
  'loyalty.record.preferredBarber': 'person',
  /** The row's disc when the service has no cover. */
  'loyalty.record.usualServices': 'content_cut',

  /* ── Loyalty: the activity feed («Движение») ────────────────────── */
  /**
   * One key per `ActivityKind`: the glyph on a row of the wallet's
   * activity and of the ledger page. They replace the first cut's
   * borrowed marks (`visit.completed`, `loyalty.badge`, `visit.reopen`),
   * so a row's glyph names what HAPPENED to the balance and can change
   * without touching a visit's own states.
   */
  'loyalty.activity.visit': 'content_cut',
  'loyalty.activity.level': 'military_tech',
  'loyalty.activity.redeemed': 'redeem',
  'loyalty.activity.granted': 'confirmation_number',
  'loyalty.activity.tier': 'workspace_premium',
  'loyalty.activity.adjusted': 'tune',
  /** Points or a grant that ran out: the sand is at the bottom. Not
   *  `hourglass_top` (`visit.pending`, `loyalty.soon`), which is waiting. */
  'loyalty.activity.expired': 'hourglass_bottom',
  'loyalty.activity.reversed': 'undo',

  /* ── Loyalty: achievements, seasons and events ──────────────────── */
  /** Achievements as a whole — the medal strip and its page. */
  'loyalty.badge': 'military_tech',
  /** The «Скоро» heading: the levels closest to being earned. Shares
   *  `hourglass_top` with `visit.pending`; a heading, not a state. */
  'loyalty.soon': 'hourglass_top',
  /** The «Последни» heading: the levels earned most recently. Shares
   *  `history` with `visit.last`. */
  'loyalty.latest': 'history',
  /**
   * The current season — the «Есен 2026» heading, «Още от …» on a season
   * family's detail. A time-boxed stretch of the calendar, never the
   * season track medal's face right under it (a heading that wore the face
   * of the medal it heads cloned it, wave D r4).
   */
  'loyalty.season': 'calendar_clock',
  /** A limited-time event — the «Събития» heading. Not `celebration`, the event medals' own face. */
  'loyalty.event': 'festival',
  /** Past seasons — the archive row at the foot of the achievements page. */
  'loyalty.archive': 'inventory_2',

  /**
   * The achievement shelves — one heading per `BadgeCategoryKind`.
   *
   * Their own keys AND their own glyphs, never an emblem below: a shelf
   * names a KIND of achievement and a medal names one family, so a heading
   * that wore its leading family's face (the first cut's `flag`,
   * `event_repeat`, `content_cut`, `person_heart`) cloned the first medal
   * under it — and the art-less medals of other shelves too. The spec pins
   * the two glyph sets disjoint, and every other heading of the pages
   * (`loyalty.soon` · `.latest` · `.season` · `.event` · `.archive`) off
   * the emblems too.
   *
   * `barbers` is `groups` because that glyph already means «the barbers»
   * here (`booking.anyBarber`). `milestones` is `signpost`, an open mark
   * like its neighbours: FILL 1's `stairs` is a solid rounded tile with
   * the steps knocked out, an app badge among open glyphs (wave D r4);
   * never a flag, the visits family's face.
   */
  'loyalty.category.milestones': 'signpost',
  'loyalty.category.mastery': 'design_services',
  'loyalty.category.barbers': 'groups',
  'loyalty.category.rhythm': 'timeline',
  'loyalty.category.special': 'star_shine',
  'loyalty.category.records': 'trophy',

  /**
   * The medal emblems — one key per `BadgeEmblem` in the engagement domain.
   *
   * A closed map in the client-card lib (`BADGE_EMBLEM_ICONS:
   * Record<BadgeEmblem, UiIconName>`) turns each emblem into one of these,
   * with no fallback, so a new emblem is a compile error until it has a key
   * here. The service, barber and shop families usually draw ART instead;
   * their keys are the fallback when no art was supplied.
   *
   * `visits` is `flag`, not the scissors the first draft gave it: the
   * scissors now mean a SERVICE (`service`), and a count of visits is a
   * milestone.
   */
  'loyalty.badge.visits': 'flag',
  'loyalty.badge.streak': 'event_repeat',
  'loyalty.badge.referral': 'group_add',
  'loyalty.badge.selfService': 'touch_app',
  'loyalty.badge.birthday': 'cake',
  'loyalty.badge.welcome': 'waving_hand',
  'loyalty.badge.service': 'content_cut',
  'loyalty.badge.barber': 'person_heart',
  'loyalty.badge.shop': 'storefront',
  'loyalty.badge.anniversary': 'hotel_class',
  'loyalty.badge.earlyBird': 'wb_twilight',
  'loyalty.badge.weekend': 'weekend',
  'loyalty.badge.onTime': 'alarm_on',
  'loyalty.badge.waitlist': 'notifications_active',
  'loyalty.badge.profile': 'person_check',
  'loyalty.badge.party': 'group',
  'loyalty.badge.explorer': 'explore',
  /*
   * A shelf's or a season's families each wear their own glyph: the
   * rhythm shelf is `event_repeat` · `cycle` · `u_turn_left`, never three
   * calendars, and a season's families never repeat its track's face.
   */
  /** «Цяла година» — a visit in each month of a year: the year's cycle. */
  'loyalty.badge.yearRound': 'cycle',
  /** «Завръщане» — back in rhythm after a break: the turn back. */
  'loyalty.badge.comeback': 'u_turn_left',
  /** An event — its row in the archive. */
  'loyalty.badge.event': 'celebration',
  /*
   * Seasons and events wear faces of their own (wave D r6): a season its
   * season of the year — so «Лято 2026» III in the archive is never the
   * running «Есен 2026», where both wore one rosette (`award_star`,
   * retired with `season`) — and a season's or an event's family a glyph
   * no perennial family wears, never the sunrise, the sofa or the
   * service's cover it counts like (`date_range`, «every month» of every
   * season, retired with `seasonMonthly`).
   */
  'loyalty.badge.summer': 'sunny',
  'loyalty.badge.autumn': 'eco',
  /** «Преди отпуска» — visits before the holidays. */
  'loyalty.badge.vacation': 'luggage',
  /** «Всеки летен месец». */
  'loyalty.badge.sailing': 'sailing',
  /** «Лятна събота». */
  'loyalty.badge.icecream': 'icecream',
  /** «Всеки есенен месец» — rain or shine. */
  'loyalty.badge.umbrella': 'umbrella',
  /** «Есенно утро» — the morning mist. */
  'loyalty.badge.fog': 'foggy',
  /** «Приятел наесен». */
  'loyalty.badge.handshake': 'handshake',
  /** «Есенна брада» — the mirror and the comb. */
  'loyalty.badge.grooming': 'self_care',
  /** «Брада на седмицата» — the oil and the comb. */
  'loyalty.badge.beardOil': 'health_and_beauty',
  /** «Пълна грижа на седмицата». */
  'loyalty.badge.spa': 'spa',

  /* ── Documentation (the showcase's navigation) ──────────────────── */
  /* The chapters follow the grouping of Apple's Human Interface Guidelines,
     so a developer finds a toggle under «Selection and input» as they would
     there. Each mark is a glyph the product already carries. */
  /** Content: what a screen shows — images, text and charts. */
  'docs.content': 'photo_library',
  /** Layout and organization: stacks, grids, rows and cards. Shares the grid
   *  glyph with `layout.grid`; that is a view toggle, this a chapter mark. */
  'docs.layout': 'grid_view',
  /** Menus and actions: everything that is pressed to do something. */
  'docs.menus': 'touch_app',
  /** Navigation and search: finding a place and knowing where one is. */
  'docs.navigation': 'manage_search',
  /** Presentation: sheets, alerts and the notices that come to the reader. */
  'docs.presentation': 'view_agenda',
  /** Selection and input: fields, pickers and switches. */
  'docs.selection': 'tune',
  /** Status: progress, gauges and the marks of how something stands. */
  'docs.status': 'donut_large',
  /** Loyalty: the passes, coupons and medals of this product. */
  'docs.loyalty': 'loyalty',
  /** The Compositions chapter: the elements stacked into whole pages. */
  'docs.compositions': 'layers',
  /* Each documented page's own mark, beside its name in the navigation.
     The product never draws these, so it must not carry their artwork: here
     every one is the same neutral ring, and the documentation site supplies
     each page's real glyph through `provideUiIcons` (its
     `catalog/page-glyphs.ts`). The keys live here only so they are icon
     names the compiler knows. */
  'docs.page.color': 'radio_button_unchecked',
  'docs.page.typography': 'radio_button_unchecked',
  'docs.page.layoutAndSpacing': 'radio_button_unchecked',
  'docs.page.shape': 'radio_button_unchecked',
  'docs.page.materials': 'radio_button_unchecked',
  'docs.page.motion': 'radio_button_unchecked',
  'docs.page.icons': 'radio_button_unchecked',
  'docs.page.accessibility': 'radio_button_unchecked',
  'docs.page.stack': 'radio_button_unchecked',
  'docs.page.grid': 'radio_button_unchecked',
  'docs.page.flow': 'radio_button_unchecked',
  'docs.page.scrollRow': 'radio_button_unchecked',
  'docs.page.scrollColumn': 'radio_button_unchecked',
  'docs.page.toolbar': 'radio_button_unchecked',
  'docs.page.sheet': 'radio_button_unchecked',
  'docs.page.dividerAndSpacer': 'radio_button_unchecked',
  'docs.page.button': 'radio_button_unchecked',
  'docs.page.textField': 'radio_button_unchecked',
  'docs.page.textEditor': 'radio_button_unchecked',
  'docs.page.slider': 'radio_button_unchecked',
  'docs.page.segmentedControl': 'radio_button_unchecked',
  'docs.page.chip': 'radio_button_unchecked',
  'docs.page.badge': 'radio_button_unchecked',
  'docs.page.avatar': 'radio_button_unchecked',
  'docs.page.progressView': 'radio_button_unchecked',
  'docs.page.skeleton': 'radio_button_unchecked',
  'docs.page.otpField': 'radio_button_unchecked',
  'docs.page.phoneField': 'radio_button_unchecked',
  'docs.page.searchField': 'radio_button_unchecked',
  'docs.page.dateField': 'radio_button_unchecked',
  'docs.page.monthPicker': 'radio_button_unchecked',
  'docs.page.icon': 'radio_button_unchecked',
  'docs.page.asyncImage': 'radio_button_unchecked',
  'docs.page.card': 'radio_button_unchecked',
  'docs.page.listRow': 'radio_button_unchecked',
  'docs.page.menu': 'radio_button_unchecked',
  'docs.page.tabBar': 'radio_button_unchecked',
  'docs.page.sectionHeader': 'radio_button_unchecked',
  'docs.page.sheetHeadline': 'radio_button_unchecked',
  'docs.page.stepper': 'radio_button_unchecked',
  'docs.page.quickActions': 'radio_button_unchecked',
  'docs.page.notice': 'radio_button_unchecked',
  'docs.page.progressDisc': 'radio_button_unchecked',
  'docs.page.dateTile': 'radio_button_unchecked',
  'docs.page.couponCard': 'radio_button_unchecked',
  'docs.page.passCard': 'radio_button_unchecked',
  'docs.page.alert': 'radio_button_unchecked',
  'docs.page.toast': 'radio_button_unchecked',
  'docs.page.modalSheet': 'radio_button_unchecked',
  'docs.page.emptyState': 'radio_button_unchecked',
  'docs.page.statusIndicator': 'radio_button_unchecked',
  'docs.page.rating': 'radio_button_unchecked',
  'docs.page.swipeActions': 'radio_button_unchecked',
  'docs.page.switch': 'radio_button_unchecked',
  'docs.page.choiceMenu': 'radio_button_unchecked',
  'docs.page.choiceTiles': 'radio_button_unchecked',
  'docs.page.checkList': 'radio_button_unchecked',
  'docs.page.countStepper': 'radio_button_unchecked',
  'docs.page.metric': 'radio_button_unchecked',
  'docs.page.gauge': 'radio_button_unchecked',
  'docs.page.charts': 'radio_button_unchecked',
  'docs.page.markScale': 'radio_button_unchecked',
  'docs.page.markedText': 'radio_button_unchecked',
  'docs.page.richText': 'radio_button_unchecked',
  'docs.page.streakTrack': 'radio_button_unchecked',
  'docs.page.medal': 'radio_button_unchecked',
  'docs.page.clientCard': 'radio_button_unchecked',
  'docs.page.team': 'radio_button_unchecked',
  'docs.page.referral': 'radio_button_unchecked',
  /* The pages of 2026-12-01 that no earlier mark fits. Every key here is
     bytes in the product, so a page whose sibling already has a mark draws
     that one (the documentation site's `PAGE_ICONS`), and only these five
     are new. */
  'docs.page.map': 'radio_button_unchecked',
  'docs.page.camera': 'radio_button_unchecked',
  'docs.page.ambientVideo': 'radio_button_unchecked',
  'docs.page.rewardMoment': 'radio_button_unchecked',
  'docs.page.modifiers': 'radio_button_unchecked',
  /** Copy a block of code to the clipboard. Shares the glyph with
   *  `program.duplicate`; that makes a second programme, this fills the
   *  clipboard. */
  'docs.copy': 'content_copy',
  /** The copy landed: shown in the copy button's place for a moment. */
  'docs.copied': 'check',
  /** A demo as it renders, in the documentation's «preview or code» pill. */
  'docs.preview': 'visibility',
  /** A demo as markup, in the same pill. The product has no such glyph and
   *  never draws one, so here it is the neutral ring like a page's mark;
   *  the documentation site supplies the artwork. */
  'docs.code': 'radio_button_unchecked',
  /** Play one motion token on the Motion page. Shares the glyph with
   *  `media.play`; that plays a clip. */
  'docs.play': 'play_arrow',
  /** The mark on a figure that shows the right way to use an element. */
  'docs.do': 'task_alt',
  /** The mark on a figure that shows a way not to use it. Not a refusal
   *  (`notice.refusal`): nothing failed, the example is simply the wrong one. */
  'docs.dont': 'cancel',
} as const satisfies Record<string, string>;

/* ── Vector icons — marks Material Symbols does not carry ────────────── */

/**
 * Brand and signature marks, and the marks the house cut (FILL 1) cannot
 * draw hollow, as inert path data. Same rendering path as a remote
 * override, so this table is also the worked example of what a backend
 * may send for a key (see `icon-manifest.ts`).
 */
export const UI_ICON_VECTORS = {
  /** The live streak, on Home's bar and on Loyalty: an open barber's razor,
   *  which Material does not have. Drawn to the house cut so it stands
   *  beside the bell: solid, round corners, 19 by 20 units of ink centred on
   *  the 24-unit box. The pin's hole is wound twice against the blade and
   *  the handle, which overlap there, so the non-zero rule leaves it open. */
  'loyalty.rhythm.active': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M5.91 13.52A19.8 19.8 0 0 0 19.23 17.34A2.2 2.2 0 0 1 19.57 21.73A24.2 24.2 0 0 1 3.29 17.06A2.2 2.2 0 0 1 5.91 13.52ZM3.18 13.6L16.36 2.55Q17.28 1.78 18.05 2.69L20.88 6.07Q21.65 6.98 20.73 7.76L13.96 13.44Q13.22 14.06 12.34 13.67L10.97 13.08Q10.15 12.72 9.52 13.37L6.01 16.97A2.2 2.2 0 0 1 3.18 13.6ZM3.6 15.29A1 1 0 0 0 5.6 15.29A1 1 0 0 0 3.6 15.29ZM3.6 15.29A1 1 0 0 0 5.6 15.29A1 1 0 0 0 3.6 15.29Z',
      },
    ],
  },
  /** Profile-completion checklist: item still pending (≙ SF Symbols'
   *  `circle` beside a done item): an empty ring, never a filled mark,
   *  which reads as done or selected in every checklist. Material's own
   *  ring geometry, 20 units across on a 24-unit box, stroked here because
   *  the house cut is FILL 1 and FILL 1 draws `radio_button_unchecked` as a
   *  solid disc. Its done twin is `checklist.complete`. */
  'checklist.pending': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
      },
    ],
  },
  /** Profile-completion checklist: item done (≙ SF Symbols'
   *  `checkmark.circle.fill` beside `circle`): a filled disc of the pending
   *  ring's own 20-unit diameter, so one column holds one size, with the
   *  check knocked out of it — Material's `check_circle` geometry, a
   *  2-unit stroke with round ends, wound against the disc so the
   *  non-zero rule leaves it open. Not `checklist.done`'s bare check,
   *  which a menu, a stepper and a badge draw as a mark of its own. */
  'checklist.complete': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0zM8.457 11.643a1 1 0 0 0-1.414 1.414l2.85 2.85a1 1 0 0 0 1.414 0l5.65-5.65a1 1 0 0 0-1.414-1.414L10.6 13.786z',
      },
    ],
  },
  /** The staff schedule's one day, one column per barber: the day's slab
   *  between its two rules, as open line art at the house stroke (2 units
   *  on 24, round ends) beside the toolbar's search and filter. FILL 1's
   *  `calendar_view_day` is a solid slab, the heaviest thing in the bar,
   *  as if it were selected (`calendar.viewAgenda`'s precedent). */
  'calendar.viewDay': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M4 4h16M4 20h16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
      },
      {
        d: 'M5 8h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
      },
    ],
  },
  /** The staff schedule's Monday-first week: a frame cut in four columns,
   *  open line art at the house stroke, where FILL 1's
   *  `calendar_view_week` is four solid bars (as `calendar.viewDay`). */
  'calendar.viewWeek': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M5 6h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 7v10M12 7v10M16 7v10',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
      },
    ],
  },
  /** The staff schedule's three days side by side: the week's frame cut
   *  in three columns, open line art at the house stroke, where FILL 1's
   *  `view_column` is three solid bars (as `calendar.viewDay`). */
  'calendar.viewThreeDay': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M5 6h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM9.333 7v10M14.667 7v10',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
      },
    ],
  },
  /** A figure that rose since the period before (≙ SF Symbols'
   *  `arrowtriangle.up.fill` beside a delta in Stocks and Health): a small
   *  solid triangle, apex up, drawn by hand (owner ruling R19, 2026-12-16)
   *  where the house cut has `arrow_drop_up`, a sliver at text size. The
   *  outline is stroked in the ink at the house stroke (2 units on 24,
   *  round joins) over its own fill, so its corners round as the Rounded
   *  cut's do: 17 units across and 10.5 tall with the stroke, so at a
   *  callout's em (14px) it paints the 10 by 6 triangle the analytics
   *  deltas drew by hand, and at a smaller role it shrinks with the words
   *  as a symbol does (8.5 by 5.25 at a footnote's 12px). Its ink is the
   *  caller's (`uiForegroundStyle="success"` on the glyph, the figure
   *  beside it staying in ink); its twin is `trend.down`. */
  'trend.up': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M4.5 15.75L12 7.25l7.5 8.5z',
        fill: 'currentColor',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinejoin: 'round',
      },
    ],
  },
  /** A figure that fell since the period before (≙ SF Symbols'
   *  `arrowtriangle.down.fill`): `trend.up` turned over its middle, so the
   *  pair stands on one line at one size. */
  'trend.down': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M4.5 8.25L12 16.75l7.5-8.5z',
        fill: 'currentColor',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinejoin: 'round',
      },
    ],
  },
  /** Instagram — Material carries no brand glyphs. The v2 stroke mark:
   *  rounded square, lens, dot; 2-unit strokes on a 24-unit box. */
  'social.instagram': {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 24 24',
    paths: [
      {
        d: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        d: 'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0z',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
      },
      {
        d: 'M18 6.5a.5.5 0 1 1-1 0a.5.5 0 1 1 1 0z',
        fill: 'currentColor',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinejoin: 'round',
      },
    ],
  },
} as const satisfies Record<string, UiVectorAsset>;

/* ── Aliases — one intent DEFINED as another ─────────────────────────── */
/**
 * `key → key`. An alias is not "the same glyph today" (that is what two
 * registry keys sharing a value express, and they are FREE to diverge); an
 * alias says the first intent IS an instance of the second and should
 * follow it wherever it goes. The type forbids aliasing an alias, so the
 * bundled table never holds a chain — only a remote manifest can build one,
 * and the resolver bounds and cycle-checks those at runtime.
 *
 * The other job of this table is vocabulary renames: retire a key by
 * aliasing the old name to the new one for a release, migrate call sites,
 * delete the alias.
 */
export const UI_ICON_ALIASES = {
  /** The showcase gallery's grid toggle IS the generic list/grid toggle. */
  'gallery.grid': 'layout.grid',
  /** A client's visits, as the staff card lists them, ARE their reservations:
   *  if the client's own «Моите резервации» mark changes, this one follows. */
  'client.visits': 'account.reservations',
  /*
   * THE FILLED VARIANT (≙ SF Symbols' `house` / `house.fill`, and the tab
   * bar's `.symbolVariant(.fill)`): an intent's filled cut is the sibling key
   * `<intent>.fill`. A `ui-icon` asked for the filled variant (the tab bar,
   * `icon.context.ts`; `[uiSymbolVariant]="fill"` on a container; its own
   * `uiSymbolVariant`) draws that key when the vocabulary has it, and the
   * intent itself when it does not (`symbolVariantOf`). The house cut is FILL 1 throughout, so today each
   * filled tab IS its tab, an alias that follows it; a remote manifest can
   * already give one artwork of its own, and when a context takes an outline
   * cut (contextual styling § 8, Q8) the intent changes and its `.fill`
   * becomes an entry of its own.
   */
  'tab.home.fill': 'tab.home',
  'tab.visits.fill': 'tab.visits',
  'tab.profile.fill': 'tab.profile',
  'tab.schedule.fill': 'tab.schedule',
  'tab.analytics.fill': 'tab.analytics',
} as const satisfies Record<string, keyof typeof UI_ICON_REGISTRY>;

/**
 * The closed, type-safe icon vocabulary — `uiName` accepts ONLY these.
 * A typo'd or unregistered intent is a compile error at the call site.
 */
export type UiIconName =
  | keyof typeof UI_ICON_REGISTRY
  | keyof typeof UI_ICON_VECTORS
  | keyof typeof UI_ICON_ALIASES;

/**
 * Key grammar: `domain.action` or `domain.action.qualifier`, camelCase
 * segments, lower-case first letter. Dots mark semantic keys; a raw glyph
 * name never contains one, which is what lets the lint rules and the
 * runtime tell the two apart without a lookup.
 */
export const UI_ICON_KEY_PATTERN =
  /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){1,2}$/;

export function isUiIconName(value: unknown): value is UiIconName {
  return (
    typeof value === 'string' &&
    (value in UI_ICON_REGISTRY ||
      value in UI_ICON_VECTORS ||
      value in UI_ICON_ALIASES)
  );
}

/**
 * The key an intent draws in a symbol variant (≙ SwiftUI `SymbolVariants`):
 * `fill` is its filled sibling, `<intent>.fill`, when the vocabulary has one
 * (the convention above `'tab.home.fill'`), and the intent itself when it
 * does not; `none` is the intent itself.
 */
export function symbolVariantOf(
  name: UiIconName,
  variant: UiSymbolVariant,
): UiIconName {
  if (variant === 'none') return name;
  const filled = `${name}.fill`;
  return isUiIconName(filled) ? filled : name;
}

/* ── The logo ────────────────────────────────────────────────────────── */
/**
 * The Creativo wordmark, as path data in `currentColor` — ONE asset that
 * follows the ink it sits in, where the old `logo-black.svg` /
 * `logo-white.svg` pair needed the header to pick a file. Geometry is the
 * 1920×419.82 artboard the files were drawn on; the two polygons became
 * closed paths.
 *
 * A future logo may be an `IMAGE` asset (raster, multi-colour) with a
 * separate `dark` variant — the manifest's logo shape carries both, and
 * `ui-logo` shows the one the active theme asks for.
 */
export const UI_LOGO: UiLogoEntry = {
  light: {
    iconAsset: UiIconAsset.Vector,
    viewBox: '0 0 1920 419.82',
    paths: [
      {
        d: 'M1715.83,69.24c-77.57,0-140.67,63.11-140.67,140.67s63.11,140.67,140.67,140.67,140.67-63.11,140.67-140.67-63.11-140.67-140.67-140.67ZM1715.83,303.69c-51.71,0-93.77-42.07-93.77-93.77s42.07-93.77,93.77-93.77,93.77,42.07,93.77,93.77-42.07,93.77-93.77,93.77Z',
      },
      {
        d: 'M937.63,69.24c-77.57,0-140.67,63.11-140.67,140.67s63.11,140.67,140.67,140.67c36,0,68.87-13.61,93.77-35.93v31.11h46.9v-133.47h-.06c.01-.8.06-1.58.06-2.38,0-77.57-63.11-140.67-140.67-140.67ZM937.63,303.69c-51.71,0-93.77-42.07-93.77-93.77s42.07-93.77,93.77-93.77,93.77,42.07,93.77,93.77-42.07,93.77-93.77,93.77Z',
      },
      { d: 'M1207.44 74.05L1322.55 345.77L1373.03 345.77L1257.92 74.05Z' },
      {
        d: 'M1544.52 74.05L1452.59 291.04L1360.66 74.05L1310.18 74.05L1425.29 345.77L1429.4 345.77L1475.77 345.77L1479.88 345.77L1595 74.05Z',
      },
      {
        d: 'M204.17,116.14c40.09,0,74.36,25.29,87.75,60.75h48.97c-14.9-61.68-70.53-107.65-136.72-107.65-77.57,0-140.67,63.11-140.67,140.67s63.11,140.67,140.67,140.67c66.19,0,121.82-45.97,136.72-107.65h-48.97c-13.39,35.46-47.67,60.75-87.75,60.75-51.71,0-93.77-42.07-93.77-93.77s42.07-93.77,93.77-93.77Z',
      },
      {
        d: 'M514.08,74.2c-10.02-2.78-20.41-4.19-30.89-4.19h-.42c-63.66,0-115.44,51.79-115.44,115.44v160.31h46.9v-160.31c0-37.8,30.75-68.54,68.54-68.54h.42c6.24,0,12.42.83,18.36,2.48l12.53-45.19Z',
      },
      {
        d: 'M1217.16,302.75h-.42c-37.8,0-68.54-30.75-68.54-68.54v-86.47h52.35l-19.85-46.9h-32.5v-26.77h-46.9v160.15c0,63.66,51.79,115.44,115.44,115.44h.42c10.48,0,20.87-1.41,30.89-4.18l-12.53-45.19c-5.94,1.64-12.11,2.48-18.36,2.48Z',
      },
      {
        d: 'M631.74,69.24c-77.57,0-140.67,63.11-140.67,140.67s63.11,140.67,140.67,140.67c55.36,0,103.33-32.16,126.28-78.77h-55.97c-17.19,19.51-42.32,31.87-70.31,31.87-51.71,0-93.77-42.07-93.77-93.77s42.07-93.77,93.77-93.77c43.61,0,80.37,29.93,90.8,70.32h-111.02l20.22,46.9,138.66.13c1.3-7.67,2.01-15.54,2.01-23.58,0-77.57-63.11-140.67-140.67-140.67Z',
      },
    ],
  },
};

/* ── The bundled manifest ────────────────────────────────────────────── */
/**
 * The three tables above as ONE manifest document — the same shape a
 * backend override arrives in, so the registry has exactly one merge and
 * one resolver for both.
 */
export const UI_BUNDLED_ICON_MANIFEST: UiIconManifest = {
  schemaVersion: UI_ICON_MANIFEST_SCHEMA_VERSION,
  icons: {
    ...Object.fromEntries(
      Object.entries(UI_ICON_REGISTRY).map(([key, glyph]) => [
        key,
        normalizeIconEntry(glyph),
      ]),
    ),
    ...UI_ICON_VECTORS,
    ...Object.fromEntries(
      Object.entries(UI_ICON_ALIASES).map(([key, alias]) => [key, { alias }]),
    ),
  },
  logo: UI_LOGO,
};

/** Every key the vocabulary knows — what a remote manifest may speak about. */
export const UI_ICON_NAMES: ReadonlySet<string> = new Set(
  Object.keys(UI_BUNDLED_ICON_MANIFEST.icons),
);
