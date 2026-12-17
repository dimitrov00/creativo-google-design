import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import {
  UiChip,
  UiSearchDropdown,
  UiSearchField,
  type UiSearchFieldToken,
} from '@creativo/ui/controls';
import { UiLabel } from '@creativo/ui/icons';
import { UiScrollRow, UiStack } from '@creativo/ui/layout';
import { UiPageActionBar } from '@creativo/ui/patterns';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { SEARCH_FIELD_LOOKS } from '@creativo/ui/controls';
import {
  ScContextTable,
  type ScContextLooks,
} from '@showcase/shared/context-table';

/**
 * The field's context table with each flag it sets said by its name: the
 * table prints a value as it is, and «true · true» names neither the fill
 * nor the glass. A flag that is off says nothing, so a place that sets
 * none shows a dash.
 */
function flagsByName(looks: ScContextLooks): ScContextLooks {
  return Object.fromEntries(
    Object.entries(looks).map(([context, look]) => [
      context,
      Object.fromEntries(
        Object.entries(look).map(([key, value]) => [
          key,
          typeof value === 'boolean' ? (value ? key : null) : value,
        ]),
      ),
    ]),
  ) as ScContextLooks;
}

/** A keyed token, as the schedule search words one. */
function token(
  id: string,
  key: string,
  value: string,
  faces: UiSearchFieldToken['faces'] = [],
): UiSearchFieldToken {
  return {
    id,
    key,
    value,
    faces,
    label: value === '' ? `${key}: избери стойност` : `${key}: ${value}`,
    removeLabel: `Махни филтъра ${key}`,
  };
}

@Component({
  selector: 'cr-search-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiChip,
    UiLabel,
    UiPageActionBar,
    UiScrollRow,
    UiSearchDropdown,
    UiSearchField,
    UiStack,
  ],
  templateUrl: './search-field.page.html',
  styleUrl: './search-field.page.css',
})
export class SearchFieldPage {
  /** Its context table, as the element resolves with it, flags by name. */
  protected readonly contextLooks = flagsByName(SEARCH_FIELD_LOOKS);

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-search-field__glyph',
      label: 'Glyph',
      note: 'The magnifier, or whatever uiIcon says.',
    },
    { target: '.ui-search-field__native', label: 'Text' },
    {
      target: '.ui-search-field__clear',
      label: 'Clear',
      note: 'Present once there is a value and a uiClearLabel.',
    },
    {
      target: '.ui-search-field__frame',
      label: 'Capsule',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-search-field__frame', axis: 'block' },
  ];

  protected readonly plain = signal('');
  protected readonly withTokens = signal('иван');
  protected readonly many = signal('');
  protected readonly dropped = signal('');
  protected readonly docked = signal('');
  protected readonly onGlass = signal('');
  protected readonly dockedFocused = signal(false);

  private readonly all: readonly UiSearchFieldToken[] = [
    token('BARBER', 'Бръснар', 'Николай, Иван', [
      { src: null, name: 'Николай' },
      { src: null, name: 'Иван' },
    ]),
    token('STATUS', 'Статус', 'Отказани'),
    token('WHEN', 'Кога', 'Тази седмица'),
    token('SERVICE', 'Услуга', 'Класическо подстригване'),
  ];
  protected readonly tokens = signal(this.all.slice(0, 2));
  protected readonly lots = signal(this.all);
  protected readonly building = signal([
    this.all[2] as UiSearchFieldToken,
    token('SERVICE', 'Услуга', ''),
  ]);
  /** The token whose values the demo's owner "opened". */
  protected readonly active = signal<string | null>(null);
  protected readonly dropdownFocused = signal(false);

  protected remove(
    tokens: ReturnType<typeof signal<readonly UiSearchFieldToken[]>>,
    id: string,
  ): void {
    tokens.update((held) => held.filter((token) => token.id !== id));
  }

  protected toggle(id: string): void {
    this.active.update((open) => (open === id ? null : id));
  }
}
