import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { UiTextEditor } from '@creativo/ui/selection-and-input/text-editor';
import { UiStack } from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { TEXT_EDITOR_SAMPLES } from './text-editor.fixture';

/**
 * The editor owing something, past its limit, and locked. The counter at
 * its foot says how much of the limit the Markdown uses.
 */
@Component({
  selector: 'sc-ex-text-editor-states',
  imports: [UiForegroundStyleDirective, UiStack, UiTextDirective, UiTextEditor],
  template: `
    <ui-stack uiSpacing="loose" class="sc-text-editor-column">
      <ui-stack uiSpacing="compact">
        <p uiText uiFont="footnote" uiForegroundStyle="secondary" data-sc-prose>
          Invalid, and over a limit of 120 characters
        </p>
        <ui-text-editor
          data-sc-verbatim
          [uiMarkdown]="sample().description"
          [uiWords]="sample().words"
          [uiLabel]="sample().label"
          [uiMaxChars]="120"
          [uiInvalid]="true"
        />
      </ui-stack>
      <ui-stack uiSpacing="compact">
        <p uiText uiFont="footnote" uiForegroundStyle="secondary" data-sc-prose>
          Disabled
        </p>
        <ui-text-editor
          data-sc-verbatim
          [uiMarkdown]="sample().description"
          [uiWords]="sample().words"
          [uiLabel]="sample().label"
          [uiDisabled]="true"
        />
      </ui-stack>
    </ui-stack>
  `,
  styleUrl: './text-editor.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextEditorStatesExample {
  private readonly samples = inject(SampleLanguage);

  protected readonly sample = computed(
    () => TEXT_EDITOR_SAMPLES[this.samples.language()],
  );
}
