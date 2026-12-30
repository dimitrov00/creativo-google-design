import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { REBOOK_TRIAL_CALL_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiCard,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiNotice } from '@creativo/ui/presentation';
import { rebookReportVm } from './rebook-report.presenter';

@Component({
  selector: 'lib-rebook-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rebook-report.html',
  imports: [
    TranslocoDirective,
    UiForegroundStyleDirective,
    UiCard,
    UiStack,
    UiSectionHeader,
    UiButton,
    UiNotice,
    UiPaddingDirective,
    UiTextDirective,
  ],
})
export class RebookReport {
  readonly lang = input.required<string>();
  private readonly calls = inject(REBOOK_TRIAL_CALL_PORTS);
  protected readonly report = resource({
    loader: () => this.calls.readRebookReport({}),
  });
  protected readonly vm = computed(() => {
    const result = this.report.hasValue() ? this.report.value() : null;
    return result?.ok ? rebookReportVm(result.value, this.lang()) : null;
  });
}
