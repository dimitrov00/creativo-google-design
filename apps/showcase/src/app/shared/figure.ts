import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * One sample under its caption, the way the HIG labels a state: the element,
 * then a word for it («Prominent», «Idle», «Loading») and, for whoever is
 * going to write it, the attributes that produce it in mono. Stand several
 * in an `sc-figures` row and they share its columns.
 */
@Component({
  selector: 'sc-figure',
  template: `
    <figure class="sc-figure" [attr.data-tone]="scTone()">
      <div class="sc-figure__sample" data-sc-sample><ng-content /></div>
      <figcaption class="sc-figure__words" data-sc-prose>
        <span class="sc-figure__caption">{{ scCaption() }}</span>
        @if (scCode(); as code) {
          <code class="sc-figure__code">{{ code }}</code>
        }
      </figcaption>
    </figure>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .sc-figure {
      display: grid;
      grid-template-rows: 1fr auto;
      justify-items: center;
      gap: var(--sys-space-compact);
      block-size: 100%;
      margin: 0;
      text-align: center;
    }
    .sc-figure__sample {
      display: grid;
      place-items: center;
      min-block-size: 3.25rem;
      max-inline-size: 100%;
    }
    .sc-figure__words {
      display: grid;
      gap: 0.125rem;
      max-inline-size: 100%;
    }
    .sc-figure__caption {
      font: var(--sys-font-footnote);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-foreground);
    }
    .sc-figure__code {
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-secondary-label);
      overflow-wrap: anywhere;
    }
    /* On the media canvas the words wear the on-media ink. */
    .sc-figure[data-tone='media'] .sc-figure__caption {
      color: var(--sys-color-on-media);
    }
    .sc-figure[data-tone='media'] .sc-figure__code {
      color: color-mix(in srgb, var(--sys-color-on-media) 72%, transparent);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScFigure {
  /** The sample in a word or two. */
  readonly scCaption = input.required<string>();
  /** The attributes that produce it, as written in a template. */
  readonly scCode = input<string | null>(null);
  readonly scTone = input<'default' | 'media'>('default');
}

/**
 * A row of figures on shared columns, so their samples and their captions
 * line up across the row.
 */
@Component({
  selector: 'sc-figures',
  template: `<ng-content />`,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(
        auto-fit,
        minmax(var(--sc-figure-min, 9rem), 1fr)
      );
      gap: var(--sys-space-loose) var(--sys-space-regular);
      align-items: stretch;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScFigures {}
