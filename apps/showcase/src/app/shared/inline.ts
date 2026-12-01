import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

interface InlinePart {
  readonly text: string;
  readonly code: boolean;
}

/**
 * A sentence from an element's docblock, with its backticked spans set as
 * code. The docblocks are written for a Markdown table; this is the one
 * place the showcase reads that convention.
 */
@Component({
  selector: 'sc-inline',
  template: `@for (part of parts(); track $index) {
    @if (part.code) {
      <code>{{ part.text }}</code>
    } @else {
      <span>{{ part.text }}</span>
    }
  }`,
  styles: `
    :host {
      display: inline;
    }
    code {
      font-family: var(--sys-font-family-mono);
      font-size: 0.92em;
      padding: 0.1em 0.35em;
      border-radius: 0.375rem;
      background: var(--sys-color-fill);
      color: var(--sys-color-foreground);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScInline {
  readonly scText = input.required<string>();

  protected readonly parts = computed<readonly InlinePart[]>(() =>
    this.scText()
      .split('`')
      .map((text, index) => ({ text, code: index % 2 === 1 }))
      .filter((part) => part.text.length > 0),
  );
}
