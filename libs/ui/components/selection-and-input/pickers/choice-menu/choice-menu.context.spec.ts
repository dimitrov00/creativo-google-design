import { UI_CONTEXTS, provideUiLooks } from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { MENU_LOOKS, UiMenuTrigger } from '@creativo/ui/menus-and-actions';
import { UiChoiceMenu } from './choice-menu';
import {
  CHOICE_MENU_INSTEAD,
  CHOICE_MENU_LOOKS,
  CHOICE_MENU_TRIGGERS,
} from './choice-menu.context';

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

/*
 * THE TRIGGER IT DRAWS (≙ a menu `Picker` in a `Form` or `List` row, which
 * SwiftUI draws as the row's value): only as a row's value, and only when
 * the consumer brought none.
 */
const BARE = `<ui-choice-menu uiLabel="Бръснар" uiTestId="barber"
  [uiOptions]="[{ id: 'ivan', label: 'Иван' }, { id: 'niko', label: 'Нико' }]"
  uiSelectedId="niko" />`;

describe('ui-choice-menu · the trigger it draws where it stands', () => {
  it('draws the row’s value where its table says, and nowhere else', () => {
    const matrix = renderInEachContext({
      template: BARE,
      imports: [UiChoiceMenu],
    });
    for (const context of matrix.contexts) {
      const trigger = matrix
        .at(context)
        .querySelector('.ui-choice-menu__trigger');
      expect(trigger !== null, context).toBe(
        CHOICE_MENU_TRIGGERS[context] === 'rowValue',
      );
    }
    expect(
      matrix.contexts.filter(
        (context) => CHOICE_MENU_TRIGGERS[context] === 'rowValue',
      ),
    ).toEqual(['listRow', 'form']);
  });

  it('keeps the consumer’s trigger where it brings one', () => {
    const matrix = renderInEachContext({
      template: PICKER,
      imports: [UiChoiceMenu, UiMenuTrigger],
      contexts: ['listRow', 'form'],
    });
    for (const context of matrix.contexts) {
      const picker = matrix.at(context);
      expect(picker.querySelector('.ui-choice-menu__trigger')).toBeNull();
      expect(picker.querySelectorAll('[uimenutrigger]')).toHaveLength(1);
    }
  });

  it('stamps the trigger it draws, and none where the trigger is the consumer’s', () => {
    const bare = renderInEachContext({
      template: BARE,
      imports: [UiChoiceMenu],
    });
    for (const context of bare.contexts) {
      expect(bare.at(context).dataset['trigger'], context).toBe(
        CHOICE_MENU_TRIGGERS[context] ?? undefined,
      );
    }
    const own = renderInEachContext({
      template: PICKER,
      imports: [UiChoiceMenu, UiMenuTrigger],
      contexts: ['listRow'],
    });
    expect(own.at('listRow').dataset['trigger']).toBeUndefined();
  });

  it('draws a row’s label where the caller says it is one, hung from its leading edge (`uiRowLabel`)', () => {
    const matrix = renderInEachContext({
      template: BARE.replace('uiLabel', 'uiRowLabel uiLabel'),
      imports: [UiChoiceMenu],
      contexts: ['listRow', 'form'],
    });
    for (const context of matrix.contexts) {
      const picker = matrix.at(context);
      expect(picker.dataset['trigger']).toBe('rowLabel');
      expect(picker.dataset['alignment']).toBe('leading');
      expect(picker.querySelectorAll('.ui-choice-menu__trigger')).toHaveLength(
        1,
      );
    }
    // An alignment written on it still wins.
    const own = renderInEachContext({
      template: BARE.replace(
        'uiLabel',
        'uiRowLabel uiAlignment="center" uiLabel',
      ),
      imports: [UiChoiceMenu],
      contexts: ['listRow'],
    });
    expect(own.at('listRow').dataset['alignment']).toBe('center');
    // A consumer's own trigger is kept: the picker draws none.
    const projected = renderInEachContext({
      template: PICKER.replace('uiLabel', 'uiRowLabel uiLabel'),
      imports: [UiChoiceMenu, UiMenuTrigger],
      contexts: ['listRow'],
    });
    expect(
      projected.at('listRow').querySelector('.ui-choice-menu__trigger'),
    ).toBeNull();
  });

  it('stands where the picker stands, not in the menu it opens', () => {
    const matrix = renderInEachContext({
      template: BARE,
      imports: [UiChoiceMenu],
      contexts: ['listRow'],
    });
    const glyph = matrix
      .at('listRow')
      .querySelector('.ui-choice-menu__trigger ui-icon');
    expect(glyph?.getAttribute('data-ui-context')).toBe('listRow');
  });
});
