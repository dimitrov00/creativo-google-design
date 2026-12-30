import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { bookingControlsReady, bookingVisibleCount } from '../booking-paint';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type {
  BarberId,
  CartLineId,
  DurationMinutes,
  SeatKeyText,
  ServiceId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import {
  BookingCart,
  type CartLine,
  Party,
  SeatKey,
  SeatKeyRole,
} from '@creativo/domains/booking/components';
import { Money } from '@creativo/domains/foundation/components';
import { Selectability } from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type { BookingFlowError } from '@creativo/domains/booking/errors';
import { BookingCartSystem } from '@creativo/domains/booking/systems';
import {
  CatalogPricingSystem,
  CatalogSystem,
  OfferingPriceSystem,
  ServiceConflictSystem,
  TermsSpanSystem,
} from '@creativo/domains/catalog/systems';
import {
  CatalogContentService,
  CatalogWording,
  ServiceCardComponent,
  ServiceDetailSheetComponent,
  ShareBookingLink,
  type ServiceVm,
  VARIANT_ICON_GLYPHS,
} from '@creativo/features/catalog-browser';
import { UiBadge } from '@creativo/ui/status';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiPageActions,
} from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiChip,
  UiChoiceMenu,
  type UiChoiceOption,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import {
  UiDetailSheetActions,
  UiNotice,
  UiScrollRow,
} from '@creativo/ui/presentation';
import {
  UiIcon,
  type UiIconName,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiGrid,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { SessionIdentityService } from '@creativo/features/shell';
import {
  translateCodedError,
  loadedLanguage,
} from '@creativo/infrastructure/i18n/angular';
import { pluralForm } from '@creativo/infrastructure/i18n';
import { BookingBagSheet } from '../bag-sheet/booking-bag-sheet';
import { BookingFlowStore } from '../booking-flow.store';
import { BookingLink } from '../booking-link';
import { BOOKER_SEAT, bookerLabelOf } from '../booking-people.words';
import { BookingStepTitle } from '../chrome/booking-chrome.service';
import type { SeatScopeVm } from '../seat-scope.vm';
import { BookingStepLayout } from '../step-layout/booking-step-layout';

/**
 * The performer menu's row for "anyone" — an answer with no barber id of
 * its own, so the row needs one. The bag's menu spells it the same way.
 */
const ANY_BARBER_CHOICE = 'any';

/**
 * The person menu's own box, in px.
 *
 * The menu is measured and placed BEFORE it renders, so the clamp has to know
 * the width it is protecting — and it is pushed to the DS as an inline custom
 * property rather than restated in CSS. A `rem` width in a stylesheet and a
 * px constant here agree only at a 16px root: raise the browser's text size
 * and the clamp starts protecting a box narrower than the one on screen.
 */
const SEAT_MENU_WIDTH = 192;
const SEAT_MENU_GUTTER = 16;

/**
 * Step 2 — what each person is having.
 *
 * ### Multi-guest without an M×N matrix
 * Three shapes were possible and two are bad: N parallel catalogs (one per
 * guest) stops being scannable past two people, and one catalog where each
 * service is assigned via a checklist of people is an M×N matrix the user
 * has to hold in their head.
 *
 * What this does instead: **one catalog, one active person.** A scroll-row
 * of person chips scopes everything below it, and adding a service always
 * means "for whoever is selected". That is the iOS Files/Photos *scope*
 * idiom, and it collapses M×N into M sequential N-choices. The row is
 * rendered only when there is more than one person — a scope control with
 * one option is a control that asks a question with one answer.
 *
 * Deliberately NOT a segmented control: the row needs avatars, live counts
 * and horizontal scrolling for five people, all of which a segmented picker
 * forbids.
 *
 * ### Conflicts explain themselves
 * `selectabilityFor` is asked per candidate against the ACTIVE SEAT's lines
 * only — conflicts are scoped to one person, so a Father & Son bundle stays
 * legal when two guests each hold one of the conflicting services. A
 * blocked card mutes, with the glyph in its ring (the discrete half), but
 * stays pressable, and the sheet it opens names the blockers and offers to
 * replace them (the on-tap half). A disabled card would make its own
 * explanation unreachable.
 */
@Component({
  selector: 'lib-booking-services-step',
  imports: [
    BookingBagSheet,
    BookingStepLayout,
    BookingStepTitle,
    ServiceCardComponent,
    ServiceDetailSheetComponent,
    ShareBookingLink,
    UiDetailSheetActions,
    TranslocoDirective,
    UiAvatar,
    UiNotice,
    UiBadge,
    UiButton,
    UiChip,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiGrid,
    UiIcon,
    UiLabel,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiPageActions,
    UiScrollRow,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './booking-services-step.html',
  // The select recipe is SHARED with the bag (see booking-select.css) — two
  // surfaces rendering the same control from two stylesheets is two controls
  // that agree today and drift on the next change.
  styleUrls: ['./booking-services-step.css', '../chrome/booking-select.css'],
  host: { 'data-testid': 'booking-services-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingServicesStep {
  private readonly transloco = inject(TranslocoService);
  private readonly identity = inject(SessionIdentityService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly catalog = inject(CatalogContentService);
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);
  protected readonly link = inject(BookingLink, { optional: true });

  /** An unauthenticated link is a request to see today's offers. Only the
   * person's own Add or Update may change their bag or accept a price. */
  constructor() {
    if (!this.link?.requested) return;
    effect(() => {
      const link = this.link;
      const choice = link?.choice();
      if (!link || !choice) return;
      untracked(() => {
        if (choice.unavailable) {
          link.recover();
          if (this.detailsId() !== null) this.closeDetails();
          return;
        }
        if (link.take() && choice.serviceId) this.openDetails(choice.serviceId);
      });
    });
  }

  protected readonly linkedBarber = computed(() => {
    const choice = this.link?.choice();
    return choice && !choice.unavailable && choice.serviceId === null
      ? (this.catalog
          .barberVms()
          .find((barber) => barber.id === choice.barber?.id) ?? null)
      : null;
  });

  /** The seat role the template asks about — the booker has no second meaning. */
  protected readonly SeatKeyRole = SeatKeyRole;

  /** Whose lines the catalog is currently adding to. */
  private readonly activeSeatKey = signal<SeatKeyText>(BOOKER_SEAT);

  protected readonly seats = computed<readonly SeatScopeVm[]>(() => {
    const cart = this.store.cart();
    const lineCountFor = (key: SeatKeyText): number =>
      cart === null ? 0 : BookingCart.linesFor(cart, key).length;
    // A real name when we have one; "You" only as the LABEL. It is
    // deliberately not passed to the avatar — deriving initials from the word
    // "You" produced a "Т" that stands for nothing (owner ruling 2026-07-31).
    const known = this.identity.displayName();
    const self: SeatScopeVm = {
      key: BOOKER_SEAT,
      seatKey: SeatKey.self(),
      label: bookerLabelOf(
        known,
        this.transloco.translate('booking.party.you'),
      ),
      // A real name reads the same in either position; only the pronoun we
      // fall back to has a case to get wrong.
      objectLabel: bookerLabelOf(
        known,
        this.transloco.translate('booking.party.youObject'),
      ),
      monogramName: known,
      lineCount: lineCountFor(BOOKER_SEAT),
      avatarSrc: this.identity.avatarUrl(),
    };
    return [
      self,
      ...this.store.guests().map((guest): SeatScopeVm => {
        const seatKey = SeatKey.guest(guest.guestId);
        const key = SeatKey.text(seatKey);
        return {
          key,
          seatKey,
          label: guest.guestLabel,
          objectLabel: guest.guestLabel,
          monogramName: guest.guestLabel,
          lineCount: lineCountFor(key),
          avatarSrc: null,
        };
      }),
    ];
  });

  /**
   * The grid's cards: every public service but the add-ons
   * (`CatalogSystem.shelf`) — an add-on is never booked on its own; the
   * add-ons step offers it beside the services in the bag.
   */
  private readonly shelf = computed(() => {
    const choice = this.link?.choice();
    return choice && !choice.unavailable && choice.serviceId === null
      ? choice.services
      : CatalogSystem.shelf(this.store.services());
  });
  // Retire the map controls and paint the heading first. The action bar
  // needs its own layout before the first row starts resolving covers.
  protected readonly actionsReady = bookingControlsReady();
  private readonly visibleCount = bookingVisibleCount(
    computed(() => this.shelf().length),
    2,
    true,
    computed(
      () => !this.actionsReady() || this.detailsVm() !== null || this.bagOpen(),
    ),
  );
  // Resolve only the cards being painted or referenced in a bundle. Cover
  // updates can invalidate one VM without reformatting the entire catalogue.
  private readonly serviceViews = computed(
    () =>
      new Map(
        this.store
          .services()
          .map(
            (service) =>
              [
                service.id,
                computed(() => this.catalog.toServiceVm(service)),
              ] as const,
          ),
      ),
  );
  protected readonly bundleMembers = computed(() => {
    const members = this.detailsVm()?.includes ?? [];
    const views = this.serviceViews();
    return members.flatMap((id) => views.get(id)?.() ?? []);
  });
  /** One row at a time. Opening a sheet, switching seats or extending
   * the shelf doesn't need to reformat the prices already on screen. */
  private readonly cards = computed(() => {
    const views = this.serviceViews();
    return this.shelf().flatMap(({ id }) => {
      const service = views.get(id);
      if (!service) return [];
      const title = computed(() => this.content.text(service().name));
      const meta = computed(() => {
        this.loadedLang();
        return this.content.serviceMeta(
          service(),
          this.transloco.translate('landing.services.from'),
        );
      });
      return [{ id, service, title, meta }];
    });
  });
  protected readonly gridCards = computed(() => {
    const count = this.visibleCount();
    return count ? this.cards().slice(0, count) : [];
  });

  /** The lines a seat holds, in the order they were added. */
  private linesOf(seat: SeatScopeVm): readonly CartLine[] {
    const cart = this.store.cart();
    return cart === null ? [] : BookingCart.linesFor(cart, seat.key);
  }

  protected readonly activeSeat = computed<SeatScopeVm>(() => {
    const seats = this.seats();
    return (
      seats.find((seat) => seat.key === this.activeSeatKey()) ??
      (seats[0] as SeatScopeVm)
    );
  });

  /** The catalogue services the active seat already holds — the conflict input. */
  private readonly selectedServices = computed<readonly Service[]>(() =>
    this.linesOf(this.activeSeat()).flatMap((line) => {
      const service = this.catalog.findService(line.serviceId);
      return service ? [service] : [];
    }),
  );

  /** Read the active seat once, even as the shelf grows in batches.
   * Opening a picker does not change any selection on the shelf. */
  protected readonly heldIds = computed<ReadonlySet<ServiceId>>(
    () =>
      new Set(this.linesOf(this.activeSeat()).map((line) => line.serviceId)),
  );

  /** Localized names of everything blocking `serviceId`, empty when free. */
  protected readonly blockers = computed<readonly string[]>(() => {
    const serviceId = this.detailsId();
    if (serviceId === null || !this.isBlocked(serviceId)) return [];
    const candidate = this.catalog.findService(serviceId);
    if (!candidate) return [];
    // The full catalog is passed so a bundle's members resolve and their
    // conflicts are inherited — otherwise a second haircut could be
    // smuggled in inside a bundle.
    const selectability = ServiceConflictSystem.selectabilityFor(
      this.selectedServices(),
      candidate,
      this.catalog.services(),
    );
    if (selectability.selectability === Selectability.Selectable) return [];
    return selectability.by.flatMap((id) => {
      const blocker = this.catalog.findService(id);
      return blocker
        ? [this.content.text(this.catalog.toServiceVm(blocker).name)]
        : [];
    });
  });

  /**
   * Cache blocked service ids across cards. Only the open detail sheet
   * needs to resolve and localize the names of the conflicting services.
   */
  private readonly blockedIds = computed<ReadonlySet<ServiceId>>(() => {
    const selected = this.selectedServices();
    if (!selected.length) return new Set();
    const all = this.catalog.services();
    const known = new Set<ServiceId>(all.map((service) => service.id));
    return new Set<ServiceId>(
      all
        .filter((candidate) => {
          const selectability = ServiceConflictSystem.selectabilityFor(
            selected,
            candidate,
            all,
          );
          // `blockers` names only blockers the catalogue knows.
          return (
            selectability.selectability === Selectability.Blocked &&
            selectability.by.some((id) => known.has(id))
          );
        })
        .map((candidate) => candidate.id),
    );
  });

  protected isBlocked(serviceId: ServiceId): boolean {
    return this.blockedIds().has(serviceId);
  }

  protected setActiveSeat(key: SeatKeyText): void {
    this.activeSeatKey.set(key);
  }

  // ── The party, assembled here instead of on a step of its own ───────

  /** Whose options menu is open, and who is being renamed inline. */
  protected readonly seatMenuKey = signal<string | null>(null);

  /**
   * How far along the row the open menu should sit.
   *
   * The menu has to live OUTSIDE the scroller to escape its clipping, which
   * costs it the automatic anchoring it would have had inside — so the offset
   * is measured and written back. Without it every person's menu opened under
   * the first pill, which reads as belonging to the wrong guest.
   */
  protected readonly seatMenuOffset = signal(0);

  /** Handed to the DS so the rendered box IS the box the clamp assumed. */
  protected readonly seatMenuWidth = SEAT_MENU_WIDTH;

  /** The person the open menu belongs to — `null` when nothing is open. */
  protected readonly menuSeat = computed<SeatScopeVm | null>(() => {
    const key = this.seatMenuKey();
    if (key === null) return null;
    return this.seats().find((seat) => seat.key === key) ?? null;
  });
  protected readonly renamingKey = signal<string | null>(null);

  /**
   * What is CURRENTLY typed in the rename field.
   *
   * The stored label only moves on commit, so an avatar bound to it sat on
   * the old initial until blur — you renamed someone and their monogram
   * argued with the field above it for as long as you were typing. The draft
   * is what the editor shows, and it empties to the silhouette if the field
   * is cleared, which is exactly what an unnamed person looks like.
   */
  protected readonly renameDraft = signal('');

  /**
   * First press selects; a second press on the person you are already on
   * offers what else can be done with them.
   *
   * The booker has no second meaning — they cannot be renamed here or
   * removed at all — so their pill stays a plain scope control.
   */
  /**
   * When the menu last light-dismissed itself.
   *
   * The DS menu closes on any press outside its own host, and this pill is a
   * SIBLING of its menu rather than the projected trigger — so a press meant
   * to close the menu dismissed it on `pointerdown` and the `click` right
   * behind it opened it straight back up, and the pill could never shut what
   * it had opened. Reading `seatMenuKey` in a `pointerdown` handler does not
   * help: the menu's listener is on the document in the CAPTURE phase, so it
   * has already run. The dismissal's own timestamp is the only thing that
   * still knows (same stale-press suppression the detent sheet uses).
   */
  private dismissedAt = 0;

  protected dismissSeatMenu(): void {
    this.seatMenuKey.set(null);
    this.dismissedAt = performance.now();
  }

  /**
   * The row scrolled out from under the open menu.
   *
   * A popover whose anchor has moved is pointing at the wrong person, and
   * chasing it while a finger is dragging would be worse — so it dismisses,
   * which is what every system menu does on scroll.
   */
  protected onSeatScopeScroll(): void {
    if (this.seatMenuKey() !== null) this.dismissSeatMenu();
  }

  protected pressSeat(seat: SeatScopeVm): void {
    if (this.renamingKey() === seat.key) return;
    if (this.activeSeat().key !== seat.key) {
      this.setActiveSeat(seat.key);
      return;
    }
    if (seat.seatKey.seatKeyRole !== SeatKeyRole.Guest) return;
    // This press is the one that just dismissed the menu — it closes, it does
    // not reopen.
    if (performance.now() - this.dismissedAt < 250) return;
    this.dockSeatMenu(seat);
    this.seatMenuKey.set(seat.key);
  }

  /**
   * Park the menu under the pill it belongs to.
   *
   * Clamped to the row so a person near the trailing edge still opens a menu
   * that is fully on screen — a popover half off the side is worse than one
   * an inch from its anchor.
   */
  private dockSeatMenu(seat: SeatScopeVm): void {
    const host = this.host.nativeElement;
    const wrap = host.querySelector('.booking-seat-scope-wrap');
    const pill = host.querySelector(`[data-testid="booking-seat-${seat.key}"]`);
    if (!wrap || !pill) return;
    const wrapBox = wrap.getBoundingClientRect();
    const pillBox = pill.getBoundingClientRect();
    const viewport =
      this.host.nativeElement.ownerDocument.documentElement.clientWidth;

    // A pill past the halfway mark hangs its menu from the TRAILING edge, the
    // way a system menu flips rather than shoving itself back to the left.
    const fromTrailing = pillBox.left + pillBox.width / 2 > viewport / 2;
    const wanted = fromTrailing
      ? pillBox.right - SEAT_MENU_WIDTH
      : pillBox.left;

    // Clamped to the VIEWPORT, not the content column: the row is full-bleed,
    // so a pill can legitimately sit outside the column's gutters.
    const clamped = Math.min(
      Math.max(wanted, SEAT_MENU_GUTTER),
      viewport - SEAT_MENU_GUTTER - SEAT_MENU_WIDTH,
    );
    this.seatMenuOffset.set(Math.round(clamped - wrapBox.left));
  }

  protected addGuest(): void {
    // The LOWEST number nobody on screen answers to, from 1 (OR-6) — the
    // one placeholder rule the visit prefill and the staff walk-ins number
    // by too (`unusedGuestLabel`, `GuestLabelSystem.firstUnusedLabel`), and
    // the Finder's. Never the roster LENGTH: after add → add → remove-first
    // the length repeats «Гост 2», still on screen, and two people share a
    // name. Never past the highest guest id either: the ids are never
    // reused, so that number drifted from the labels shown (Гост 1, Гост 2,
    // Гост 4). A number freed by a removal is handed out again (DEP-F5:
    // remove the first guest and the next one added is «Гост 1»), and a
    // placeholder-shaped name a prefilled guest already holds («Гост 3»)
    // is stepped past, so two people never merge into one on the wire.
    this.store.addGuest(
      this.store.unusedGuestLabel((number) =>
        this.transloco.translate('booking.party.guest', { number }),
      ),
    );
    // Read the id BACK rather than deriving it from the count: guest ids are
    // monotonic and never reused (§7.7), so after any add → remove → add the
    // new guest's id runs ahead of the roster length and this would have
    // selected a seat that does not exist.
    const added = this.store.guests().at(-1);
    if (!added) return;
    // Straight to the person you just added — adding someone and then having
    // to find them is a second step wearing the first one's clothes. The row
    // lives at the TOP of a scrolling page, so it is brought into view too:
    // otherwise the press appears to do nothing at all.
    this.activeSeatKey.set(SeatKey.text(SeatKey.guest(added.guestId)));
    this.revealSeatRow();
  }

  protected startRename(seat: SeatScopeVm): void {
    this.seatMenuKey.set(null);
    this.renameRefusal.set(null);
    this.renameDraft.set(seat.label);
    this.renamingKey.set(seat.key);
    this.focusIn(`[data-testid="booking-seat-rename-${seat.key}"]`);
  }

  /**
   * Why the name just typed was not taken — another guest already answers
   * to it (`SCHEDULING_BOOKING_PARTY_DUPLICATE_LABEL`). Said under the row
   * while the field stays open with what was typed, so the fix is one edit,
   * not a retype; cleared by the next keystroke. The refusal STRUCT, never
   * its words (Law 7.5): its params survive, and {@link renameRefusalLine}
   * words it in the language on screen.
   */
  private readonly renameRefusal = signal<BookingFlowError.Failure | null>(
    null,
  );

  /**
   * The language the catalogue has loaded, once it has — read by
   * {@link renameRefusalLine} so a refusal on screen re-words when the
   * language switches, and only once the new language's words are there.
   */
  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /**
   * {@link renameRefusal}, worded (`errors.<errorCode>` with the struct's
   * own params) — in the language on screen, re-worded on a switch while it
   * shows (pass D, DEP-23: it was worded once, when it was set).
   */
  protected readonly renameRefusalLine = computed<string | null>(() => {
    const refusal = this.renameRefusal();
    this.loadedLang();
    return refusal === null
      ? null
      : translateCodedError(this.transloco, refusal);
  });

  /**
   * The bag button's name, its count in the language's plural form
   * («1 service», «2 services»): the count is the bag's lines, so it is one
   * as often as not.
   */
  protected readonly bagLabel = computed<string>(() => {
    const count = this.store.lineCount();
    const lang = this.loadedLang();
    return lang === null
      ? ''
      : this.transloco.translate(
          `booking.bag.open.${pluralForm(count, lang)}`,
          { count },
        );
  });

  /**
   * A label two guests already share, or `null`. Only a draft restored from
   * before "one label, one guest" can hold one (`BookingParty.sharedLabel`).
   * The step names it under the row and holds its forward move, because
   * past here the grid would seat two people the server counts as one.
   * Renaming either guest clears it.
   */
  protected readonly sharedLabel = computed<string | null>(() => {
    const party = this.store.party();
    return party === null ? null : Party.sharedLabel(party);
  });

  protected typeRename(value: string): void {
    this.renameDraft.set(value);
    this.renameRefusal.set(null);
  }

  protected commitRename(seat: SeatScopeVm, label: string): void {
    const trimmed = label.trim();
    if (
      seat.seatKey.seatKeyRole !== SeatKeyRole.Guest ||
      trimmed.length === 0 ||
      trimmed === seat.label ||
      this.store.renameGuest(seat.seatKey.guestId, trimmed)
    ) {
      this.renamingKey.set(null);
      this.renameDraft.set('');
      this.renameRefusal.set(null);
      return;
    }
    // Refused: the field stays open on what was typed, and the reason is
    // said beside it. Never refocused — a field that grabbed focus back on
    // every blur would be one nobody could leave.
    this.renameRefusal.set(this.store.error());
  }

  /** Bring the scope row into view — it is above the fold only at the top. */
  private revealSeatRow(): void {
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelector(
          '[data-testid="booking-seat-scope"]',
        );
        // jsdom has no layout and no `scrollIntoView` — this is polish, and
        // polish never throws in an environment that cannot do it.
        row?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      },
      { injector: this.injector },
    );
  }

  private focusIn(selector: string): void {
    afterNextRender(
      () => {
        const el =
          this.host.nativeElement.querySelector<HTMLInputElement>(selector);
        el?.focus();
        el?.select?.();
      },
      { injector: this.injector },
    );
  }

  protected removeSeat(seat: SeatScopeVm): void {
    this.seatMenuKey.set(null);
    if (seat.seatKey.seatKeyRole !== SeatKeyRole.Guest) return;
    // Whoever is left takes the scope — pointing at a person who is gone
    // would leave the catalog adding to nobody.
    if (this.activeSeat().key === seat.key) this.activeSeatKey.set(BOOKER_SEAT);
    this.store.removeGuest(seat.seatKey.guestId);
  }

  // ── The forward move ────────────────────────────────────────────────

  /**
   * The next person with an empty bag, if there is one.
   *
   * Ordered after the ACTIVE seat and wrapping, so "next" means the next one
   * the user has not dealt with rather than always the first in the row. The
   * wrap is INCLUSIVE (`<= seats.length`), so the active seat is the last
   * candidate rather than no candidate at all: an earlier version stopped one
   * short of it, which meant the person on screen could be the empty one and
   * the button would still read "Continue" — and it continued, leaving them
   * with nothing booked. That exclusion was itself a fix for a real bug (the
   * CTA "handing over" to the seat already selected is a `signal.set` of the
   * value it holds, which notifies nothing and made the button inert), so the
   * active-seat case is handled by BRANCHING in {@link advance} rather than
   * by pretending nobody is empty. Which seat that is, is
   * `BookingCartSystem.nextSeatWithoutService`'s; this finds its pill.
   */
  private readonly nextEmptySeat = computed<SeatScopeVm | null>(() => {
    const key = BookingCartSystem.nextSeatWithoutService(
      this.store.party(),
      this.store.cart(),
      this.activeSeat().key,
    );
    if (key === null) return null;
    return this.seats().find((seat) => seat.key === key) ?? null;
  });

  /**
   * The person still holding nothing IS the one the catalog is pointing at.
   *
   * There is nobody to hand over to here — the hand-over already happened, or
   * they were just added — so the forward move has no move to make. The CTA
   * says whose turn it is and goes quiet until they have something, which
   * keeps the rule where the user can see it instead of behind a press.
   */
  protected readonly activeSeatEmpty = computed(() => {
    const pending = this.nextEmptySeat();
    return pending !== null && pending.key === this.activeSeat().key;
  });

  /**
   * Nothing in the bag, somebody in the party still booking nothing, or two
   * guests under one name (`sharedLabel`, said under the row).
   */
  protected readonly forwardBlocked = computed(
    () =>
      this.store.lineCount() === 0 ||
      this.activeSeatEmpty() ||
      this.sharedLabel() !== null,
  );

  /**
   * What the primary action says.
   *
   * A guest with an empty bag is almost always someone the user has not got
   * to yet, so the button hands them over BY NAME instead of letting the
   * party leave with a person who booked nothing — which would only surface
   * at the summary, several steps too late. Naming them is the point: "Next"
   * would be a mystery, "Maria's services" is a destination.
   *
   * Once the scope is already ON that person the sentence changes rather than
   * the button going blank: "Now for Maria" would be pointing at the screen
   * you are looking at, so it becomes "Choose for Maria" — the same fact, said
   * from where the user is standing.
   */
  protected readonly forwardLabel = computed(() => {
    const pending = this.nextEmptySeat();
    if (!pending) return this.transloco.translate('booking.continue');
    return this.transloco.translate(
      this.activeSeatEmpty()
        ? 'booking.services.pickFor'
        : 'booking.services.nextPerson',
      // Both read "… за {{person}}" — object position, see `objectLabel`.
      { person: pending.objectLabel },
    );
  });

  /** Hand over to the next empty person, or leave the step. */
  protected advance(): void {
    // Belt to the disabled binding's braces: the bag renders this same action
    // from its own bar, and a second surface is a second chance to press it.
    if (this.forwardBlocked()) return;
    const pending = this.nextEmptySeat();
    if (pending) {
      this.setActiveSeat(pending.key);
      return;
    }
    this.store.next();
  }

  // ── The detail sheet, in "add to bag" mode ──────────────────────────

  /** The service whose sheet is open (null = shut). */
  protected readonly detailsId = signal<ServiceId | null>(null);
  protected readonly controlsReady = bookingControlsReady(
    computed(() => this.detailsId() !== null),
  );

  /** The open service, as the catalogue stores it — what its terms are asked of. */
  private readonly detailsService = computed<Service | null>(() => {
    const id = this.detailsId();
    if (id === null) return null;
    return this.store.services().find((service) => service.id === id) ?? null;
  });

  protected readonly detailsVm = computed<ServiceVm | null>(() => {
    const id = this.detailsId();
    if (id === null) return null;
    return this.serviceViews().get(id)?.() ?? null;
  });

  /** The line being edited, when the sheet was opened from the bag. */
  protected readonly editingLineId = signal<CartLineId | null>(null);

  /**
   * The draft's variant and barber, as the catalogue's own ids — every value
   * is one the catalogue handed this step (a variant of the open service, a
   * performer of it, or a saved cart line's), so a brand by construction;
   * `null` is "none chosen" (the barber's: "anyone").
   */
  protected readonly draftVariantId = signal<ServiceVariantId | null>(null);
  protected readonly draftBarberId = signal<BarberId | null>(null);

  /**
   * The two selects that sit ON the bar, stacked above the CTA.
   *
   * Not a form behind the button and not two sections up in the sheet: the
   * questions live where the answer is spent, in the thumb zone, and the CTA
   * stays disabled until both are answered so the price it names is the price
   * this line will cost (owner ruling 2026-07-31).
   */
  protected readonly variantMenuOpen = signal(false);
  protected readonly barberMenuOpen = signal(false);

  /**
   * The barbers who perform the open service, with THEIR terms for the
   * chosen variant — a select whose options don't say what they cost is a
   * select that makes you press one to find out.
   *
   * Cheapest first, on the terms actually shown: a list that claims
   * cheapest-first has to be one (`CatalogPricingSystem.performersByPrice`);
   * which of them are on the active list is the catalogue's answer.
   */
  protected readonly performerOptions = computed(() => {
    const service = this.detailsService();
    if (!service) return [];
    const barbers = this.catalog.barberVms();
    return CatalogPricingSystem.performersByPrice(
      service,
      this.draftVariantId(),
    ).flatMap(({ barberId, terms }) => {
      const barber = barbers.find((candidate) => candidate.id === barberId);
      if (!barber) return [];
      return [
        {
          id: barber.id,
          name: barber.name,
          avatarSrc: barber.avatarSrc,
          price: Money.fromCents(terms.priceCents, terms.currency),
          minutes: terms.durationMinutes,
        },
      ];
    });
  });

  /** The chosen barber, or `null` under "anyone". */
  protected readonly draftBarber = computed(() => {
    const id = this.draftBarberId();
    if (id === null) return null;
    return this.performerOptions().find((barber) => barber.id === id) ?? null;
  });

  /**
   * What each select says. Unset they ASK — a pull-down showing a
   * placeholder is the standard iOS form shape for a required choice, and the
   * two of them are the whole reason the CTA below is disabled.
   */
  protected readonly variantLabel = computed(() => {
    const chosen = this.detailsVm()?.variants.find(
      (variant) => variant.id === this.draftVariantId(),
    );
    return chosen
      ? this.content.text(chosen.name)
      : this.transloco.translate('booking.configure.variantPick');
  });

  /**
   * The chosen variant's icon, leading the select's value as it leads the
   * variant's row in the menu; `null` while none is chosen or it has none.
   */
  protected readonly variantGlyph = computed((): UiIconName | null => {
    const chosen = this.detailsVm()?.variants.find(
      (variant) => variant.id === this.draftVariantId(),
    );
    return chosen === undefined || chosen.variantIcon === null
      ? null
      : VARIANT_ICON_GLYPHS[chosen.variantIcon];
  });

  protected readonly barberLabel = computed(() => {
    if (!this.barberAnswered()) {
      return this.transloco.translate('booking.configure.barberPick');
    }
    const barber = this.draftBarber();
    return barber
      ? this.content.text(barber.name)
      : this.transloco.translate('booking.configure.anyBarber');
  });

  /** One line per option: "35 мин · 15,50 €". */
  protected optionTerms(option: {
    minutes: DurationMinutes;
    price: Money;
  }): string {
    return `${this.content.durationRange(option.minutes, option.minutes)} · ${this.content.price(option.price)}`;
  }

  /**
   * The variant select's rows for `ui-choice-menu`: a name each, led by the
   * variant's icon when the catalogue gave it one — a variant's terms
   * depend on who performs it, which the next select asks.
   */
  protected readonly variantChoices = computed((): readonly UiChoiceOption[] =>
    (this.detailsVm()?.variants ?? []).map((variant) => ({
      id: variant.id,
      label: this.content.text(variant.name),
      ...(variant.variantIcon === null
        ? {}
        : { icon: VARIANT_ICON_GLYPHS[variant.variantIcon] }),
      testId: `booking-variant-${variant.id}`,
    })),
  );

  /**
   * The performer select's rows: "anyone" leads — the widest answer, and the
   * one that finds the soonest chair — then each barber with THEIR terms for
   * the chosen variant, so the choice is priced before it is made. Every row
   * is a face: "anyone" is an answer like any other and takes a face-shaped
   * mark too.
   */
  protected readonly barberChoices = computed((): readonly UiChoiceOption[] => {
    // The words below follow the loaded language.
    this.loadedLang();
    return [
      {
        id: ANY_BARBER_CHOICE,
        label: this.transloco.translate('booking.configure.anyBarber'),
        description: this.transloco.translate(
          'landing.services.anyPerformerDetail',
        ),
        avatarSrc: null,
        icon: 'booking.anyBarber',
        testId: 'booking-barber-any',
      },
      ...this.performerOptions().map((option) => ({
        id: option.id,
        label: this.content.text(option.name),
        description: this.optionTerms(option),
        avatarSrc: option.avatarSrc || null,
        testId: `booking-barber-${option.id}`,
      })),
    ];
  });

  /** The chosen performer row: none until the question is answered. */
  protected readonly barberChoiceId = computed(() =>
    this.barberAnswered() ? (this.draftBarberId() ?? ANY_BARBER_CHOICE) : null,
  );

  /** The menu answers with a row's id; the catalogue's own id is picked. */
  protected pickVariantChoice(id: string): void {
    const variant = this.detailsVm()?.variants.find((entry) => entry.id === id);
    if (variant !== undefined) this.pickVariant(variant.id);
  }

  protected pickBarberChoice(id: string): void {
    if (id === ANY_BARBER_CHOICE) {
      this.pickBarber(null);
      return;
    }
    const option = this.performerOptions().find((entry) => entry.id === id);
    if (option !== undefined) this.pickBarber(option.id);
  }

  protected pickVariant(variantId: ServiceVariantId): void {
    this.draftVariantId.set(variantId);
    this.variantMenuOpen.set(false);
  }

  protected pickBarber(barberId: BarberId | null): void {
    // "Anyone" is `null`, which is also "not asked yet" — so the ANSWER is
    // tracked separately rather than inferred from the value. Without it a
    // user who deliberately chose "anyone" would look identical to one who
    // had not opened the select at all, and the CTA could not tell them apart.
    this.barberAnswered.set(true);
    this.draftBarberId.set(barberId);
    this.barberMenuOpen.set(false);
  }

  // ── The docked decision ─────────────────────────────────────────────

  /**
   * What the closed CTA says. It names the OUTCOME, which is why a blocked
   * service reads "replace and add" rather than being disabled with the way
   * out hidden in a footnote halfway up the sheet (owner ruling 2026-07-30).
   */
  protected readonly primaryLabel = computed(() => {
    const id = this.detailsId();
    if (id !== null && this.isBlocked(id)) {
      return this.transloco.translate('booking.services.replace');
    }
    return this.transloco.translate(
      this.editingLineId() ? 'booking.services.save' : 'booking.services.add',
    );
  });

  /**
   * The same sentence the button is showing, spelled out with its subject.
   *
   * It has to follow {@link primaryLabel} rather than being pinned to "Add":
   * a button that reads "Replace it" and announces "Add a haircut for Maria"
   * lies to a screen reader, and gives a voice-control user words that match
   * nothing on screen (WCAG 2.5.3, Label in Name).
   */
  protected readonly primaryAria = computed(() => {
    const vm = this.detailsVm();
    if (!vm) return '';
    const params = {
      service: this.content.text(vm.name),
      // All three of these read "… за {{person}}" — object position.
      person: this.activeSeat().objectLabel,
    };
    const id = this.detailsId();
    if (id !== null && this.isBlocked(id)) {
      return this.transloco.translate('booking.services.replaceAria', params);
    }
    return this.transloco.translate(
      this.editingLineId()
        ? 'booking.services.saveAria'
        : 'booking.services.addAria',
      params,
    );
  });

  /**
   * Both questions answered — the gate on the CTA.
   *
   * A variant is required when the service declares any, and the barber is
   * required always: "anyone" is a real answer, but it has to be GIVEN. The
   * select says "choose barber" until then, and a CTA that went live while
   * the control beside it still reads as a question would be adding on an
   * assumption the user never made (owner ruling 2026-07-31).
   */
  protected readonly canAdd = computed(() => {
    return (
      this.variantAnswered() &&
      this.barberAnswered() &&
      (this.draftBarberId() === null || this.draftBarber() !== null)
    );
  });

  /**
   * Whether the variant question is settled — nothing, when there is none.
   *
   * The barber select waits on it: every option's price and duration come
   * from the variant, so an open select would be quoting terms that are
   * about to change (owner ruling 2026-07-31).
   */
  protected readonly variantAnswered = computed(() => {
    const vm = this.detailsVm();
    if (!vm) return false;
    return vm.variants.length === 0 || this.draftVariantId() !== null;
  });

  /**
   * Whether the barber select has been answered.
   *
   * Tracked separately because "anyone" IS `null` — inferring the answer from
   * the value would make a deliberate "anyone" look identical to a select
   * nobody has opened.
   */
  protected readonly barberAnswered = signal(false);

  /**
   * "Anyone"'s quote for the draft variant: the span across EVERY performer's
   * terms (`TermsSpanSystem.spanFor`) — the bag's quote for the same line, so
   * the sheet and the bag never disagree (pass C, DEP-9).
   */
  private readonly anyoneSpan = computed(() => {
    const service = this.detailsService();
    return service
      ? TermsSpanSystem.spanFor(service, this.draftVariantId(), null)
      : null;
  });

  /** Live price for the current draft — what the CTA is committing to. */
  protected readonly livePrice = computed<Money | null>(() => {
    const service = this.detailsService();
    const anyone = this.anyoneSpan();
    if (!service || !anyone) return null;
    // A NAMED barber who performs it pins their own price; one who does not
    // falls to "anyone", never to the service's own terms.
    const barberId = this.draftBarberId();
    if (
      barberId !== null &&
      OfferingPriceSystem.isPerformedBy(service, barberId)
    ) {
      return OfferingPriceSystem.price(
        service,
        barberId,
        this.draftVariantId(),
      );
    }
    // "Anyone" quotes the cheapest performer — v2's `price.from` semantics.
    return TermsSpanSystem.priceBounds(anyone).min;
  });

  /**
   * True while the price shown is a RANGE rather than this line's price.
   *
   * The CTA names the whole span — "Добави 9,00 – 15,00 €" — instead of
   * hedging with a "from": a range states both ends, which is what someone
   * deciding whether to open the selects actually wants to know. Once both
   * selects are answered there is one number and it stops being a range.
   */
  protected readonly priceRangeLabel = computed(() => {
    const price = this.livePrice();
    const anyone = this.anyoneSpan();
    // The sheet renders only while its service is in the catalogue.
    if (!price || !anyone) return '';

    // A NAMED barber pins one number. "Anyone" does not — whoever is free
    // decides, and the price moves with them — so the span is the honest
    // answer even once the choice is made and the CTA is live. Quoting the
    // cheapest there would name a price the booking may not cost.
    if (
      this.draftBarberId() === null &&
      !TermsSpanSystem.isPricePoint(anyone)
    ) {
      const bounds = TermsSpanSystem.priceBounds(anyone);
      return `${this.content.price(bounds.min)} – ${this.content.price(bounds.max)}`;
    }
    return this.content.price(price);
  });

  /** Drop this line and leave — the way OUT of a service already chosen. */
  protected removeOpenLine(): void {
    const editing = this.editingLineId();
    if (!editing) return;
    this.store.removeLine(this.activeSeat().key, editing);
    this.closeDetails();
  }

  protected openDetails(serviceId: ServiceId): void {
    // An add-on is never booked on its own — the add-ons step offers it,
    // never this sheet (a bundle's member link can name one).
    if (this.catalog.findService(serviceId)?.upsellOnly) return;
    // A service this person ALREADY has opens for editing, not for a second
    // add. One person cannot have two of the same service, so "add again" is
    // not a thing the sheet could do — and a press that silently changed
    // nothing (which is what a refused duplicate looked like) is worse than
    // one that opens the choices they made last time.
    const existing = this.linesOf(this.activeSeat()).find(
      (line) => line.serviceId === serviceId,
    );
    if (existing) {
      this.editLine(existing.lineId);
      return;
    }

    this.detailsId.set(serviceId);
    this.editingLineId.set(null);
    // Nothing is pre-picked, including a sole variant: the variant re-prices
    // the service, and a price the user never agreed to is not a saved tap
    // (owner ruling 2026-07-30).
    this.draftVariantId.set(null);
    this.draftBarberId.set(null);
    this.barberAnswered.set(false);
    const choice = this.link?.choice();
    if (
      choice &&
      !choice.unavailable &&
      choice.barberId &&
      (choice.serviceId === null || choice.serviceId === serviceId) &&
      this.performerOptions().some((option) => option.id === choice.barberId)
    ) {
      this.pickBarber(choice.barberId);
    }
    // A NEW subject, with the sheet still mounted — everything transient has
    // to stand down or it would be answering about the service you just left.
    this.resetBarChrome();
  }

  /** Reopen the sheet on an existing line, with its choices restored. */
  protected editLine(lineId: CartLineId): void {
    const line = this.linesOf(this.activeSeat()).find(
      (candidate) => candidate.lineId === lineId,
    );
    if (!line) return;
    this.detailsId.set(line.serviceId);
    this.editingLineId.set(lineId);
    this.draftVariantId.set(line.variantId);
    this.draftBarberId.set(line.barberId);
    // A saved answer can cease to be valid when the client changes shop.
    this.barberAnswered.set(
      line.barberId === null || this.draftBarber() !== null,
    );
    this.resetBarChrome();
  }

  protected closeDetails(): void {
    this.detailsId.set(null);
    this.editingLineId.set(null);
    // The drafts used to outlive the sheet, so a dismissed sheet came back
    // pre-filled on the NEXT service.
    this.draftVariantId.set(null);
    this.draftBarberId.set(null);
    this.barberAnswered.set(false);
    this.resetBarChrome();
  }

  /** Shut the transient bits of the bar. */
  private resetBarChrome(): void {
    this.variantMenuOpen.set(false);
    this.barberMenuOpen.set(false);
  }

  /**
   * Commit: replace whatever blocks this service, if anything, then add.
   *
   * The order matters and so does the guard — an earlier version removed the
   * blocking lines and THEN called an add that silently bailed on an
   * unchosen variant, destroying the user's existing booking and adding
   * nothing in its place.
   */
  protected confirm(): void {
    if (!this.canAdd()) return;
    const id = this.detailsId();
    if (id !== null && this.isBlocked(id)) {
      this.replaceBlockers();
      return;
    }
    this.addLine();
  }

  /**
   * Drop every line blocking the open service, then add it. One dispatch
   * each. Which lines block it is `ServiceConflictSystem.conflictingWith`'s
   * answer, by id — the same scope (this seat) `blockers` names.
   */
  protected replaceBlockers(): void {
    const candidate = this.detailsService();
    if (!candidate || !this.canAdd()) return;
    const blocking = new Set<ServiceId>(
      ServiceConflictSystem.conflictingWith(
        this.selectedServices(),
        candidate,
        this.catalog.services(),
      ),
    );
    if (blocking.size === 0) return;

    for (const line of this.linesOf(this.activeSeat())) {
      if (blocking.has(line.serviceId)) {
        this.store.removeLine(this.activeSeat().key, line.lineId);
      }
    }
    this.addLine();
  }

  protected addLine(): void {
    const serviceId = this.detailsId();
    if (serviceId === null || !this.canAdd()) return;

    const variantId = this.draftVariantId();
    // `null` is "anyone" — a barber pinned by name is a SPECIFIC preference.
    const barberId = this.draftBarberId();

    const seatKey = this.activeSeat().key;
    const editing = this.editingLineId();
    if (editing) {
      // Editing keeps the line's identity so the bag does not reorder under
      // the user while they are looking at it.
      this.store.setLineVariant(seatKey, editing, variantId);
      this.store.setLineBarber(seatKey, editing, barberId);
    } else {
      this.store.addLine(seatKey, {
        serviceId,
        variantId,
        barberId,
        // Searched wherever the flow's own shop says, never pinned per line.
        locationId: null,
      });
    }
    this.closeDetails();
  }

  // ── The bag ─────────────────────────────────────────────────────────

  protected readonly bagOpen = signal(false);

  /**
   * Reopen a bag line in the full sheet.
   *
   * The seat is scoped FIRST: `editLine` writes through the active seat, so
   * committing a guest's line while the scope still pointed at the booker
   * would move it between people. Closing the bag is part of the same move —
   * two sheets on top of each other is not an edit, it is a stack.
   */
  protected editFromBag(request: {
    seatKey: SeatKeyText;
    lineId: CartLineId;
  }): void {
    this.setActiveSeat(request.seatKey);
    this.editLine(request.lineId);
    this.bagOpen.set(false);
  }

  protected leaveBag(): void {
    this.bagOpen.set(false);
  }
}
