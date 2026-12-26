import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  UI_DEFAULT_WORDS,
  UiLabelStyleDirective,
  provideUiWords,
  UiIcon,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { LABEL_LOOKS, UiLabel } from '@creativo/ui/layout-and-organization';
import { UiButton } from './button';
import { BUTTON_LOOKS } from './button.context';

/*
 * THE ROLES THAT DRAW THEMSELVES (docs/designs/contextual-styling.md § 5.1,
 * § 8 Q9; iOS 26's `Button(role:action:)`): a `close` or `confirm` button
 * written with no content draws its standard label, the role's glyph and
 * the app's word for it, which reads its place as any label does; a label
 * the caller writes with words and no glyph takes the role's glyph.
 */

/** The glyph keys a button's labels draw, in order. */
const glyphs = (button: HTMLElement): (string | null)[] =>
  [...button.querySelectorAll('ui-label ui-icon')].map((icon) =>
    icon.getAttribute('data-name'),
  );

/** The label's title: the button's name where it shows the glyph alone. */
const title = (button: HTMLElement): string | undefined =>
  button.querySelector('.ui-label__title')?.textContent?.trim();

describe('uiButton · roles that draw their standard label', () => {
  it('draws ✕ and the word «Close» for an empty `close`, in every place, as the place reads labels', () => {
    const matrix = renderInEachContext({
      template: '<button type="button" uiButton uiRole="close"></button>',
      imports: [UiButton],
    });
    for (const context of matrix.contexts) {
      const button = matrix.at(context);
      // Where the place shows titles alone (an alert's answers), the label
      // draws no glyph at all rather than drawing one to hide.
      expect(glyphs(button)).toEqual(
        LABEL_LOOKS[context].labelStyle === 'titleOnly' ? [] : ['role.close'],
      );
      expect(title(button)).toBe(UI_DEFAULT_WORDS.close);
      const label = button.querySelector('ui-label') as HTMLElement;
      expect(label.dataset['labelStyle']).toBe(LABEL_LOOKS[context].labelStyle);
      // The circle follows the label: glyph alone, the square box.
      expect(button.hasAttribute('data-icon-only')).toBe(
        LABEL_LOOKS[context].labelStyle === 'iconOnly',
      );
    }
  });

  it('draws ✓ and «Done» for an empty `confirm`, with the place’s primary look', () => {
    const matrix = renderInEachContext({
      template: '<button type="button" uiButton uiRole="confirm"></button>',
      imports: [UiButton],
      contexts: ['topBar', 'floatingBar', 'content'],
    });
    for (const context of matrix.contexts) {
      const button = matrix.at(context);
      expect(glyphs(button)).toEqual(['role.confirm']);
      expect(title(button)).toBe(UI_DEFAULT_WORDS.confirm);
      expect(button.hasAttribute('data-primary-action')).toBe(true);
      expect(button.dataset['buttonStyle']).toBe(
        BUTTON_LOOKS[context].primaryActionButtonStyle,
      );
    }
    // In a bar the ✓ stands alone, its word the name (iOS 26's Done).
    expect(matrix.at('topBar').hasAttribute('data-icon-only')).toBe(true);
    expect(
      matrix
        .at('topBar')
        .querySelector('.ui-label__title')
        ?.hasAttribute('data-visually-hidden'),
    ).toBe(true);
  });

  it('says the app’s words, and follows them when they change', () => {
    const language = signal<'bg' | 'en'>('bg');
    TestBed.configureTestingModule({
      providers: [
        provideUiWords(() =>
          computed(() =>
            language() === 'bg'
              ? { close: 'Затвори', confirm: 'Готово' }
              : { close: 'Close' },
          ),
        ),
      ],
    });
    const matrix = renderInEachContext({
      template: `<button type="button" uiButton uiRole="close"></button>`,
      imports: [UiButton],
      contexts: ['topBar'],
    });
    expect(title(matrix.at('topBar'))).toBe('Затвори');
    language.set('en');
    matrix.fixture.detectChanges();
    expect(title(matrix.at('topBar'))).toBe('Close');
  });

  it('gives its glyph to a label the caller writes with words alone', () => {
    const matrix = renderInEachContext({
      template: `<button type="button" uiButton uiRole="close">
        <ui-label>Затвори чантата</ui-label>
      </button>`,
      imports: [UiButton, UiLabel],
      contexts: ['topBar', 'content'],
    });
    for (const context of matrix.contexts) {
      const button = matrix.at(context);
      expect(button.querySelectorAll('ui-label')).toHaveLength(1);
      expect(glyphs(button)).toEqual(['role.close']);
      expect(title(button)).toBe('Затвори чантата');
    }
    expect(matrix.at('topBar').hasAttribute('data-icon-only')).toBe(true);
  });

  it('keeps a glyph the caller names, and steps its own aside for a projected one', () => {
    const matrix = renderInEachContext({
      template: `<button type="button" uiButton uiRole="confirm">
          <ui-label uiIcon="action.apply">Приложи</ui-label>
        </button>
        <button type="button" uiButton uiRole="close">
          <ui-label><ui-icon uiLabelIcon uiName="sheet.close" />Затвори</ui-label>
        </button>`,
      imports: [UiButton, UiLabel, UiIcon],
      contexts: ['content'],
    });
    const [named, projected] = [
      ...matrix.fixture.nativeElement.querySelectorAll('button'),
    ] as [HTMLElement, HTMLElement];
    expect(glyphs(named)).toEqual(['action.apply']);
    // The role's glyph is drawn after the caller's and hidden by the
    // label's sheet (`[uilabelicon] ~ .ui-label__standard-glyph`).
    const standard = projected.querySelector('.ui-label__standard-glyph');
    expect(standard?.previousElementSibling?.hasAttribute('uilabelicon')).toBe(
      true,
    );
  });

  it('leaves words written alone as words, and draws nothing for the other roles', () => {
    const matrix = renderInEachContext({
      template: `<button type="button" uiButton uiRole="close">Затвори</button>
        <button type="button" uiButton uiRole="cancel"></button>
        <button type="button" uiButton uiRole="destructive"></button>`,
      imports: [UiButton],
      contexts: ['topBar'],
    });
    const [words, cancel, destructive] = [
      ...matrix.fixture.nativeElement.querySelectorAll('button'),
    ] as [HTMLElement, HTMLElement, HTMLElement];
    expect(words.querySelector('ui-label')).toBeNull();
    expect(words.textContent?.trim()).toBe('Затвори');
    expect(words.hasAttribute('data-icon-only')).toBe(false);
    expect(cancel.querySelector('ui-label')).toBeNull();
    expect(destructive.querySelector('ui-label')).toBeNull();
  });

  it('lets a label style set on the button reach its standard label', () => {
    const matrix = renderInEachContext({
      template: `<button type="button" uiButton uiRole="close" uiLabelStyle="iconOnly"></button>`,
      imports: [UiButton, UiLabelStyleDirective],
      contexts: ['content'],
    });
    const button = matrix.at('content');
    expect(button.hasAttribute('data-icon-only')).toBe(true);
    expect(title(button)).toBe(UI_DEFAULT_WORDS.close);
  });
});

@Component({
  imports: [UiButton],
  providers: [provideUiWords({ close: 'Затвори' })],
  template: `<button type="button" uiButton uiRole="close"></button>
    <button type="button" uiButton uiRole="confirm"></button>`,
})
class PartialWordsHost {}

describe('provideUiWords', () => {
  it('sets only the words it names; the rest stay those above', () => {
    const fixture = TestBed.createComponent(PartialWordsHost);
    fixture.detectChanges();
    const [close, confirm] = [
      ...fixture.nativeElement.querySelectorAll('button'),
    ] as [HTMLElement, HTMLElement];
    expect(title(close)).toBe('Затвори');
    expect(title(confirm)).toBe(UI_DEFAULT_WORDS.confirm);
  });
});
