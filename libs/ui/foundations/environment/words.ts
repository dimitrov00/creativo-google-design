import {
  InjectionToken,
  computed,
  inject,
  signal,
  type Provider,
  type Signal,
} from '@angular/core';

/*
 * THE DESIGN SYSTEM'S OWN WORDS (≙ the strings the platform localises for
 * its standard controls): the name a `close` or `confirm` button says when
 * its caller gives it no label, as SwiftUI's `Button(role: .close)` and
 * `Button(role: .confirm)` draw their default label (iOS 26,
 * `init(role:action:)`, «a button that displays a default label»), and the
 * name of the ✕ a dismissible notice draws (≙ the close button of a
 * TipKit `TipView`). An
 * element that draws a standard label reads them here; an app hands them
 * over in its own language at its root, from its translations
 * (`provideUiWords`). Until it does they are English, as every other word
 * an element defaults to (`input('Close')`).
 */

/** The words the design system says on its own. */
export type UiWords = {
  /** The name of a `close` button with no label of its own (≙ «Close»). */
  readonly close: string;
  /** The name of a `confirm` button with no label of its own (≙ «Done»). */
  readonly confirm: string;
  /**
   * The name of the ✕ that puts a dismissible notice away (`ui-notice`
   * `uiDismissible`, ≙ a `TipView`'s close button): «Dismiss».
   */
  readonly dismiss: string;
};

/** What the elements say until an app provides its own words. */
export const UI_DEFAULT_WORDS: UiWords = {
  close: 'Close',
  confirm: 'Done',
  dismiss: 'Dismiss',
};

const defaultWords = (): Signal<UiWords> =>
  signal(UI_DEFAULT_WORDS).asReadonly();

const UI_WORDS = new InjectionToken<Signal<UiWords>>('UiWords', {
  providedIn: 'root',
  factory: defaultWords,
});

/** The defined values of `words`: an undefined one says nothing. */
function definedWords(words: Partial<UiWords>): Partial<UiWords> {
  return Object.fromEntries(
    Object.entries(words).filter(([, word]) => word !== undefined),
  );
}

/** Words given as a reader of a signal, not as the record itself. */
function isReader(
  words: Partial<UiWords> | (() => Signal<Partial<UiWords>>),
): words is () => Signal<Partial<UiWords>> {
  return typeof words === 'function';
}

/**
 * The words the design system says, over the words provided above (the
 * nearest wins, word by word). `words` may be a function: it runs once, in
 * an injection context, and returns a signal, so the words follow the app's
 * language while it runs.
 *
 *   provideUiWords(() => {
 *     const close = translateSignal('shell.ui.close');
 *     const confirm = translateSignal('shell.ui.confirm');
 *     const dismiss = translateSignal('shell.ui.dismiss');
 *     return computed(() => ({
 *       close: close(),
 *       confirm: confirm(),
 *       dismiss: dismiss(),
 *     }));
 *   })
 */
export function provideUiWords(
  words: Partial<UiWords> | (() => Signal<Partial<UiWords>>),
): Provider {
  return {
    provide: UI_WORDS,
    useFactory: (): Signal<UiWords> => {
      const above =
        inject(UI_WORDS, { skipSelf: true, optional: true }) ?? defaultWords();
      const own = isReader(words) ? words() : signal(words).asReadonly();
      return computed(() => ({ ...above(), ...definedWords(own()) }));
    },
  };
}

/** The words provided nearest this element. */
export function injectUiWords(): Signal<UiWords> {
  return inject(UI_WORDS);
}
