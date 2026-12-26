import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  inject,
  input,
} from '@angular/core';
import { type UiLookOverrides, provideUiLooks } from '@creativo/ui/foundations';

/**
 * A showcase-only theme (docs/designs/contextual-styling.md § 3.6, § 7.1):
 * the bars' buttons glass, a list row's accessory plain. Its looks are this
 * table, read through `provideUiLooks`; what those looks measure there is
 * `sample-theme.css`, blocks keyed on each button's own `data-ui-context`
 * as `theme-contexts.css` keys them, under the one prefix the page scopes
 * the theme to. Every cell keeps the same markup: only these two files
 * differ, which is the proof that a theme restyles a context from one place.
 */
export const SAMPLE_THEME_LOOKS: UiLookOverrides = {
  button: {
    topBar: { buttonStyle: 'glass', primaryActionButtonStyle: 'glass' },
    bottomBar: { buttonStyle: 'glass', primaryActionButtonStyle: 'glass' },
    listRow: { buttonStyle: 'plain' },
  },
};

/** No theme: the table and the context sheet alone. */
const NO_THEME: UiLookOverrides = {};

/**
 * The subtree the sample theme reaches: with `scOn`, what it holds takes the
 * sample's looks and its sheet's blocks (`[data-sample-theme]`); off, it is
 * the app's theme. The switch changes nothing written inside.
 */
@Component({
  selector: 'sc-sample-theme',
  template: `<ng-content />`,
  styleUrl: './sample-theme.css',
  // Unscoped: the sheet's blocks name the design system's own elements,
  // which the page's emulated scope never reaches.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    provideUiLooks(() =>
      inject(ScSampleTheme).scOn() ? SAMPLE_THEME_LOOKS : NO_THEME,
    ),
  ],
  host: {
    class: 'sc-sample-theme',
    '[attr.data-sample-theme]': "scOn() ? '' : null",
  },
})
export class ScSampleTheme {
  /** Whether the sample theme is on. */
  readonly scOn = input(false);
}
