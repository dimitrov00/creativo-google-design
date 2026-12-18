import { computed } from '@angular/core';
import { translateSignal } from '@jsverse/transloco';
import { provideUiWords } from '@creativo/ui/environment';

/**
 * The words a button's role says when the caller writes none (`uiRole="close"`,
 * `uiRole="confirm"`) and the name of a dismissible notice's ✕, in the app's
 * language: the design system cannot read the app's translations, so the
 * app's root hands them over here.
 */
export function provideShellUiWords() {
  return provideUiWords(() => {
    const close = translateSignal('shell.ui.close');
    const confirm = translateSignal('shell.ui.confirm');
    const dismiss = translateSignal('shell.ui.dismiss');
    return computed(() => ({
      close: close(),
      confirm: confirm(),
      dismiss: dismiss(),
    }));
  });
}
