import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * One piece of guidance, the way the HIG writes it: a sentence that says
 * what to do, in bold, then why. The lead is the rule; the projected text
 * is its reason.
 *
 * ```html
 * <sc-practice scLead="Let the button draw its own spinner.">
 *   <code>uiLoading</code> turns the ring in the label's place…
 * </sc-practice>
 * ```
 */
@Component({
  selector: 'sc-practice',
  template: `
    <p class="sc-practice">
      <!-- The space is kept by name: a reason that opens on an element
           (a code name) lost it, and the rule ran into its reason. -->
      <strong class="sc-practice__lead">{{
        scLead()
      }}</strong>&ngsp;<ng-content />
    </p>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-practice {
      margin: 0;
      font: 400 1.0625rem/1.5 var(--sys-font-family-text);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-foreground);
    }
    .sc-practice__lead {
      font-weight: 700;
    }
    .sc-practice ::ng-deep code {
      font-family: var(--sys-font-family-mono);
      font-size: 0.92em;
      padding: 0.1em 0.35em;
      border-radius: 0.375rem;
      background: var(--sys-color-fill);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScPractice {
  /** The rule, as one sentence that ends in a full stop. */
  readonly scLead = input.required<string>();
}
