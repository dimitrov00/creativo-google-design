import { UI_CONTEXTS, provideUiLooks } from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { UiMenu, UiMenuItem, UiMenuTrigger } from './menu';
import { MENU_LOOKS } from './menu.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.7): the
 * menu rendered once in every context, read back from what it stamps: the
 * side it opens on its host, the rung of its rows on the surface. Its
 * items stand in the `menu` it gives them, and say so.
 */

const MENU = `<ui-menu uiLabel="Още">
  <button type="button" uiMenuTrigger>Още</button>
  <button type="button" uiMenuItem>Изтрий</button>
</ui-menu>`;

function stamped(menu: HTMLElement) {
  return {
    context: menu.dataset['uiContext'],
    placement: menu.dataset['placement'],
    controlSize: menu
      .querySelector('.ui-menu__surface')
      ?.getAttribute('data-control-size'),
  };
}

describe('ui-menu · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: MENU,
      imports: [UiMenu, UiMenuItem, UiMenuTrigger],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...MENU_LOOKS[context],
      });
    }
  });

  it('opens below a top bar, above a bar at the foot of the screen, else by the room it finds', () => {
    const matrix = renderInEachContext({
      template: MENU,
      imports: [UiMenu, UiMenuItem, UiMenuTrigger],
      contexts: ['topBar', 'bottomBar', 'floatingBar', 'content', 'listRow'],
    });

    expect(stamped(matrix.at('topBar')).placement).toBe('bottom');
    expect(stamped(matrix.at('bottomBar')).placement).toBe('top');
    expect(stamped(matrix.at('floatingBar')).placement).toBe('top');
    expect(stamped(matrix.at('content')).placement).toBe('automatic');
    expect(stamped(matrix.at('listRow')).placement).toBe('automatic');
  });

  it('stands its items in the menu, and its trigger where the menu stands', () => {
    const matrix = renderInEachContext({
      template: MENU,
      imports: [UiMenu, UiMenuItem, UiMenuTrigger],
    });

    for (const context of matrix.contexts) {
      const item = matrix
        .at(context)
        .querySelector('[uiMenuItem]') as HTMLElement;
      expect(item.dataset['uiContext']).toBe('menu');
    }
  });

  it('lets inputs written on it win, and a theme’s looks over the table', () => {
    const own = renderInEachContext({
      template: MENU.replace(
        'uiLabel',
        'uiPlacement="top" uiControlSize="small" uiLabel',
      ),
      imports: [UiMenu, UiMenuItem, UiMenuTrigger],
    });
    for (const context of own.contexts) {
      expect(stamped(own.at(context))).toMatchObject({
        placement: 'top',
        controlSize: 'small',
      });
    }

    const themed = renderInEachContext({
      template: MENU,
      imports: [UiMenu, UiMenuItem, UiMenuTrigger],
      providers: [
        provideUiLooks({ menu: { content: { controlSize: 'small' } } }),
      ],
      contexts: ['content', 'card'],
    });
    expect(stamped(themed.at('content'))).toMatchObject({
      placement: MENU_LOOKS.content.placement,
      controlSize: 'small',
    });
    expect(stamped(themed.at('card')).controlSize).toBe('regular');
  });
});
