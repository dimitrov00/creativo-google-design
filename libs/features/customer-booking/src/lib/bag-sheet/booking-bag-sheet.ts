import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { Service } from '@creativo/domains/catalog/entities';
import type {
  BarberId,
  CartLineId,
  SeatKeyText,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import {
  BookingCart,
  type CartLine,
} from '@creativo/domains/booking/components';
import {
  CatalogPricingSystem,
  type TermsSpan,
  TermsSpanSystem,
} from '@creativo/domains/catalog/systems';
import {
  CatalogContentService,
  CatalogWording,
  type ServiceVm,
} from '@creativo/features/catalog-browser';
import { UiButton, UiMenuTrigger } from '@creativo/ui/menus-and-actions';
import { UiAsyncImage, UiAvatar } from '@creativo/ui/content';
import {
  UiChoiceMenu,
  type UiChoiceOption,
} from '@creativo/ui/selection-and-input';
import {
  UiModalSheet,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { BookingFlowStore } from '../booking-flow.store';
import type { SeatScopeVm } from '../seat-scope.vm';

/**
 * What a line costs and how long it takes — as a SPAN, always.
 *
 * "Anyone" is not a missing answer waiting to be filled in; it is an answer
 * that leaves the price open, because whoever is free decides it and they
 * charge their own rates. A bag that quoted one number there would name a
 * price the booking may not cost (the same reasoning the add-to-bag CTA
 * already applies — owner ruling 2026-07-31). A pinned barber collapses the
 * span to a point, and every label below prints a single value when it does.
 */

/**
 * Which pull-down a row carries — the ONLY source of these strings, named
 * after the field it types (`bagSelect`): the same block renders both, and a
 * pick ends in the cart write its select names.
 */
export const BagSelect = {
  Variant: 'VARIANT',
  Barber: 'BARBER',
} as const;
export type BagSelect = (typeof BagSelect)[keyof typeof BagSelect];

/**
 * The lowercase word each select's test ids spell (`booking-bag-variant-…`,
 * `booking-bag-barber-…`) — the DOM contract the e2e suite reads (4A-10).
 */
const BAG_SELECT_WORDS = {
  [BagSelect.Variant]: 'variant',
  [BagSelect.Barber]: 'barber',
} as const satisfies Record<BagSelect, string>;

/** What every option on a line's menu shows, whichever select it is on. */
interface BagOptionFace {
  readonly key: string;
  readonly name: string;
  readonly avatarSrc: string | null;
  /** Terms on THIS option — "45 мин · 28,00 €". */
  readonly terms: string;
  readonly selected: boolean;
}

/**
 * One option on a line's variant or performer menu, told apart by the select
 * it belongs to (`bagSelect`): a variant always carries the catalogue's
 * variant id; a performer carries the barber's, `null` being "anyone".
 */
type BagOptionVm = BagOptionFace &
  (
    | {
        readonly bagSelect: typeof BagSelect.Variant;
        readonly id: ServiceVariantId;
      }
    | {
        readonly bagSelect: typeof BagSelect.Barber;
        readonly id: BarberId | null;
      }
  );

/** A pull-down on the row: what it currently says, and what it could say. */
interface BagSelectVm {
  /** Menu identity — `<line>:variant` / `<line>:barber`. */
  readonly key: string;
  /** Which cart write a pick performs — the template renders both the same. */
  readonly bagSelect: BagSelect;
  readonly label: string;
  readonly ariaLabel: string;
  /** The trigger's name: what the choice is of, then its value. */
  readonly triggerName: string;
  /** A portrait when a person is pinned; the silhouette stands for "anyone". */
  readonly avatarSrc: string | null;
  readonly showsFace: boolean;
  readonly options: readonly BagOptionVm[];
  /** The same options as `ui-choice-menu` draws them, in the same order. */
  readonly choices: readonly UiChoiceOption[];
}

/** One thing in the bag, described down to what it will actually cost. */
interface BagLineVm {
  readonly key: string;
  readonly id: CartLineId;
  readonly name: string;
  readonly coverSrc: string | null;
  readonly durationLabel: string;
  readonly priceLabel: string;
  /** Absent when the service declares no variants — an empty select is noise. */
  readonly variant: BagSelectVm | null;
  readonly performer: BagSelectVm;
  /**
   * An add-on — styling, a face massage: a line of its own with its own
   * remove, but no performer pull-down (its barber is the service's it
   * follows, and moves with it) and no way into the service sheet (an
   * add-on is never booked from there).
   */
  readonly addOn: boolean;
  readonly editLabel: string;
  readonly removeLabel: string;
}

/** One person's shelf of the bag. */
interface BagGroupVm {
  readonly seat: SeatScopeVm;
  readonly lines: readonly BagLineVm[];
  /** What this person alone comes to; `null` if their prices can't be summed. */
  readonly subtotalLabel: string | null;
}

/**
 * The bag — what is being bought, for whom, by whom, and what it comes to.
 *
 * ### Why this is a shop's bag and not a list of names
 * The bag is the only screen between "I picked things" and "I am committing to
 * a time", and the previous one answered exactly one of the four questions a
 * person actually has there: it said WHAT, in one line of text, and left who,
 * how long and how much to be discovered two steps later at the summary. A
 * price first seen at the summary is a price that arrives too late to change
 * anything — which is the definition of a surprise, and the one thing a bag
 * exists to prevent.
 *
 * Nothing here is new data: it is the same `Service.termsFor(barber, variant)`
 * resolution the review step quotes and the server re-runs, moved to the first
 * screen that could have shown it.
 *
 * ### Editing in place, at two depths
 * The name is the way into the full sheet (story, gallery, conflicts) — the
 * decision that needs room. The two answers that DON'T need room are the two
 * the sheet asks for anyway, so they are pull-downs on the row itself: which
 * variant, and who. Each option states its own terms, because a picker whose
 * options don't say what they cost is a picker you have to press to read.
 *
 * ### One person, one shelf
 * A party's bag is grouped by seat with the person's face and their own
 * subtotal above their run — never a flat list with a name repeated down the
 * side, which is how you end up buying a beard trim for the wrong guest. The
 * heading disappears entirely for a party of one.
 *
 * ### It closes itself
 * Removing the last line empties the bag, and an empty bag is not a screen —
 * it is the absence of one. The sheet dismisses rather than presenting an
 * empty state nobody asked to see (the trigger behind it is already disabled
 * at zero, so there is no way back in to be stranded).
 */
@Component({
  selector: 'lib-booking-bag-sheet',
  imports: [
    NgTemplateOutlet,
    TranslocoDirective,
    UiAsyncImage,
    UiAvatar,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiChoiceMenu,
    UiListGroup,
    UiListRow,
    UiMenuTrigger,
    UiModalSheet,
    UiSheetActionBar,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-bag-sheet.html',
  // Second stylesheet is the SHARED select recipe the service sheet renders
  // from — the bag's pull-downs are the same control, so they are the same
  // stylesheet rather than a second one that looks like it today.
  styleUrls: ['./booking-bag-sheet.css', '../chrome/booking-select.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: the sheet names its own host by its tag
  // (`lib-booking-bag-sheet { display: contents }`), which no scoped
  // selector reaches. Every selector in the stylesheet stays
  // `.bag`-prefixed for it.
  encapsulation: ViewEncapsulation.None,
})
export class BookingBagSheet {
  private readonly transloco = inject(TranslocoService);
  private readonly catalog = inject(CatalogContentService);
  private readonly content = inject(CatalogWording);
  private readonly store = inject(BookingFlowStore);

  /** The party, in scope order — the same people the catalog step scopes by. */
  readonly seats = input.required<readonly SeatScopeVm[]>();

  /**
   * What the forward move says, decided by the step that owns the flow.
   *
   * Passed in rather than re-derived: with a party the label hands over to the
   * next person with an empty bag BY NAME, and a bag that computed its own
   * "Continue" would disagree with the button behind it.
   */
  readonly forwardLabel = input.required<string>();

  /**
   * Whether that move is available — passed in for the same reason the label
   * is. The bag can be full and the party still short a person, and a bar
   * that decided this from its own total would offer a way forward the step
   * behind it refuses.
   */
  readonly forwardBlocked = input.required<boolean>();

  /** Open this line in the full sheet, for the person who holds it. */
  readonly editLine = output<{ seatKey: SeatKeyText; lineId: CartLineId }>();
  readonly dismissed = output<void>();
  readonly proceed = output<void>();

  /** Which pull-down is down — at most one on the whole sheet, by select key. */
  protected readonly openMenu = signal<string | null>(null);

  /** The template's name for the performer select. */
  protected readonly BagSelect = BagSelect;

  /** A select's word in its test ids — `variant`, `barber`. */
  protected selectWord(select: BagSelectVm): string {
    return BAG_SELECT_WORDS[select.bagSelect];
  }

  protected readonly multiPerson = computed(() => this.seats().length > 1);

  protected readonly groups = computed<readonly BagGroupVm[]>(() => {
    const cart = this.store.cart();
    if (!cart) return [];
    return this.seats()
      .map((seat) => {
        const described = BookingCart.linesFor(cart, seat.key).flatMap((line) =>
          this.describe(line),
        );
        return {
          seat,
          lines: described.map((entry) => entry.vm),
          subtotalLabel: this.priceLabel(
            TermsSpanSystem.sum(described.map((entry) => entry.span)),
          ),
        };
      })
      .filter((group) => group.lines.length > 0);
  });

  /** Every priced line in the bag, flattened — the bar's two numbers. */
  private readonly wholeBag = computed(() => {
    const cart = this.store.cart();
    if (!cart) return [];
    return this.seats().flatMap((seat) =>
      BookingCart.linesFor(cart, seat.key).flatMap((line) =>
        this.describe(line),
      ),
    );
  });

  protected readonly totalLabel = computed(() =>
    this.priceLabel(
      TermsSpanSystem.sum(this.wholeBag().map((entry) => entry.span)),
    ),
  );

  /**
   * "Общо · 55 – 80 мин" — the label the amount hangs under.
   *
   * The duration rides HERE rather than getting a column of its own: chair
   * time is what the total is a price FOR, and a bar with two numbers side by
   * side makes you work out which one is the money. It spans for the same
   * reason the price does — an unpinned barber decides how long it takes too.
   */
  protected readonly summaryLabel = computed(() => {
    const span = TermsSpanSystem.sum(
      this.wholeBag().map((entry) => entry.span),
    );
    const total = this.transloco.translate('booking.bag.total');
    return span
      ? `${total} · ${this.content.durationRange(span.minMinutes, span.maxMinutes)}`
      : total;
  });

  protected edit(seat: SeatScopeVm, line: BagLineVm): void {
    this.openMenu.set(null);
    this.editLine.emit({ seatKey: seat.key, lineId: line.id });
  }

  protected remove(seat: SeatScopeVm, line: BagLineVm): void {
    this.openMenu.set(null);
    this.store.removeLine(seat.key, line.id);
    // The bag is now empty and an empty bag is not a screen. Reading the count
    // straight after the dispatch is sound: the store sets a signal, so the
    // derived count is already the post-removal one here.
    if (this.store.lineCount() === 0) this.dismissed.emit();
  }

  protected toggleMenu(key: string): void {
    this.openMenu.set(this.openMenu() === key ? null : key);
  }

  /** A menu says it closed (a pick, Escape, a press outside): if it is the
   *  open one, none is. Its opening is the trigger's own doing. */
  protected menuPresented(key: string, presented: boolean): void {
    if (!presented && this.openMenu() === key) this.openMenu.set(null);
  }

  /** The menu answers with an option's key; the option says which write. */
  protected pickChoice(
    seat: SeatScopeVm,
    line: BagLineVm,
    select: BagSelectVm,
    key: string,
  ): void {
    const option = select.options.find((entry) => entry.key === key);
    if (option !== undefined) this.pick(seat, line, option);
  }

  /**
   * A select's options as menu rows: the name, its terms on a second line so
   * the choice is priced before it is made, and for a performer a face —
   * "anyone" is an answer like any other and takes a face-shaped mark too.
   */
  private choices(
    lineKey: string,
    options: readonly BagOptionVm[],
  ): readonly UiChoiceOption[] {
    return options.map((option): UiChoiceOption => {
      const row = {
        id: option.key,
        label: option.name,
        description: option.terms,
        selected: option.selected,
        testId: `booking-bag-${BAG_SELECT_WORDS[option.bagSelect]}-option-${lineKey}-${option.key}`,
      };
      if (option.bagSelect === BagSelect.Variant) return row;
      return option.id === null
        ? { ...row, avatarSrc: null, icon: 'booking.anyBarber' }
        : { ...row, avatarSrc: option.avatarSrc };
    });
  }

  /**
   * Commit a pick.
   *
   * One entry point for both pull-downs so the template renders them from the
   * same block — they differ only in which cart write they end in, and a
   * second copy of the trigger/menu markup to express that would be a copy.
   */
  protected pick(
    seat: SeatScopeVm,
    line: BagLineVm,
    option: BagOptionVm,
  ): void {
    this.openMenu.set(null);
    if (option.bagSelect === BagSelect.Variant) {
      this.store.setLineVariant(seat.key, line.id, option.id);
      return;
    }
    // "Anyone" is `null`; a named performer is a SPECIFIC preference.
    this.store.setLineBarber(seat.key, line.id, option.id);
  }

  /** A picker's name: what the choice is of, then its value (≙ a `Picker`'s label and value). */
  private pickerName(label: string, value: string): string {
    return this.transloco.translate('booking.configure.pickerName', {
      label,
      value,
    });
  }

  // ── Terms ───────────────────────────────────────────────────────────

  /** "28,00 €", or "13,00 € – 15,50 €" when the barber is still open. */
  private priceLabel(span: TermsSpan | null): string | null {
    if (!span) return null;
    const bounds = TermsSpanSystem.priceBounds(span);
    const low = this.content.price(bounds.min);
    if (TermsSpanSystem.isPricePoint(span)) return low;
    return `${low} – ${this.content.price(bounds.max)}`;
  }

  /** A menu option's one-line terms — "45 мин · 28,00 €". */
  private termsLabel(span: TermsSpan): string {
    return `${this.content.durationRange(
      span.minMinutes,
      span.maxMinutes,
    )} · ${this.priceLabel(span)}`;
  }

  // ── Describing a line ───────────────────────────────────────────────

  /**
   * One cart line, priced.
   *
   * Returns an array so an unknown service (a catalog that moved under a
   * restored draft) drops the row instead of rendering a line with an id where
   * its name should be — `flatMap` over `[]` is the whole guard.
   */
  private describe(
    line: CartLine,
  ): readonly { vm: BagLineVm; span: TermsSpan }[] {
    // Keep an incompatible carried line removable after a change of shop.
    const service =
      this.store.services().find((entry) => entry.id === line.serviceId) ??
      this.catalog.findService(line.serviceId);
    if (!service) return [];
    const vm = this.catalog.toServiceVm(service);

    const barberId = line.barberId;
    const variantId = line.variantId;
    const span = TermsSpanSystem.spanFor(service, variantId, barberId);

    const name = this.content.text(vm.name);
    const key = line.lineId;

    return [
      {
        vm: {
          key,
          id: line.lineId,
          name,
          coverSrc: vm.coverSrc ?? null,
          durationLabel: this.content.durationRange(
            span.minMinutes,
            span.maxMinutes,
          ),
          priceLabel: this.priceLabel(span) ?? '',
          variant: this.variantSelect(service, vm, key, variantId, barberId),
          performer: this.performerSelect(service, key, variantId, barberId),
          addOn: service.upsellOnly,
          editLabel: this.transloco.translate('booking.bag.edit', {
            service: name,
          }),
          removeLabel: this.transloco.translate('booking.bag.remove', {
            service: name,
          }),
        },
        span,
      },
    ];
  }

  /** Which variant — absent for a service that declares none. */
  private variantSelect(
    service: Service,
    vm: ServiceVm,
    lineKey: string,
    variantId: ServiceVariantId | null,
    barberId: BarberId | null,
  ): BagSelectVm | null {
    if (vm.variants.length === 0) return null;
    const chosen = vm.variants.find((candidate) => candidate.id === variantId);
    const options = vm.variants.map((variant): BagOptionVm => ({
      bagSelect: BagSelect.Variant,
      key: variant.id,
      id: variant.id,
      name: this.content.text(variant.name),
      avatarSrc: null,
      // Priced on the CURRENT performer answer, so switching variant shows
      // what it would cost the way this line is actually set up.
      terms: this.termsLabel(
        TermsSpanSystem.spanFor(service, variant.id, barberId),
      ),
      selected: variant.id === variantId,
    }));
    const label = chosen
      ? this.content.text(chosen.name)
      : this.transloco.translate('booking.configure.variantPick');
    const ariaLabel = this.transloco.translate('booking.configure.variant');
    return {
      key: `${lineKey}:variant`,
      bagSelect: BagSelect.Variant,
      label,
      ariaLabel,
      triggerName: this.pickerName(ariaLabel, label),
      avatarSrc: null,
      showsFace: false,
      options,
      choices: this.choices(lineKey, options),
    };
  }

  /**
   * Who does it — "anyone" first, then the named performers cheapest-first on
   * the terms actually shown, since a list that claims cheapest-first has to
   * be one (`CatalogPricingSystem.performersByPrice`); which of them are on
   * the active list is the catalogue's answer.
   */
  private performerSelect(
    service: Service,
    lineKey: string,
    variantId: ServiceVariantId | null,
    barberId: BarberId | null,
  ): BagSelectVm {
    const barber = barberId
      ? this.catalog.barberVms().find((candidate) => candidate.id === barberId)
      : undefined;

    const anyone: BagOptionVm = {
      bagSelect: BagSelect.Barber,
      key: 'any',
      id: null,
      name: this.transloco.translate('booking.configure.anyBarber'),
      avatarSrc: null,
      terms: this.termsLabel(TermsSpanSystem.spanFor(service, variantId, null)),
      selected: barberId === null,
    };

    const barbers = this.catalog.barberVms();
    const named = CatalogPricingSystem.performersByPrice(service, variantId)
      .flatMap((performer) => {
        const candidate = barbers.find(
          (entry) => entry.id === performer.barberId,
        );
        if (!candidate) return [];
        return [
          {
            barber: candidate,
            span: TermsSpanSystem.spanFor(
              service,
              variantId,
              performer.barberId,
            ),
          },
        ];
      })
      .map((entry): BagOptionVm => ({
        bagSelect: BagSelect.Barber,
        key: entry.barber.id,
        id: entry.barber.id,
        name: this.content.text(entry.barber.name),
        avatarSrc: entry.barber.avatarSrc || null,
        terms: this.termsLabel(entry.span),
        selected: barberId === entry.barber.id,
      }));

    const options = [anyone, ...named];
    const label = barber
      ? this.content.text(barber.name)
      : this.transloco.translate('booking.configure.anyBarber');
    const ariaLabel = this.transloco.translate('booking.configure.barber');
    return {
      key: `${lineKey}:barber`,
      bagSelect: BagSelect.Barber,
      label,
      ariaLabel,
      triggerName: this.pickerName(ariaLabel, label),
      avatarSrc: barber?.avatarSrc || null,
      showsFace: barber !== undefined,
      options,
      choices: this.choices(lineKey, options),
    };
  }
}
