import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { LocalDate } from '@core/primitives';
import { UiButton } from '@creativo/ui/button';
import { UiModalSheet, UiMonthPicker } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiMenu,
  UiMenuTrigger,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { TODAY, dayPill } from './menu.fixture';

@Component({
  selector: 'sc-ex-menu-clear-of-a-docked-bar',
  imports: [
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuTrigger,
    UiModalSheet,
    UiMonthPicker,
    UiSheetActionBar,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <button
      uiButton
      uiButtonStyle="strokedBorder"
      data-testid="sc-menu-docked-open"
      (click)="dockedOpen.set(true)"
    >
      Open the sheet
    </button>
    <ui-modal-sheet
      sheetId="sc-menu-docked"
      labelledBy="sc-menu-docked-title"
      closeLabel="Затвори"
      [open]="dockedOpen()"
      [titleAlwaysVisible]="true"
      uiPresentationSizing="automatic"
      (dismissed)="closeDocked()"
    >
      <span sheet-title id="sc-menu-docked-title">Нов блок</span>
      <ui-stack uiSpacing="loose" class="menu__docked-body">
        <p
          uiText
          uiFont="subheadline"
          uiForegroundStyle="secondary"
          data-sc-prose
        >
          The rows of a form, then the frame's day pill near the bottom — where
          the month used to run under the dock.
        </p>
        <ul uiListGroup>
          @for (row of dockedRows; track row.label) {
            <li uiListRow uiSize="regular">
              {{ row.label }}
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
              >
                {{ row.value }}
              </span>
            </li>
          }
          <li uiListRow uiSize="regular">
            Ден
            <span uiTrailing>
              <ui-menu
                uiRole="dialog"
                uiAlignment="trailing"
                class="menu__month-host"
                [uiPresented]="dockedMonthOpen()"
                uiLabel="Избор на ден"
                (uiDismissed)="dockedMonthOpen.set(false)"
              >
                <button
                  uiMenuTrigger
                  type="button"
                  uiButton
                  uiButtonStyle="bordered"
                  uiTint="neutral"
                  uiControlSize="small"
                  data-testid="sc-menu-docked-trigger"
                  (click)="dockedMonthOpen.set(true)"
                >
                  {{ dayLabel() }}
                  <ui-icon uiName="field.expand" />
                </button>
                @if (dockedMonthOpen()) {
                  <ui-month-picker
                    class="menu__month"
                    [uiSelected]="day()"
                    [uiToday]="today"
                    [uiLocale]="samples.locale()"
                    uiPreviousLabel="Предишен месец"
                    uiNextLabel="Следващ месец"
                    data-testid="sc-menu-docked-month"
                    (uiPicked)="pickDockedDay($event)"
                  />
                }
              </ui-menu>
            </span>
          </li>
        </ul>
      </ui-stack>
      <ui-sheet-action-bar sheet-overlay [uiVisible]="true">
        <button
          type="button"
          uiButton
          uiPrimaryAction
          uiButtonStyle="borderedProminent"
          uiControlSize="large"
          data-testid="sc-menu-docked-save"
          (click)="closeDocked()"
        >
          Запази
        </button>
      </ui-sheet-action-bar>
    </ui-modal-sheet>
  `,
  styleUrl: './menu.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuClearOfADockedBarExample {
  /** The samples' language: the month names follow it. */
  protected readonly samples = inject(SampleLanguage);

  protected readonly today = TODAY;
  protected readonly day = signal(TODAY);
  protected readonly dayLabel = computed(() =>
    dayPill(this.day(), this.samples.locale()),
  );

  protected readonly dockedOpen = signal(false);
  protected readonly dockedMonthOpen = signal(false);
  protected readonly dockedRows = [
    { label: 'Цял ден', value: 'Не' },
    { label: 'От', value: '12:00' },
    { label: 'До', value: '13:00' },
    { label: 'Повтаряне', value: 'Никога' },
  ];

  protected pickDockedDay(dayKey: LocalDate): void {
    this.day.set(dayKey);
    this.dockedMonthOpen.set(false);
  }

  protected closeDocked(): void {
    this.dockedMonthOpen.set(false);
    this.dockedOpen.set(false);
  }
}
