import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';

/**
 * A do and a don't, side by side: two live samples on plates, each under
 * its mark and one sentence. The colour is the mark's (a shape); «Do»,
 * «Don't» and the sentences are ink.
 *
 * ```html
 * <sc-do-dont scDo="Bind uiLoading." scDont="Compose a spinner into the label.">
 *   <ng-container scDoSample>…</ng-container>
 *   <ng-container scDontSample>…</ng-container>
 * </sc-do-dont>
 * ```
 */
@Component({
  selector: 'sc-do-dont',
  imports: [UiIcon],
  template: `
    <div class="sc-do-dont">
      <figure class="sc-do-dont__side" data-verdict="do">
        <div class="sc-do-dont__plate" data-sc-sample>
          <ng-content select="[scDoSample]" />
        </div>
        <figcaption class="sc-do-dont__words">
          <ui-icon uiName="docs.do" class="sc-do-dont__mark" />
          <span><strong>Do.</strong> {{ scDo() }}</span>
        </figcaption>
      </figure>
      <figure class="sc-do-dont__side" data-verdict="dont">
        <div class="sc-do-dont__plate" data-sc-sample>
          <ng-content select="[scDontSample]" />
        </div>
        <figcaption class="sc-do-dont__words">
          <ui-icon uiName="docs.dont" class="sc-do-dont__mark" />
          <span><strong>Don’t.</strong> {{ scDont() }}</span>
        </figcaption>
      </figure>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-do-dont {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
      gap: var(--sys-space-regular);
    }
    .sc-do-dont__side {
      display: grid;
      grid-template-rows: 1fr auto;
      gap: var(--sys-space-compact);
      margin: 0;
    }
    .sc-do-dont__plate {
      display: grid;
      place-items: center;
      min-block-size: 9rem;
      padding: var(--sys-space-comfortable);
      border-radius: 1rem;
      background: var(--sys-color-surface-secondary);
      /* The verdict as a rule along the plate's foot. */
      border-block-end: 3px solid var(--sys-color-success);
    }
    [data-verdict='dont'] .sc-do-dont__plate {
      border-block-end-color: var(--sys-color-destructive);
    }
    .sc-do-dont__words {
      display: flex;
      align-items: flex-start;
      gap: var(--sys-space-compact);
      font: var(--sys-font-callout);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-foreground);
    }
    .sc-do-dont__mark {
      flex: none;
      margin-block-start: 0.0625rem;
      font-size: 1.125rem;
      color: var(--sys-color-success);
    }
    [data-verdict='dont'] .sc-do-dont__mark {
      color: var(--sys-color-destructive);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScDoDont {
  /** What the right sample does, as one sentence. */
  readonly scDo = input.required<string>();
  /** What the wrong sample does, as one sentence. */
  readonly scDont = input.required<string>();
}
