import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { Weekday } from '@creativo/domains/foundation/primitives';
import { UiWeekdayPicker } from '@creativo/ui/selection-and-input';
import {
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-weekday-picker-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiListGroup,
    UiListRow,
    UiSectionHeader,
    UiStack,
    UiWeekdayPicker,
  ],
  templateUrl: './weekday-picker.page.html',
  styleUrl: './weekday-picker.page.css',
})
export class WeekdayPickerPage {
  /** The samples' language: the picker names the days in it. */
  protected readonly samples = inject(SampleLanguage);

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-weekday-picker__day[data-selected]',
      label: 'Day, on',
      note: 'The accent wash and a 2px accent ring.',
    },
    {
      target: '.ui-weekday-picker__day:not([data-selected])',
      label: 'Day, off',
      note: 'The control fill, under the weekday’s short name.',
    },
    {
      target: '.ui-weekday-picker__days',
      label: 'Week',
      note: 'One group named by uiLabel: seven equal cells, Monday first.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-weekday-picker__day', axis: 'block' },
  ];

  /** Monday to Friday: the anatomy's set, and the narrow row's. */
  protected readonly workdays: readonly Weekday[] = [
    Weekday.Mon,
    Weekday.Tue,
    Weekday.Wed,
    Weekday.Thu,
    Weekday.Fri,
  ];

  /** Usage: the days a weekly break repeats on, held by the page. */
  protected readonly repeats = signal<readonly Weekday[]>([
    Weekday.Mon,
    Weekday.Wed,
    Weekday.Fri,
  ]);

  /** The hours sheet's copy: the edited day is on from the start. */
  protected readonly copyTo = signal<readonly Weekday[]>([Weekday.Tue]);

  /** A set held at two days, and one that may be emptied. */
  protected readonly pair = signal<readonly Weekday[]>([
    Weekday.Sat,
    Weekday.Sun,
  ]);
  protected readonly optional = signal<readonly Weekday[]>([Weekday.Thu]);

  /** Each day is a native button: the keys are a button's. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move through the seven days, Monday first.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Turn the focused day on or off. On the last day that must stay on, nothing changes.',
    },
  ];
}
