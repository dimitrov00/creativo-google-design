import {
  ChangeDetectionStrategy,
  ElementRef,
  Injector,
  afterNextRender,
  viewChild,
  Component,
  inject,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { take } from 'rxjs';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { BookingPolicyCall } from '@creativo/domains/team/components';
import { BookingPolicyEditSystem } from '@creativo/domains/team/systems';
import {
  SCHEDULING_READ_PORTS,
  TEAM_ADMIN_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiTextField } from '@creativo/ui/selection-and-input';

/** Capture the values reviewed on entry. The server compares that snapshot
 * in its transaction so another owner's edits cannot silently replace it.
 */
@Component({
  selector: 'lib-booking-policy-sheet',
  imports: [
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiModalSheet,
    UiSheetHeadline,
    UiNotice,
    UiSheetActionBar,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './booking-policy-sheet.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingPolicySheet {
  readonly dismissed = output<void>();
  private readonly injector = inject(Injector);
  private readonly summary =
    viewChild<ElementRef<HTMLElement>>('previewSummary');
  private readonly ports = inject(TEAM_ADMIN_PORTS);
  protected readonly policy = toSignal(
    inject(SCHEDULING_READ_PORTS).observePolicy().pipe(take(1)),
  );
  protected readonly limits = BookingPolicyEditSystem.LIMITS;
  protected readonly preview = signal<BookingPolicyCall | null>(null);
  protected readonly pending = signal(false);
  protected readonly saved = signal(false);
  protected readonly message = signal<string | null>(null);

  private readonly edits: {
    maxPartySize?: number;
    minLeadMinutes?: number;
    horizonMonths?: number;
    cancellationWindowHours?: number;
  } = {};

  protected changed(field: keyof typeof this.edits, event: Event): void {
    this.edits[field] = (event.target as HTMLInputElement).valueAsNumber;
    this.preview.set(null);
    this.message.set(null);
  }

  protected review(before: BookingPolicy): void {
    this.message.set(null);
    const next = BookingPolicyEditSystem.preview(before, {
      maxPartySize: this.edits.maxPartySize ?? before.maxPartySize,
      minLeadMinutes: this.edits.minLeadMinutes ?? before.minLeadMinutes,
      horizonMonths: this.edits.horizonMonths ?? before.horizonMonths,
      cancellationWindowHours:
        this.edits.cancellationWindowHours ?? before.cancellationWindowHours,
    });
    if (!next.ok) {
      this.message.set('admin.team.policy.invalid');
      return;
    }
    if (BookingPolicy.equals(before, next.value)) {
      this.message.set('admin.team.policy.unchanged');
      return;
    }
    this.preview.set(BookingPolicyCall.request(before, next.value));
    afterNextRender(() => this.summary()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async save(): Promise<void> {
    const request = this.preview();
    if (this.pending() || !request) return;
    this.pending.set(true);
    this.message.set(null);
    try {
      const result = await this.ports.setBookingPolicy(request);
      if (!result.ok) {
        this.message.set('admin.team.policy.failed');
      } else if (result.value.stale) {
        this.preview.set(null);
        this.message.set('admin.team.policy.stale');
      } else {
        this.saved.set(true);
      }
    } finally {
      this.pending.set(false);
    }
  }
}
