import { UI_CONTEXTS } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiSwitch } from './switch';
import { SWITCH_INSTEAD } from './switch.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.5): a switch
 * looks the same everywhere it is drawn and says where it stands; its
 * table names the one place it is not drawn.
 */

describe('uiSwitch · where it stands', () => {
  it('says where it stands in every context, and draws the same switch in each', () => {
    const matrix = renderInEachContext({
      template: '<button uiSwitch aria-label="Напомняния"></button>',
      imports: [UiSwitch],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      expect(element.dataset['uiContext']).toBe(context);
      expect(element.getAttribute('role')).toBe('switch');
      expect(element.className).toBe('ui-switch');
    }
  });

  it('is not drawn in a menu, where a toggle is a checkmark item, and is drawn everywhere else', () => {
    expect(
      UI_CONTEXTS.filter((context) => SWITCH_INSTEAD[context] !== null),
    ).toEqual(['menu']);
    expect(SWITCH_INSTEAD.menu).toContain('uiChecked');
  });
});
