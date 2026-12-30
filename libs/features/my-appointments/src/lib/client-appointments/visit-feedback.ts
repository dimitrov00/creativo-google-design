import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackStatus,
} from '@creativo/domains/customers/components';
import { VisitFeedbackSystem } from '@creativo/domains/customers/systems';
import type { SeatId } from '@creativo/domains/foundation/primitives';
import { Principal } from '@creativo/domains/identity/components';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { AccountStateService } from '@creativo/features/session';
import { FEEDBACK_CALL_PORTS } from '@creativo/infrastructure/ports';
import {
  UiIcon,
  UiTextDirective,
  UiForegroundStyleDirective,
} from '@creativo/ui/foundations';
import { UiAvatar } from '@creativo/ui/content';
import { UiAlert } from '@creativo/ui/presentation';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiSegmentedControl,
  UiTextField,
} from '@creativo/ui/selection-and-input';

@Component({
  selector: 'lib-visit-feedback',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visit-feedback.html',
  imports: [
    TranslocoDirective,
    UiAlert,
    UiAvatar,
    UiDisclosureGroup,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiButton,
    UiStack,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiSegmentedControl,
    UiTextField,
  ],
})
export class VisitFeedbackForm {
  readonly visit = input.required<Appointment>();
  private readonly principal = inject(AccountStateService).principal;
  private readonly calls = inject(FEEDBACK_CALL_PORTS);
  private readonly catalog = inject(CatalogContentService);
  private readonly words = inject(CatalogWording);
  protected readonly status = FeedbackStatus;
  protected readonly action = A;
  protected readonly scores = FeedbackCall.SCORES.map((score) => ({
    id: String(score),
    label: String(score),
    testId: 'feedback-score-' + score,
  }));
  private readonly context = computed(
    () => {
      const p = this.principal();
      const visit = this.visit();
      return Principal.isActive(p)
        ? {
            userId: p.userId,
            appointmentId: visit.id,
            revision: visit.revision,
          }
        : undefined;
    },
    {
      equal: (a, b) =>
        a?.userId === b?.userId &&
        a?.appointmentId === b?.appointmentId &&
        a?.revision === b?.revision,
    },
  );
  protected readonly seats = computed(() =>
    VisitFeedbackSystem.choices(
      this.visit(),
      this.context()?.userId ?? null,
    ).map((seat, index, seats) => {
      const providers = this.visit().barberIds;
      const inVisitFacts =
        providers.length === 1 && providers[0] === seat.barberId;
      const service = this.catalog.findAnyService(seat.serviceId);
      const barber = this.catalog
        .barberVms()
        .find((b) => b.id === seat.barberId);
      return {
        id: seat.seatId,
        firstForBarber:
          !inVisitFacts &&
          seats.findIndex((other) => other.barberId === seat.barberId) ===
            index,
        showBarber:
          !inVisitFacts && seats[index - 1]?.barberId !== seat.barberId,
        service: service ? this.words.text(service.name) : null,
        barberAvatarSrc: barber?.avatarSrc ?? null,
        barber: barber ? this.words.text(barber.name) : null,
      };
    }),
  );
  // A corrected no-show gets no invitation. If there was an earlier
  // submission its author retains a way to delete it.
  protected readonly open = linkedSignal(() => {
    this.context();
    return false;
  });
  protected readonly view = resource({
    params: () =>
      this.open() || this.seats().length === 0 ? this.context() : undefined,
    loader: ({ params }) =>
      this.calls.visitFeedback({
        feedbackAction: A.View,
        appointmentId: params.appointmentId,
      }),
  });
  protected readonly panel = linkedSignal(() => {
    const answer = this.view.hasValue() ? this.view.value() : null;
    return answer?.ok ? answer.value : null;
  });
  protected readonly saved = computed(() => this.panel()?.rows[0] ?? null);
  protected readonly choice = linkedSignal<SeatId | null>(() =>
    this.initialSeat(),
  );
  protected readonly selected = computed(() =>
    this.seats().find((s) => s.id === this.choice()),
  );
  protected readonly score = linkedSignal<FeedbackCall.Score | null>(
    () => this.saved()?.rating ?? null,
  );
  protected readonly scoreId = computed(() =>
    this.score() ? String(this.score()) : null,
  );
  protected readonly message = linkedSignal(() => this.saved()?.message ?? '');
  protected readonly editing = linkedSignal(() => !this.saved());
  protected readonly busy = linkedSignal(() => {
    this.context();
    return false;
  });
  protected readonly failed = linkedSignal(() => {
    this.context();
    return false;
  });
  protected readonly deleting = linkedSignal(() => {
    this.saved();
    return false;
  });

  protected pick(raw: string): void {
    const score = Number(raw);
    if (FeedbackCall.rating(score)) this.score.set(score);
  }
  protected type(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement)
      this.message.set(event.target.value);
  }
  private initialSeat(): SeatId | null {
    const seats = this.seats();
    return seats.length === 1
      ? (seats[0]?.id ?? null)
      : (this.saved()?.seatId ?? null);
  }

  protected edit(enabled: boolean): void {
    const row = this.saved();
    this.editing.set(enabled);
    this.deleting.set(false);
    this.choice.set(this.initialSeat());
    this.score.set(row?.rating ?? null);
    this.message.set(row?.message ?? '');
  }
  protected save(): void {
    const recipient = this.panel()?.recipient;
    const seat = this.selected();
    const rating = this.score();
    if (!recipient || !seat || !rating) return;
    void this.submit({
      feedbackAction: A.Save,
      appointmentId: this.visit().id,
      visitRevision: this.visit().revision,
      seatId: seat.id,
      recipient,
      expected: this.saved()?.updatedAtUtcMs ?? null,
      rating,
      message: this.message().trim() || null,
    });
  }
  protected update(
    feedbackAction: typeof A.Request | typeof A.Hide | typeof A.Delete,
  ): void {
    const row = this.saved();
    if (row)
      void this.submit({
        feedbackAction,
        appointmentId: this.visit().id,
        expected: row.updatedAtUtcMs,
      });
  }
  protected confirmDelete(answer: string): void {
    this.deleting.set(false);
    if (answer === 'delete') this.update(A.Delete);
  }

  protected reload(): void {
    this.failed.set(false);
    this.view.reload();
  }
  private async submit(cmd: FeedbackCall.Client): Promise<void> {
    const context = this.context();
    if (this.busy() || !context) return;
    this.busy.set(true);
    this.failed.set(false);
    const answer = await this.calls.visitFeedback(cmd);
    if (context !== this.context()) return;
    this.busy.set(false);
    if (!answer.ok) {
      this.failed.set(true);
      return;
    }
    this.panel.set(answer.value);
    this.deleting.set(false);
    this.editing.set(!answer.value.rows.length);
    if (cmd.feedbackAction === A.Delete) this.open.set(false);
  }
}
