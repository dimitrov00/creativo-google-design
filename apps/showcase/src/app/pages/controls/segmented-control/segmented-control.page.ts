import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type UiSegment, UiSegmentedControl } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import { UiMaterialDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import {
  SEGMENTED_CONTROL_LOOKS,
  SEGMENTED_CONTROL_INSTEAD,
} from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';
import { looksOrInstead } from '@showcase/catalog/context-looks';

@Component({
  selector: 'cr-segmented-control-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiMaterialDirective,
    UiSegmentedControl,
    UiStack,
  ],
  templateUrl: './segmented-control.page.html',
  styleUrl: './segmented-control.page.css',
})
export class SegmentedControlPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = looksOrInstead(
    SEGMENTED_CONTROL_LOOKS,
    SEGMENTED_CONTROL_INSTEAD,
  );

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-segmented-control__thumb',
      label: 'Thumb',
      note: 'Glides to the chosen segment.',
    },
    {
      target:
        '.ui-segmented-control__segment:last-child .ui-segmented-control__label',
      label: 'Label',
      note: 'Two to five short answers.',
    },
    {
      target: '.ui-segmented-control__track',
      label: 'Track',
      note: 'One radiogroup; the segments share it equally.',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'ui-segmented-control', axis: 'block' },
  ];

  protected readonly scopes: readonly UiSegment[] = [
    { id: 'day', label: 'Day' },
    { id: 'week', label: 'Week' },
    { id: 'month', label: 'Month' },
  ];
  protected readonly scope = signal('week');
  protected readonly sizeScope = signal('week');

  protected readonly mapViews: readonly UiSegment[] = [
    { id: 'map', label: 'Map', icon: 'view.map', iconOnly: true },
    { id: 'list', label: 'List', icon: 'view.list', iconOnly: true },
  ];
  protected readonly mapView = signal('map');

  protected readonly views: readonly UiSegment[] = [
    { id: 'map', label: 'Map', icon: 'view.map', iconOnly: true },
    { id: 'list', label: 'List', icon: 'view.list', iconOnly: true },
    { id: 'grid', label: 'Grid', icon: 'layout.grid', iconOnly: true },
  ];
  protected readonly view = signal('map');

  protected readonly mixed: readonly UiSegment[] = [
    { id: 'day', label: 'Day' },
    { id: 'week', label: 'Week' },
    { id: 'month', label: 'Month', disabled: true },
  ];
  protected readonly mixedPick = signal<string | null>(null);
}
