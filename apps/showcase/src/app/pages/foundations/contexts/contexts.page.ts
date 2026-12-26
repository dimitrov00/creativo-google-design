import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiBadge, UiProgressView } from '@creativo/ui/status';
import {
  UiButton,
  UiToolbar,
  UiMenu,
  UiMenuTrigger,
  UiPageActionBar,
} from '@creativo/ui/menus-and-actions';
import { UiAvatar, UiMediaCard } from '@creativo/ui/content';
import {
  UiChoiceMenu,
  UiSwitch,
  UiTextField,
  UiForm,
} from '@creativo/ui/selection-and-input';
import { UiTab, UiTabBar } from '@creativo/ui/navigation-and-search';
import {
  UiIcon,
  type UiButtonStyle,
  UiButtonStyleDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import {
  UiAlert,
  type UiAlertAction,
  UiSheetHeader,
} from '@creativo/ui/presentation';
import { placeOf } from '@creativo/showcase/catalog/navigation';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScCode } from '@creativo/showcase/shared/code';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScScreenPhones } from '@creativo/showcase/shared/screen-phones';
import { ScSection } from '@creativo/showcase/shared/section';
import { ScContextCell } from './context-cell';
import { ScContextProbe } from './context-probe';
import { ScSampleTheme } from './sample-theme';
import {
  SC_CONTEXT_ELEMENTS,
  ScContextSample,
  type ScContextElement,
} from './context-sample';

/** The one piece of markup every cell of the matrix holds. */
const MARKUP =
  '<button uiButton><ui-label uiIcon="action.add">Добави</ui-label></button>';

/** The label every cell of the label's row holds. */
const LABEL_MARKUP = '<ui-label uiIcon="action.add">Добави</ui-label>';

/** The pair every cell of the primary action's row holds. */
const PRIMARY_MARKUP = `<button uiButton>Отказ</button>
<button uiButton uiPrimaryAction>Запази</button>`;

/** What every cell of the other elements' matrix holds, as it stands. */
const OTHERS_MARKUP = `<span uiBadge>Ново</span>
<ui-avatar uiName="Мартин Илиев" />
<ui-progress-view />
<ui-section-header><h3 uiTitle>Услуги</h3></ui-section-header>`;
/** What every cell of the row's matrix holds, as it stands. */
const ROWS_MARKUP = `<ui-list-row>Подстригване</ui-list-row>
<ui-list-row [uiSelected]="true">Брада</ui-list-row>`;
/** The markup each element's cells hold, with nothing written for its look. */
const ELEMENT_MARKUP: Readonly<Record<ScContextElement, string>> = {
  textField: '<input uiTextField placeholder="Име" />',
  searchField: '<ui-search-field uiPlaceholder="Търсене" />',
  unitField: '<ui-unit-field uiValue="30" uiUnit="мин" />',
  timeField: '<ui-time-field uiValue="09:30" />',
  switch: '<button uiSwitch [(uiOn)]="on"></button>',
  chip: '<button uiChip [uiSelected]="true">Иван</button>',
  segmentedControl: '<ui-segmented-control [uiSegments]="segments" />',
  choiceMenu: `<ui-choice-menu [uiOptions]="barbers">
  <button uiMenuTrigger uiButton>Иван</button>
</ui-choice-menu>`,
  datePill: '<ui-date-pill [uiSelected]="day" uiPlaceholder="Ден" />',
  dateRow: '<ui-date-row uiLabel="Последен ден" [uiSelected]="day" />',
  menu: `<ui-menu>
  <button uiMenuTrigger uiButton>Още</button>
  <button uiMenuItem>Промени</button>
</ui-menu>`,
};

/** The alert's own answers: it takes them as data and draws them itself. */
const ALERT_ACTIONS: readonly UiAlertAction[] = [
  { id: 'cancel', label: 'Отказ', role: 'cancel' },
  { id: 'add', label: 'Добави', defaultAction: true },
];

/**
 * The Contexts page: one element in every place a design-system container
 * makes (docs/designs/contextual-styling.md § 7.1). Each cell is a real
 * container, and under it what the element reads at run time: the context
 * from the injector and the look it resolved there. Nothing under a cell is written
 * by hand, so the page cannot say what the code does not do.
 */
@Component({
  selector: 'cr-contexts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCode,
    ScContextCell,
    ScContextProbe,
    ScContextSample,
    ScPage,
    ScSampleTheme,
    ScScreenPhones,
    ScSection,
    UiAlert,
    UiAvatar,
    UiBadge,
    UiButton,
    UiButtonStyleDirective,
    UiCard,
    UiChoiceMenu,
    UiForm,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiMenu,
    UiMenuTrigger,
    UiPageActionBar,
    UiProgressView,
    UiSectionHeader,
    UiSheetHeader,
    UiSwitch,
    UiTab,
    UiTabBar,
    UiTextField,
    UiToolbar,
  ],
  templateUrl: './contexts.page.html',
  styleUrl: './contexts.page.css',
})
export class ContextsPage {
  /** The page's mark, drawn on the plate as every foundation page draws its own. */
  protected readonly mark =
    placeOf('/foundations/contexts')?.entry.icon ?? null;

  private readonly samples = inject(SampleLanguage);

  /** The markup, in the language the samples speak. */
  protected readonly markup = computed(() => this.samples.inCode(MARKUP));
  protected readonly labelMarkup = computed(() =>
    this.samples.inCode(LABEL_MARKUP),
  );
  protected readonly primaryMarkup = computed(() =>
    this.samples.inCode(PRIMARY_MARKUP),
  );
  protected readonly othersMarkup = computed(() =>
    this.samples.inCode(OTHERS_MARKUP),
  );
  protected readonly rowsMarkup = computed(() =>
    this.samples.inCode(ROWS_MARKUP),
  );

  protected readonly alertActions = ALERT_ACTIONS;

  /** The element the second matrix puts in every place. */
  protected readonly element = signal<ScContextElement>('textField');
  protected readonly elementOpen = signal(false);
  protected readonly elementOptions = SC_CONTEXT_ELEMENTS.map(
    ({ id, label }) => ({ id, label }),
  );
  protected readonly elementLabel = computed(
    () =>
      SC_CONTEXT_ELEMENTS.find(({ id }) => id === this.element())?.label ?? '',
  );
  protected readonly elementMarkup = computed(() =>
    this.samples.inCode(ELEMENT_MARKUP[this.element()]),
  );
  protected readonly elementMenuOpen = signal(false);

  protected pickElement(id: string): void {
    const picked = SC_CONTEXT_ELEMENTS.find((element) => element.id === id);
    if (picked !== undefined) this.element.set(picked.id);
  }

  /** The menu of the matrix, and the one opened from a top bar. */
  /** «Override»: an input written on each button, a modifier set around them. */
  protected readonly writtenOn = signal(false);
  protected readonly aroundOn = signal(false);
  protected readonly written = computed<UiButtonStyle>(() =>
    this.writtenOn() ? 'bordered' : 'automatic',
  );
  protected readonly overrideMenuOpen = signal(false);

  /** «Sample theme»: whether the sample's looks and sheet reach the cells. */
  protected readonly themeOn = signal(false);

  /** «In the app»: the screens where the tables show most. */
  protected readonly appScreens = ['visits', 'profile', 'book'] as const;

  protected readonly menuOpen = signal(false);
  protected readonly barMenuOpen = signal(false);
  protected readonly alertOpen = signal(false);
  protected readonly othersMenuOpen = signal(false);
  protected readonly rowsMenuOpen = signal(false);
  protected readonly labelAlertOpen = signal(false);
}
