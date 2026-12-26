import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { UiButton } from '@creativo/ui/button';
import { UiMonthPicker } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiMenu, UiMenuTrigger } from '@creativo/ui/patterns';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { ScCaption } from '@showcase/shared/caption';
import { TODAY, dayPill } from './menu.fixture';

@Component({
  selector: 'sc-ex-menu-a-dialog-surface',
  imports: [
    ScCaption,
    UiButton,
    UiIcon,
    UiMenu,
    UiMenuTrigger,
    UiMonthPicker,
    UiStack,
  ],
  template: `
    <ui-stack uiSpacing="comfortable" uiAlignment="center">
      <ui-menu
        uiRole="dialog"
        class="menu__month-host"
        [uiPresented]="monthOpen()"
        uiLabel="Избор на ден"
        (uiDismissed)="monthOpen.set(false)"
      >
        <button
          uiMenuTrigger
          type="button"
          uiButton
          uiButtonStyle="bordered"
          uiTint="neutral"
          data-testid="sc-menu-dialog-trigger"
          (click)="monthOpen.set(true)"
        >
          {{ dayLabel() }}
          <ui-icon uiName="field.expand" />
        </button>
        @if (monthOpen()) {
          <ui-month-picker
            class="menu__month"
            [uiSelected]="day()"
            [uiToday]="today"
            [uiLocale]="samples.locale()"
            uiPreviousLabel="Предишен месец"
            uiNextLabel="Следващ месец"
            data-testid="sc-menu-dialog-month"
            (uiPicked)="pickDay($event)"
          />
        }
      </ui-menu>
      <p scCaption scLive>
        role=dialog · aria-modal=false · picked: {{ day() }}
      </p>
    </ui-stack>
  `,
  styleUrl: './menu.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuADialogSurfaceExample {
  /** The samples' language: the month names follow it. */
  protected readonly samples = inject(SampleLanguage);

  protected readonly today = TODAY;
  protected readonly day = signal(TODAY);
  protected readonly dayLabel = computed(() =>
    dayPill(this.day(), this.samples.locale()),
  );
  protected readonly monthOpen = signal(false);

  protected pickDay(dayKey: LocalDate): void {
    this.day.set(dayKey);
    this.monthOpen.set(false);
  }
}
