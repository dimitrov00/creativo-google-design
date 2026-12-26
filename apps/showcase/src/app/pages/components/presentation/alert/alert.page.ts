import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAlert, type UiAlertAction } from '@creativo/ui/presentation';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

@Component({
  selector: 'cr-alert-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScGivesProbe,
    ScGivesTable,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAlert,
    UiButton,
    UiStack,
  ],
  templateUrl: './alert.page.html',
  styleUrl: './alert.page.css',
})
export class AlertPage {
  /** The keys of the native dialog and of the alert's own handler. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move through the answers. Focus stays inside the alert.',
    },
    {
      keys: ['Return'],
      does: 'On the card, give the default action, or the cancel answer when there is none. On an answer, give that answer.',
    },
    {
      keys: ['Esc'],
      does: 'Give the cancel answer, reported through uiDismissed.',
    },
  ];

  /** The samples' language: the alert lays its answers out by their length. */
  private readonly samples = inject(SampleLanguage);

  protected readonly deleteOpen = signal(false);
  protected readonly discardOpen = signal(false);
  protected readonly breakOpen = signal(false);

  /** What the last alert reported, read out under each demo. */
  protected readonly last = signal('none yet');

  /**
   * The draft guard's two answers, in the samples' language. The alert
   * measures the labels it is given, so these are said here and not swapped
   * on the page: the Bulgarian pair is long enough to stack.
   */
  protected readonly discardActions = computed<readonly UiAlertAction[]>(() => [
    {
      id: 'discard',
      label: this.samples.say('Отхвърли', 'Discard'),
      role: 'destructive',
    },
    {
      id: 'keep',
      label: this.samples.say('Продължи редакцията', 'Keep editing'),
      role: 'cancel',
      defaultAction: true,
    },
  ]);
}
