import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { SeatKeyText } from '@creativo/domains/foundation/primitives';
import { BookingCart } from '@creativo/domains/booking/components';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  type AddOnOffer,
  CartAddOnSystem,
} from '@creativo/domains/booking/systems';
import {
  type TermsSpan,
  TermsSpanSystem,
} from '@creativo/domains/catalog/systems';
import {
  CatalogContentService,
  CatalogWording,
  ServiceCardComponent,
} from '@creativo/features/shared/catalog';
import { UiButton } from '@creativo/ui/button';
import { UiAvatar } from '@creativo/ui/controls';
import { UiGrid, UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiPageActions, UiSectionHeader } from '@creativo/ui/patterns';
import { SessionIdentityService } from '@creativo/features/shared/shell';
import { BookingFlowStore } from '../booking-flow.store';
import {
  BOOKER_SEAT,
  bookerLabelOf,
  personLabelOf,
} from '../booking-people.words';
import { BookingStepTitle } from '../chrome/booking-chrome.service';
import { BookingStepLayout } from '../step-layout/booking-step-layout';

/** One add-on as its card: the offer it toggles, and its words. */
interface AddOnCardVm {
  readonly key: string;
  readonly offer: AddOnOffer<Service>;
  readonly name: string;
  /** «10 мин · 8,00 €» — on the barber answer of the service it joins. */
  readonly meta: string;
  readonly coverSrc: string | null;
  readonly ticked: boolean;
}

/** One person's add-ons, headed by who they are once the bag holds more than one. */
interface AddOnPersonVm {
  readonly key: SeatKeyText;
  readonly label: string;
  readonly monogramName: string;
  readonly avatarSrc: string | null;
  readonly cards: readonly AddOnCardVm[];
}

/**
 * THE ADD-ONS STEP (owner, 2026-12-18: "a separate screen / step after
 * choosing the services") — the extras the bag's services offer, styling or
 * a face massage, each a cover card that ticks. It stands only when there is
 * something to offer (`BookingFlowSystem` walks past it otherwise).
 *
 * A ticked add-on joins the last of its person's services that offers it,
 * right after it, on that service's barber (`CartAddOnSystem.stepOffer`,
 * `togglePlan`). With more than one person in the bag, each person's
 * add-ons stand under their face and name — the bag's own heading — so a
 * massage cannot land on the wrong guest.
 *
 * The dock holds what the bag comes to now, and the way on: «Пропусни»
 * while nothing is ticked, «Напред» once something is (the same move).
 */
@Component({
  selector: 'lib-booking-add-ons-step',
  imports: [
    BookingStepLayout,
    BookingStepTitle,
    ServiceCardComponent,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiForegroundStyleDirective,
    UiGrid,
    UiPageActions,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-add-ons-step.html',
  styleUrl: './booking-add-ons-step.css',
  host: { 'data-testid': 'booking-add-ons-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingAddOnsStep {
  protected readonly store = inject(BookingFlowStore);
  private readonly catalog = inject(CatalogContentService);
  private readonly content = inject(CatalogWording);
  private readonly transloco = inject(TranslocoService);
  private readonly identity = inject(SessionIdentityService);

  /** The offer, person by person in the bag's order. */
  protected readonly people = computed<readonly AddOnPersonVm[]>(() => {
    const people: AddOnPersonVm[] = [];
    for (const offer of this.store.addOnOffer()) {
      const card = this.cardOf(offer);
      const last = people.at(-1);
      if (last?.key === offer.seatKey) {
        people[people.length - 1] = { ...last, cards: [...last.cards, card] };
      } else {
        people.push({ ...this.personOf(offer.seatKey), cards: [card] });
      }
    }
    return people;
  });

  /** Whether the bag holds services for more than one person — only then is each named. */
  protected readonly multiPerson = computed(() => {
    const cart = this.store.cart();
    return (
      cart !== null &&
      cart.cartSeats.filter((seat) => seat.lines.length > 0).length > 1
    );
  });

  /** Whether anything is ticked — the way on reads «Напред» then, «Пропусни» before. */
  protected readonly anyTicked = computed(() =>
    this.store.addOnOffer().some((offer) => offer.held !== null),
  );

  /** Every line in the bag, priced — the dock's two numbers. */
  private readonly bagSpan = computed<TermsSpan | null>(() => {
    const cart = this.store.cart();
    if (cart === null) return null;
    const spans: TermsSpan[] = [];
    for (const seat of cart.cartSeats) {
      for (const line of BookingCart.linesFor(cart, seat.seatKey)) {
        const service = this.catalog.findService(line.serviceId);
        if (!service) continue;
        spans.push(
          TermsSpanSystem.spanFor(service, line.variantId, line.barberId),
        );
      }
    }
    return TermsSpanSystem.sum(spans);
  });

  /** «Общо · 40 мин» over the dock's total, as the bag words it. */
  protected readonly summaryLabel = computed(() => {
    const span = this.bagSpan();
    const total = this.transloco.translate('booking.bag.total');
    return span
      ? `${total} · ${this.content.durationRange(span.minMinutes, span.maxMinutes)}`
      : total;
  });

  protected readonly totalLabel = computed(() =>
    this.priceLabel(this.bagSpan()),
  );

  protected toggle(card: AddOnCardVm): void {
    this.store.toggleAddOn(card.offer);
  }

  protected advance(): void {
    this.store.next();
  }

  private cardOf(offer: AddOnOffer<Service>): AddOnCardVm {
    const vm = this.catalog.toServiceVm(offer.addOn);
    const barberId = offer.host.barberId;
    const line = offer.held ?? CartAddOnSystem.lineFor(offer.addOn, barberId);
    const span = TermsSpanSystem.spanFor(offer.addOn, line.variantId, barberId);
    return {
      key: `${offer.seatKey}:${offer.addOn.id}`,
      offer,
      name: this.content.text(vm.name),
      meta: `${this.content.durationRange(span.minMinutes, span.maxMinutes)} · ${this.priceLabel(span) ?? ''}`,
      coverSrc: vm.coverSrc ?? null,
      ticked: offer.held !== null,
    };
  }

  /** Who a seat is, as the bag heads them: the booker by name, else «Ти»; a guest by label. */
  private personOf(key: SeatKeyText): Omit<AddOnPersonVm, 'cards'> {
    const known = this.identity.displayName();
    const label = personLabelOf(
      key,
      this.store.guests(),
      bookerLabelOf(known, this.transloco.translate('booking.party.you')),
    );
    const booker = key === BOOKER_SEAT;
    return {
      key,
      label,
      monogramName: booker ? known : label,
      avatarSrc: booker ? this.identity.avatarUrl() : null,
    };
  }

  /** One number for a price point, both ends for a span («13,00 € – 15,00 €»). */
  private priceLabel(span: TermsSpan | null): string | null {
    if (!span) return null;
    const bounds = TermsSpanSystem.priceBounds(span);
    const low = this.content.price(bounds.min);
    if (TermsSpanSystem.isPricePoint(span)) return low;
    return `${low} – ${this.content.price(bounds.max)}`;
  }
}
