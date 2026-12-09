import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { UiReference, UiToast } from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { type ScKey, ScKeys } from '@showcase/shared/keys';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

/** The page's toasts. One is up at a time, as on any page. */
type ToastSample = 'saved' | 'arrived' | 'stamp' | 'roles' | 'refused';

@Component({
  selector: 'cr-toast-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiReference,
    UiStack,
    UiTextDirective,
    UiToast,
  ],
  templateUrl: './toast.page.html',
  styleUrl: './toast.page.css',
})
export class ToastPage {
  /** The one key the toast listens for, on the document. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Ctrl Z', '⌘ Z'],
      does: 'Run the action while a toast that has one is up, anywhere on the page. In a field the key stays the field’s own undo.',
    },
  ];

  /** Which toast is up, or none: showing one takes the other down. */
  protected readonly shown = signal<ToastSample | null>(null);

  /** The undo demo's state: what the action takes back. */
  protected readonly arrived = signal(false);

  /** The sentence of the replaced-message demo's one toast. */
  protected readonly stamp = signal('');
}
