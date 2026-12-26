import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
} from '@angular/core';
import { UiTextEditor } from '@creativo/ui/selection-and-input/text-editor';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { TEXT_EDITOR_SAMPLES } from './text-editor.fixture';

/**
 * A role's description in the editor, and under it the Markdown the editor
 * answers: what is typed is what is stored.
 */
@Component({
  selector: 'sc-ex-text-editor-usage',
  imports: [UiStack, UiTextEditor],
  template: `
    <ui-stack uiSpacing="regular" class="sc-text-editor-column">
      <ui-text-editor
        data-sc-verbatim
        [uiMarkdown]="sample().description"
        [uiWords]="sample().words"
        [uiLabel]="sample().label"
        [uiPlaceholder]="sample().placeholder"
        (uiMarkdownChange)="stored.set($event)"
      />
      <pre class="sc-text-editor-markdown" data-sc-verbatim>{{ stored() }}</pre>
    </ui-stack>
  `,
  styleUrl: './text-editor.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextEditorUsageExample {
  private readonly samples = inject(SampleLanguage);

  protected readonly sample = computed(
    () => TEXT_EDITOR_SAMPLES[this.samples.language()],
  );
  /** The Markdown last answered; the sample's own when the language changes. */
  protected readonly stored = linkedSignal(() => this.sample().description);
}
