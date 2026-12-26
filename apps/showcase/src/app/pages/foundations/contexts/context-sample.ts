import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import {
  CHOICE_MENU_INSTEAD,
  DATE_PILL_INSTEAD,
  DATE_ROW_INSTEAD,
  SEGMENTED_CONTROL_INSTEAD,
  SWITCH_INSTEAD,
  UiChip,
  UiChoiceMenu,
  UiDatePill,
  UiDateRow,
  UiSegmentedControl,
  UiSwitch,
  UiTextField,
  UiTimeField,
  UiUnitField,
  type UiChoiceOption,
  type UiSegment,
} from '@creativo/ui/selection-and-input';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import { injectUiEnvironment, type UiContext } from '@creativo/ui/foundations';

import { ScContextProbe } from './context-probe';

/** The elements the page can put in every place, as markup names them. */
export const SC_CONTEXT_ELEMENTS = [
  { id: 'textField', label: 'uiTextField' },
  { id: 'searchField', label: 'ui-search-field' },
  { id: 'unitField', label: 'ui-unit-field' },
  { id: 'timeField', label: 'ui-time-field' },
  { id: 'switch', label: 'uiSwitch' },
  { id: 'chip', label: 'uiChip' },
  { id: 'segmentedControl', label: 'ui-segmented-control' },
  { id: 'choiceMenu', label: 'ui-choice-menu' },
  { id: 'datePill', label: 'ui-date-pill' },
  { id: 'dateRow', label: 'ui-date-row' },
  { id: 'menu', label: 'ui-menu' },
] as const;

export type ScContextElement = (typeof SC_CONTEXT_ELEMENTS)[number]['id'];

/** Where each element is not drawn, from its own table. */
const INSTEAD: Partial<
  Record<ScContextElement, Readonly<Record<UiContext, string | null>>>
> = {
  switch: SWITCH_INSTEAD,
  segmentedControl: SEGMENTED_CONTROL_INSTEAD,
  choiceMenu: CHOICE_MENU_INSTEAD,
  datePill: DATE_PILL_INSTEAD,
  dateRow: DATE_ROW_INSTEAD,
};

const SEGMENTS: readonly UiSegment[] = [
  { id: 'day', label: 'Ден' },
  { id: 'week', label: 'Седмица' },
];

const BARBERS: readonly UiChoiceOption[] = [
  { id: 'ivan', label: 'Иван' },
  { id: 'stefan', label: 'Стефан' },
];

/**
 * One element of the Contexts page's second matrix, written once and put
 * in every cell: what the element draws where it stands, with nothing
 * written for its look. Its own template declares the element, so the
 * element reads the container the sample is written in, as it would in a
 * screen. Where the element's table says it is not drawn, the sample says
 * what stands there instead.
 */
@Component({
  selector: 'sc-context-sample',
  imports: [
    ScContextProbe,
    UiButton,
    UiChip,
    UiChoiceMenu,
    UiDatePill,
    UiDateRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiSearchField,
    UiSegmentedControl,
    UiSwitch,
    UiTextField,
    UiTimeField,
    UiUnitField,
  ],
  template: `
    @if (instead(); as words) {
      <p class="sc-context-sample__instead" data-sc-prose>
        Not drawn here: {{ words }}
      </p>
    } @else {
      @switch (scElement()) {
        @case ('textField') {
          <input
            uiTextField
            scContextProbe
            class="sc-context-sample__field"
            placeholder="Име"
            aria-label="Име"
          />
        }
        @case ('searchField') {
          <ui-search-field
            scContextProbe
            uiPlaceholder="Търсене"
            class="sc-context-sample__field"
          />
        }
        @case ('unitField') {
          <ui-unit-field
            scContextProbe
            uiValue="30"
            uiUnit="мин"
            uiLabel="Времетраене"
          />
        }
        @case ('timeField') {
          <ui-time-field scContextProbe uiValue="09:30" uiLabel="Начало" />
        }
        @case ('switch') {
          <button
            uiSwitch
            scContextProbe
            class="sc-context-sample__hug"
            [(uiOn)]="on"
            aria-label="Напомняния"
          ></button>
        }
        @case ('chip') {
          <button
            type="button"
            uiChip
            scContextProbe
            class="sc-context-sample__hug"
            [uiSelected]="true"
          >
            Иван
          </button>
        }
        @case ('segmentedControl') {
          <ui-segmented-control
            scContextProbe
            uiLabel="Изглед"
            [uiSegments]="segments"
            [uiSelectedId]="segment()"
            (uiPicked)="segment.set($event)"
          />
        }
        @case ('choiceMenu') {
          <ui-choice-menu
            scContextProbe
            uiLabel="Бръснар"
            [uiOptions]="barbers"
            [uiSelectedId]="barber()"
            [(uiPresented)]="pickerOpen"
            (uiPicked)="barber.set($event)"
          >
            <button
              uiMenuTrigger
              type="button"
              uiButton
              (click)="pickerOpen.set(!pickerOpen())"
            >
              {{ barberLabel() }}
            </button>
          </ui-choice-menu>
        }
        @case ('datePill') {
          <ui-date-pill
            scContextProbe
            [uiSelected]="null"
            uiPlaceholder="Ден"
          />
        }
        @case ('dateRow') {
          <ui-date-row
            scContextProbe
            uiLabel="Последен ден"
            [uiSelected]="null"
            uiPlaceholder="Ден"
          />
        }
        @case ('menu') {
          <ui-menu
            scContextProbe
            uiLabel="Действия"
            [uiPresented]="menuOpen()"
            (uiDismissed)="menuOpen.set(false)"
          >
            <button
              uiMenuTrigger
              type="button"
              uiButton
              (click)="menuOpen.set(!menuOpen())"
            >
              Още
            </button>
            <button uiMenuItem type="button">Промени</button>
            <button uiMenuItem type="button" uiMenuItemRole="destructive">
              Изтрий
            </button>
          </ui-menu>
        }
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .sc-context-sample__instead {
      margin: 0;
      font: var(--sys-font-footnote);
      color: var(--sys-color-secondary-label);
      text-align: center;
    }
    /* A field keeps a field's width beside a title or a row's label; a
       bar that fills (the floating bar's search) grows it from there. */
    /* A chip or a switch hugs its content where a cell would stretch it. */
    .sc-context-sample__hug {
      justify-self: center;
      align-self: center;
    }
    .sc-context-sample__field {
      inline-size: 11rem;
      max-inline-size: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScContextSample {
  /** The element every cell draws. */
  readonly scElement = input.required<ScContextElement>();

  private readonly environment = injectUiEnvironment();

  /** What stands here instead, where the element's table says it is not drawn. */
  protected readonly instead = computed(() => {
    const words = INSTEAD[this.scElement()]?.[this.environment().context];
    return words === null || words === undefined
      ? null
      : words.replace(/`/g, '');
  });

  protected readonly segments = SEGMENTS;
  protected readonly barbers = BARBERS;
  protected readonly on = signal(true);
  protected readonly segment = signal('day');
  protected readonly barber = signal('ivan');
  protected readonly barberLabel = computed(
    () => BARBERS.find((option) => option.id === this.barber())?.label ?? '',
  );
  protected readonly pickerOpen = signal(false);
  protected readonly menuOpen = signal(false);
}
