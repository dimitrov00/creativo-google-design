import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackDecision,
  FeedbackStatus,
} from '@creativo/domains/customers/components';
import type { FeedbackId } from '@creativo/domains/foundation/primitives';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { FEEDBACK_CALL_PORTS } from '@creativo/infrastructure/ports';
import {
  UiTextDirective,
  UiPaddingDirective,
  UiForegroundStyleDirective,
} from '@creativo/ui/foundations';
import {
  UiCard,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import { UiAvatar } from '@creativo/ui/content';
import { UiAlert, UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiTextField } from '@creativo/ui/selection-and-input';

/** Mounted per admin session. No private text enters the analytics report
 * or its cache. Only explicitly opening the inbox asks for the threads. */
@Component({
  selector: 'lib-feedback-inbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './feedback-inbox.html',
  imports: [
    UiAlert,
    UiNotice,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiStack,
    UiCard,
    UiSectionHeader,
    UiTextDirective,
    UiPaddingDirective,
    UiForegroundStyleDirective,
    UiTextField,
  ],
})
export class FeedbackInbox {
  private readonly injector = inject(Injector);
  private readonly catalog = inject(CatalogContentService);
  private readonly words = inject(CatalogWording);
  protected readonly decision = FeedbackDecision;
  protected readonly status = FeedbackStatus;
  protected readonly action = A;
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly release = signal(false);
  protected readonly panel = signal<FeedbackCall.Panel | null>(null);
  protected readonly focused = linkedSignal<FeedbackId | null>(() => {
    this.panel();
    return null;
  });
  protected readonly message = linkedSignal(() => {
    this.focused();
    return '';
  });
  protected readonly rows = computed(
    () =>
      this.panel()?.rows.map((row) => {
        const service = this.catalog.findAnyService(row.serviceId);
        const barber = this.catalog
          .barberVms()
          .find((b) => b.id === row.barberId);
        return {
          ...row,
          service: service ? this.words.text(service.name) : null,
          avatarSrc: barber?.avatarSrc ?? null,
          barber: barber ? this.words.text(barber.name) : null,
        };
      }) ?? [],
  );

  protected type(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement)
      this.message.set(event.target.value);
  }
  protected load(next = false): void {
    const last = next ? this.panel()?.rows.at(-1) : null;
    void this.run({
      feedbackAction: A.Inbox,
      afterId: last?.id ?? null,
      afterStamp: last?.updatedAtUtcMs ?? null,
    });
  }
  protected assign(feedbackAction: typeof A.Claim | typeof A.Release): void {
    void this.run({ feedbackAction });
  }
  protected confirmRelease(answer: string): void {
    this.release.set(false);
    if (answer === 'release') this.assign(A.Release);
  }

  protected review(row: FeedbackCall.Row, decision: FeedbackDecision): void {
    const text =
      decision === FeedbackDecision.Approve ? null : this.message().trim();
    void this.run({
      feedbackAction: A.Review,
      id: row.id,
      expected: row.updatedAtUtcMs,
      decision,
      text,
    });
  }
  protected close(): void {
    this.panel.set(null);
    this.release.set(false);
    this.failed.set(false);
  }
  private async run(cmd: FeedbackCall.Lead): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    this.release.set(false);
    const answer = await this.injector
      .get(FEEDBACK_CALL_PORTS)
      .visitFeedback(cmd);
    if (!answer.ok) {
      this.busy.set(false);
      this.panel.set(null);
      this.failed.set(true);
      return;
    }
    if (cmd.feedbackAction === A.Review || cmd.feedbackAction === A.Claim) {
      this.busy.set(false);
      this.load();
      return;
    }
    this.panel.set(answer.value);
    this.busy.set(false);
  }
}
