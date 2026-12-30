import { StaffVisitFaces, type StaffVisitFace } from './staff-visit-faces';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type {
  AppointmentId,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { READ_AS_SESSION_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiAlert } from '@creativo/ui/presentation';
import { StaffDayStore } from '../staff-day.store';
import { AgendaRow, type AgendaGroupVm } from './staff-day.vm';
import { transitionOf } from './transition-of';

type ReviewItem = {
  readonly appointmentId: AppointmentId;
  readonly seatId: SeatId;
  readonly client: string;
  readonly people: readonly StaffVisitFace[];
  readonly service: string;
  readonly barber: string;
  readonly time: string;
  readonly revision: number | null;
};

/** A desk decision for one service, even when two guests shared a barber.
 * A moved or edited visit invalidates the question while it is on screen. */
@Component({
  selector: 'lib-day-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './day-review.html',
  imports: [
    StaffVisitFaces,
    TranslocoDirective,
    UiDisclosureGroup,
    UiStack,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiAlert,
  ],
})
export class DayReview {
  readonly groups = input.required<readonly AgendaGroupVm[]>();
  readonly mayEdit = input.required<(key: string) => boolean>();
  protected readonly store = inject(StaffDayStore);
  private readonly session = inject(READ_AS_SESSION_PORTS, { optional: true });
  private readonly readAs = this.session
    ? toSignal(this.session.observeReadAs())
    : null;
  protected readonly status = BookingStatus;
  protected readonly selected = signal<ReviewItem | null>(null);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  protected readonly items = computed(() => {
    const items: ReviewItem[] = [];
    if (this.readAs?.() !== null) return items;
    for (const group of this.groups()) {
      for (const row of group.items) {
        if (row.agendaRow !== AgendaRow.Visit || !this.mayEdit()(row.id))
          continue;
        for (const leg of row.legs) {
          if (leg.reviewClient === undefined) continue;
          items.push({
            appointmentId: row.appointmentId,
            seatId: leg.seatId,
            client: leg.reviewClient,
            people: [
              {
                name: leg.reviewClient,
                src:
                  row.people.find((person) => person.id === leg.clientId)
                    ?.avatarSrc ?? null,
              },
              { name: row.barberName, src: row.barberAvatarSrc },
            ],
            service: leg.serviceLabel,
            barber: row.barberName,
            time: row.startLabel,
            revision: row.revision,
          });
        }
      }
    }
    return items;
  });

  protected readonly question = computed(() => {
    const item = this.selected();
    return (
      item &&
      this.items().find(
        (candidate) =>
          candidate.appointmentId === item.appointmentId &&
          candidate.seatId === item.seatId &&
          candidate.revision === item.revision &&
          candidate.time === item.time &&
          candidate.barber === item.barber &&
          candidate.client === item.client &&
          candidate.service === item.service,
      )
    );
  });

  protected async decide(answer: string): Promise<void> {
    const item = this.question();
    this.selected.set(null);
    if (!item || this.saving() || this.store.isPending(item.appointmentId))
      return;
    if (answer !== BookingStatus.Completed && answer !== BookingStatus.NoShow)
      return;
    this.saving.set(true);
    this.failed.set(false);
    try {
      const ok = await this.store.transition(
        transitionOf(item.appointmentId, answer, null, item.seatId),
      );
      this.failed.set(!ok);
    } finally {
      this.saving.set(false);
    }
  }
}
