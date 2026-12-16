import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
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
    // A bar's switch is the small rung (owner ruling R4, ≙ a
    // UISegmentedControl in a navigation bar): the visits' switch no longer
    // says it by hand.
    expect(stamped(matrix.at('topBar')).controlSize).toBe('small');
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
      expect(stamped(around.at(context)).controlSize).toBe('regular');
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

  it('is not drawn in a menu or a tab bar', () => {
    expect(
      UI_CONTEXTS.filter(
        (context) => SEGMENTED_CONTROL_INSTEAD[context] !== null,
      ),
    ).toEqual(['menu', 'tabBar']);
  });
});
