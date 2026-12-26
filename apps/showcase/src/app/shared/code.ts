import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { UiVisuallyHiddenDirective } from '@creativo/ui/foundations';
import { highlight } from './highlight';

/**
 * A block of code to read and copy. The code is inked by what each run is
 * (`highlight`): a tag and a keyword in the ink at weight, a value in the
 * quiet ink, the punctuation quieter still. Ink only, never a hue: a word
 * is never tinted here, in code as anywhere else. The copy button is its
 * glyph; its name and the «copied» answer are said, not printed.
 */
@Component({
  selector: 'sc-code',
  imports: [UiButton, UiLabel, UiVisuallyHiddenDirective],
  template: `
    <div class="sc-code">
      <pre
        class="sc-code__pre"
        role="group"
        aria-label="Code example"
        tabindex="0"
      ><code>@for (run of runs(); track $index) {<span [attr.data-tone]="run.tone">{{ run.text }}</span>}</code></pre>
      <button
        uiButton
        uiButtonStyle="bordered"
        uiTint="neutral"
        uiControlSize="small"
        type="button"
        class="sc-code__copy"
        (click)="copy()"
      >
        <ui-label
          [uiIcon]="copied() ? 'docs.copied' : 'docs.copy'"
          uiLabelStyle="iconOnly"
          >{{ copied() ? 'Copied' : 'Copy the code' }}</ui-label
        >
      </button>
      <span uiVisuallyHidden role="status">{{ copied() ? 'Copied' : '' }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-code {
      position: relative;
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-prominent);
      corner-shape: var(--sys-corner-shape);
      background: var(--sys-color-surface-secondary);
    }
    .sc-code__pre {
      margin: 0;
      padding: var(--sys-space-regular) var(--sys-space-comfortable);
      padding-inline-end: 4rem;
      max-block-size: 32rem;
      overflow: auto;
      font: var(--sys-font-callout);
      font-family: var(--sys-font-family-mono);
      line-height: 1.6;
      color: var(--sys-color-foreground);
      tab-size: 2;
    }
    /* Ink, at three strengths and two weights. Punctuation is a mark, so
       it takes the tertiary ink; a comment is words, so it takes the
       secondary ink, set apart by its italic. */
    [data-tone='TAG'],
    [data-tone='KEYWORD'] {
      font-weight: 700;
    }
    [data-tone='VALUE'] {
      color: var(--sys-color-secondary-label);
    }
    [data-tone='MARK'] {
      color: var(--sys-color-tertiary-label);
    }
    [data-tone='COMMENT'] {
      font-style: italic;
      color: var(--sys-color-secondary-label);
    }
    .sc-code__copy {
      position: absolute;
      inset-block-start: var(--sys-space-compact);
      inset-inline-end: var(--sys-space-compact);
      /* Long lines scroll under it: the design system's floating-chrome
         backdrop, so the letters beneath do not read through its fill. */
      --ui-control-backdrop: blur(var(--sys-material-thin-blur))
        saturate(var(--sys-material-saturation));
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScCode {
  readonly scCode = input.required<string>();

  protected readonly runs = computed(() => highlight(this.scCode()));
  protected readonly copied = signal(false);
  private readonly window = inject(DOCUMENT).defaultView;

  protected copy(): void {
    void this.window?.navigator.clipboard?.writeText(this.scCode()).then(() => {
      this.copied.set(true);
      this.window?.setTimeout(() => this.copied.set(false), 1600);
    });
  }
}
