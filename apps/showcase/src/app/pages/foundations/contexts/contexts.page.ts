import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiBadge, UiButton, UiProgressView } from '@creativo/ui/button';
import { UiAvatar, UiMediaCard, UiTab, UiTabBar } from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { UiToolbar } from '@creativo/ui/layout';
import {
  UiAlert,
  type UiAlertAction,
  UiCard,
  UiListGroup,
  UiListRow,
  UiMenu,
  UiMenuTrigger,
  UiNotice,
  UiPageActionBar,
  UiSectionHeader,
  UiSheetHeader,
} from '@creativo/ui/patterns';
import { placeOf } from '@showcase/catalog/catalog';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { ScCode } from '@showcase/shared/code';
import { ScPage } from '@showcase/shared/page';
import { ScSection } from '@showcase/shared/section';
import { ScContextCell } from './context-cell';
import { ScContextProbe } from './context-probe';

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
    ScPage,
    ScSection,
    UiAlert,
    UiAvatar,
    UiBadge,
    UiButton,
    UiCard,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiMenu,
    UiMenuTrigger,
    UiNotice,
    UiPageActionBar,
    UiProgressView,
    UiSectionHeader,
    UiSheetHeader,
    UiTab,
    UiTabBar,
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

  protected readonly alertActions = ALERT_ACTIONS;

  /** The menu of the matrix, and the one opened from a top bar. */
  protected readonly menuOpen = signal(false);
  protected readonly barMenuOpen = signal(false);
  protected readonly alertOpen = signal(false);
  protected readonly othersMenuOpen = signal(false);
  protected readonly labelAlertOpen = signal(false);
}
