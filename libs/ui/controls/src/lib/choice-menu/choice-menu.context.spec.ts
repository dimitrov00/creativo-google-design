import { UI_CONTEXTS, provideUiLooks } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { MENU_LOOKS, UiMenuTrigger } from '@creativo/ui/patterns';
import { UiChoiceMenu } from './choice-menu';
import { CHOICE_MENU_INSTEAD, CHOICE_MENU_LOOKS } from './choice-menu.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.6): the
 * picker rendered once in every context. Its own table says which edge
 * its menu lines up with; where the menu opens is the menu's table, read
 * where the picker stands, not in the `menu` the picker gives its content.
 */

const PICKER = `<ui-choice-menu uiLabel="Бръснар" [uiOptions]="[{ id: 'ivan', label: 'Иван' }]">
  <button type="button" uiMenuTrigger>Иван</button>
</ui-choice-menu>`;

function stamped(picker: HTMLElement) {
  const menu = picker.querySelector('ui-menu') as HTMLElement;
  return {
    context: picker.dataset['uiContext'],
    alignment: picker.dataset['alignment'],
    surfaceAlignment: menu
      .querySelector('.ui-menu__surface')
      ?.getAttribute('data-alignment'),
    placement: menu.dataset['placement'],
  };
}

describe('ui-choice-menu · where it stands', () => {
  it('takes its table’s edge and the menu’s side where it stands, in every context', () => {
    const matrix = renderInEachContext({
      template: PICKER,
      imports: [UiChoiceMenu, UiMenuTrigger],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      const { alignment } = CHOICE_MENU_LOOKS[context];
      expect(stamped(matrix.at(context))).toEqual({
        context,
        alignment,
        surfaceAlignment: alignment,
        placement: MENU_LOOKS[context].placement,
      });
    }
  });

  it('hangs from its trailing edge as a row’s value, and opens below a top bar', () => {
    const matrix = renderInEachContext({
      template: PICKER,
      imports: [UiChoiceMenu, UiMenuTrigger],
      contexts: ['listRow', 'form', 'content', 'topBar', 'floatingBar'],
    });

    expect(stamped(matrix.at('listRow')).alignment).toBe('trailing');
    expect(stamped(matrix.at('form')).alignment).toBe('trailing');
    expect(stamped(matrix.at('content')).alignment).toBe('leading');
    expect(stamped(matrix.at('topBar')).placement).toBe('bottom');
    expect(stamped(matrix.at('floatingBar')).placement).toBe('top');
  });

  it('lets `uiAlignment` written on it win, and a theme’s looks over the table', () => {
    const own = renderInEachContext({
      template: PICKER.replace('uiLabel', 'uiAlignment="leading" uiLabel'),
      imports: [UiChoiceMenu, UiMenuTrigger],
      contexts: ['listRow'],
    });
    expect(stamped(own.at('listRow')).alignment).toBe('leading');

    const themed = renderInEachContext({
      template: PICKER,
      imports: [UiChoiceMenu, UiMenuTrigger],
      providers: [
        provideUiLooks({ choiceMenu: { content: { alignment: 'center' } } }),
      ],
      contexts: ['content'],
    });
    expect(stamped(themed.at('content')).alignment).toBe('center');
  });

  it('is not drawn in a menu or a tab bar', () => {
    expect(
      UI_CONTEXTS.filter((context) => CHOICE_MENU_INSTEAD[context] !== null),
    ).toEqual(['menu', 'tabBar']);
  });
});
