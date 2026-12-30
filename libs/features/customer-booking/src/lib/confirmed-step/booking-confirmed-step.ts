import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Party } from '@creativo/domains/booking/components';
import { BookingCartSystem } from '@creativo/domains/booking/systems';
import { BookingPartyTimes } from '../booking-party-times';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiSpacer, UiStack } from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiRevealDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiRewardMoment } from '@creativo/ui/loyalty';
import { BookingFlowStore } from '../booking-flow.store';
import { formatBookingDay, formatBookingTime } from '../booking-wall-clock';

/**
 * The terminal step — it worked.
 *
 * ### Why this gets a moment
 * A booking is a small commitment a person made, and the shop's answer is
 * "yes, we've got you". Confirmation screens that read like a receipt waste
 * that. The check draws, the confetti fires once, and then the screen settles
 * into the two things the user actually needs next: what was booked, and the
 * way out.
 *
 * ### The draft is gone by the time this renders
 * `persist()` clears storage on the `confirmed` state, so a reload cannot
 * resurrect a wizard for an appointment that already exists. What is on screen
 * comes from the confirmation the machine carried across — including the
 * server's `appointmentId`, which is the only part the client did not know.
 */
@Component({
  selector: 'lib-booking-confirmed-step',
  imports: [
    RouterLink,
    TranslocoDirective,
    BookingPartyTimes,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiToolbar,
    UiRevealDirective,
    UiRewardMoment,
    UiSpacer,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-confirmed-step.html',
  styleUrl: './booking-confirmed-step.css',
  host: { 'data-testid': 'booking-confirmed-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingConfirmedStep {
  protected readonly catalog = inject(CatalogContentService);
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);

  /** "Monday, 3 August · 09:00" — the one line a person will re-read. */
  protected readonly whenLabel = computed(() => {
    const confirmation = this.store.confirmation();
    if (!confirmation) return '';
    const { localDate, startMinutes } = confirmation.selection;
    const locale = this.content.locale();
    return `${formatBookingDay(localDate, locale)} · ${formatBookingTime(
      localDate,
      startMinutes,
      locale,
    )}`;
  });

  protected readonly locationName = computed(() => {
    const confirmation = this.store.confirmation();
    if (!confirmation) return '';
    const shop = this.catalog
      .locations()
      .find((candidate) => candidate.id === confirmation.selection.locationId);
    return shop
      ? this.content.text(shop.name)
      : confirmation.selection.locationId;
  });

  protected readonly partyTimes = computed(() => {
    const confirmation = this.store.confirmation();
    if (!confirmation) return null;
    const guests = Party.guests(confirmation.party);
    if (!guests.length) return null;
    return {
      guests,
      day: confirmation.selection.localDate,
      layout: BookingCartSystem.partyAssignments(
        confirmation.cart,
        confirmation.selection.assignments,
      ),
    };
  });
}
