import { Directive, computed } from '@angular/core';
import {
  provideUiEnvironmentModifier,
  type UiEnvironment,
  type UiEnvironmentModifier,
} from '@creativo/ui/foundations';

/**
 * Project a custom group into the floating bottom toolbar. The group's actions
 * read the toolbar context even when a feature projected them through another
 * component. The primary action still docks at the trailing edge.
 *
 * @uiPartOf ui-toolbar
 * @uiPurpose Groups controls such as a booking total and its confirmation button in a custom bottom layout.
 */
@Directive({
  selector: '[uiPageActions]',
  providers: [provideUiEnvironmentModifier(UiPageActions)],
  host: { class: 'ui-page-actions' },
})
export class UiPageActions implements UiEnvironmentModifier {
  readonly environmentValues = computed<Partial<UiEnvironment>>(() => ({
    context: 'floatingBar',
  }));
}
