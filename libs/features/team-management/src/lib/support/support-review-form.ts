import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type SupportProposal,
  SupportReviewSystem,
} from '@creativo/domains/governance/systems';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import {
  UiForegroundStyleDirective,
  UiIcon,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiCheckList, UiTextField } from '@creativo/ui/selection-and-input';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { TeamWording } from '../team-wording.service';
import { supportReviewLines } from './support-review.presenter';

@Component({
  selector: 'lib-support-review-form',
  imports: [
    TranslocoDirective,
    UiButton,
    UiIcon,
    UiListGroup,
    UiForegroundStyleDirective,
    UiModalSheet,
    UiNotice,
    UiSheetActionBar,
    UiSheetHeadline,
    UiListRow,
    UiStack,
    UiCheckList,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './support-review-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportReviewForm {
  protected readonly open = signal(false);
  protected readonly closing = signal(false);

  protected close(): void {
    this.open.set(false);
    this.closing.set(false);
    this.clear();
  }

  readonly proposal = input.required<SupportProposal>();
  private readonly wording = inject(TeamWording);
  private readonly i18n = inject(TranslocoService);
  protected readonly prefix = 'admin.support.review.';
  protected readonly maxMinutes = SupportReviewSystem.maxMinutes;
  protected readonly incidents = signal('');
  protected readonly recovered = signal('');
  protected readonly minutes = signal('');
  // A change to either count always drops the prior attestation.
  protected readonly observed = linkedSignal({
    source: () => [this.incidents(), this.recovered()],
    computation: () => false,
  });
  private readonly review = computed(() =>
    SupportReviewSystem.review({
      supportProposal: this.proposal(),
      incidents: this.incidents(),
      recovered: this.recovered(),
      minutes: this.minutes(),
      observed: this.observed(),
    }),
  );
  protected readonly preview = computed(() => {
    const review = this.review();
    if (!review) return null;
    const lang = this.wording.locale();
    return supportReviewLines(review, (key, values) =>
      this.i18n.translate(key, { ...values }, lang),
    );
  });
  protected readonly saving = signal(false);
  protected readonly canSave = computed(() =>
    SupportReviewSystem.canSave(this.review()),
  );
  protected readonly failed = linkedSignal({
    source: this.preview,
    computation: () => false,
  });

  protected typed(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected clear(): void {
    this.incidents.set('');
    this.recovered.set('');
    this.minutes.set('');
    this.observed.set(false);
  }

  protected async save(): Promise<void> {
    const lines = this.preview();
    if (!lines || !this.canSave() || this.saving()) return;
    this.saving.set(true);
    this.failed.set(false);
    try {
      await shareOrDownloadFile(
        'creativo-support-' + this.proposal() + '.txt',
        new Blob([lines.join('\r\n') + '\r\n'], {
          type: 'text/plain;charset=utf-8',
        }),
      );
    } catch {
      if (this.preview() === lines) this.failed.set(true);
    } finally {
      this.saving.set(false);
    }
  }
}
