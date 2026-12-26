import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { BUTTON_LOOKS } from '@creativo/ui/menus-and-actions';
import { UiSegmentedControl } from './segmented-control';
import {
  SEGMENTED_CONTROL_INSTEAD,
  SEGMENTED_CONTROL_LOOKS,
} from './segmented-control.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.6): the
 * segmented control rendered once in every context, read back from the
 * attributes its stylesheet keys on, each cell checked against the table.
 */

const SEGMENTED =
  "<ui-segmented-control uiLabel=\"Изглед\" [uiSegments]=\"[{ id: 'day', label: 'Ден' }, { id: 'week', label: 'Седмица' }]\" uiSelectedId=\"day\" />";

function stamped(control: HTMLElement) {
  return {
    context: control.dataset['uiContext'],
    controlSize: control.dataset['controlSize'],
  };
}

describe('ui-segmented-control · where it stands', () => {
  it('takes the table’s rung in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: SEGMENTED,
      imports: [UiSegmentedControl],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...SEGMENTED_CONTROL_LOOKS[context],
      });
    }
    // A bar's switch stands as tall as the bar's buttons (owner ruling R4,
    // revised 2026-12-17; ≙ iOS 26, a segmented Picker in a ToolbarItem):
    // 44 in a top or bottom bar, 52 in a floating one. Content keeps the
    // small rung.
    expect(stamped(matrix.at('topBar')).controlSize).toBe('regular');
    expect(stamped(matrix.at('bottomBar')).controlSize).toBe('regular');
    expect(stamped(matrix.at('floatingBar')).controlSize).toBe('large');
    expect(stamped(matrix.at('content')).controlSize).toBe('small');
  });

  it('lets its own size win, then one set around it, and a theme’s looks over the table', () => {
    const own = renderInEachContext({
      template: SEGMENTED.replace('uiLabel', 'uiControlSize="regular" uiLabel'),
      imports: [UiSegmentedControl],
      contexts: ['topBar'],
    });
    expect(stamped(own.at('topBar')).controlSize).toBe('regular');

    const around = renderInEachContext({
      template: `<div uiControlSize="large">${SEGMENTED}</div>`,
      imports: [UiSegmentedControl, UiControlSizeDirective],
      select: 'ui-segmented-control',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context)).controlSize).toBe('large');
    }

    const themed = renderInEachContext({
      template: SEGMENTED,
      imports: [UiSegmentedControl],
      providers: [
        provideUiLooks({
          segmentedControl: { content: { controlSize: 'regular' } },
        }),
      ],
      contexts: ['content', 'card'],
    });
    expect(stamped(themed.at('content')).controlSize).toBe('regular');
    expect(stamped(themed.at('card')).controlSize).toBe('small');
  });

  it('stands in every bar as tall as the bar’s buttons', () => {
    // R4 revised: the owner saw the visits' 36 switch beside the bar's 44
    // buttons. A bar's switch follows the button's rung there, whatever
    // the button's table says next.
    for (const bar of ['topBar', 'bottomBar', 'floatingBar'] as const) {
      expect(SEGMENTED_CONTROL_LOOKS[bar].controlSize).toBe(
        BUTTON_LOOKS[bar].controlSize,
      );
    }
  });

  it('is not drawn in a menu or a tab bar', () => {
    expect(
      UI_CONTEXTS.filter(
        (context) => SEGMENTED_CONTROL_INSTEAD[context] !== null,
      ),
    ).toEqual(['menu', 'tabBar']);
  });
});
