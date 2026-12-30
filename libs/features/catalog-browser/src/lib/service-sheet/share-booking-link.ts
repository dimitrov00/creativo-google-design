import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type {
  BarberId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { LinkHandoff, shareOrCopyLink } from '@creativo/infrastructure/browser';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiTextField } from '@creativo/ui/selection-and-input';

/** Rebuild from public catalogue ids. Never forward a draft, campaign,
 * identity, appointment, location, waitlist or selected time from the URL. */
export function bookingLinkPath(
  service: ServiceId | null,
  barber: BarberId | null,
): string {
  const query = new URLSearchParams();
  if (service !== null) query.set('service', service);
  if (barber !== null) query.set('barber', barber);
  return query.size ? '/book?' + query.toString() : '/book';
}

@Component({
  selector: 'cr-share-booking-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiButton,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  template: `
    <ui-stack *transloco="let t" uiSpacing="tight">
      <button
        type="button"
        uiButton
        uiButtonStyle="plain"
        [uiMultiline]="true"
        [uiLoading]="busy()"
        data-testid="share-booking-link"
        (click)="share(t('booking.link.message'))"
      >
        {{
          barberName()
            ? t('booking.link.sharePair', { name: barberName() })
            : t('booking.link.share')
        }}
      </button>
      <span
        role="status"
        uiText
        uiFont="footnote"
        data-testid="share-booking-status"
      >
        @if (answer()?.url === url()) {
          @if (answer()?.result === Handoff.Copied) {
            {{ t('booking.link.copied') }}
          }
          @if (answer()?.result === Handoff.Blocked) {
            {{ t('booking.link.manual') }}
          }
        }
      </span>
      @if (answer()?.url === url() && answer()?.result === Handoff.Blocked) {
        <input
          uiTextField
          readonly
          [value]="url()"
          [attr.aria-label]="t('booking.link.address')"
          data-testid="share-booking-address"
          (focus)="$any($event.target).select()"
        />
      }
    </ui-stack>
  `,
})
export class ShareBookingLink {
  readonly serviceId = input<ServiceId | null>(null);
  readonly barberId = input<BarberId | null>(null);
  readonly barberName = input<string | null>(null);
  protected readonly Handoff = LinkHandoff;
  protected readonly busy = signal(false);
  protected readonly answer = signal<{
    url: string;
    result: LinkHandoff;
  } | null>(null);
  protected readonly url = computed(
    () =>
      new URL(
        bookingLinkPath(this.serviceId(), this.barberId()),
        window.location.origin,
      ).href,
  );

  protected async share(text: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.answer.set(null);
    const url = this.url();
    try {
      this.answer.set({ url, result: await shareOrCopyLink({ text, url }) });
    } finally {
      this.busy.set(false);
    }
  }
}
