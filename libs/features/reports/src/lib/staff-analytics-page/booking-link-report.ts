import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import type { BookingLinkCall } from '@creativo/domains/analytics/components';
import { BOOKING_LINK_CALL_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiCard,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiNotice } from '@creativo/ui/presentation';
import { UiSkeleton } from '@creativo/ui/status';
import type { AnalyticsWords } from '../analytics.words';
import { bookingLinkReportVm } from '../booking-link-report.presenter';

/** Requested only in the admin's whole-shop view. A new range supersedes
 * the previous read and its answer. Never write these figures to the cache. */
@Component({
  selector: 'lib-booking-link-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './booking-link-report.html',
  imports: [
    UiButton,
    UiCard,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiPaddingDirective,
    UiSkeleton,
    UiStack,
    UiTextDirective,
  ],
})
export class BookingLinkReport {
  readonly period = input.required<BookingLinkCall.Period>();
  readonly words = input.required<AnalyticsWords>();
  private readonly calls = inject(BOOKING_LINK_CALL_PORTS);
  protected readonly report = resource({
    params: () => this.period(),
    loader: ({ params }) => this.calls.readBookingLinkReport(params),
  });
  protected readonly vm = computed(() => {
    const result = this.report.hasValue() ? this.report.value() : null;
    return result?.ok
      ? bookingLinkReportVm(result.value, this.period(), this.words())
      : null;
  });
}
