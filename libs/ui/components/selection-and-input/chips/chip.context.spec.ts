import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  UiTintDirective,
  provideUiLooks,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { BUTTON_LOOKS } from '@creativo/ui/menus-and-actions';
import { UiChip } from './chip';
import { CHIP_LOOKS } from './chip.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.5): the
 * chip rendered once in every context, read back from the attributes its
 * stylesheet keys on, each cell checked against the table itself.
 */

function stamped(chip: HTMLElement) {
  return {
    context: chip.dataset['uiContext'],
    controlSize: chip.dataset['controlSize'],
    tint: chip.dataset['tint'] ?? 'neutral',
  };
}

const CHIP = '<button type="button" uiChip [uiSelected]="true">Иван</button>';

describe('uiChip · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({ template: CHIP, imports: [UiChip] });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...CHIP_LOOKS[context],
      });
    }
  });

  it('is on in the accent wash in a floating bar, the bar’s rung in a bar, the ink fill in content', () => {
    const matrix = renderInEachContext({
      template: CHIP,
      imports: [UiChip],
      contexts: ['floatingBar', 'topBar', 'content'],
    });

    expect(stamped(matrix.at('floatingBar'))).toMatchObject({
      controlSize: 'large',
      tint: 'accent',
    });
    expect(stamped(matrix.at('topBar')).controlSize).toBe('regular');
    // Today's DOM: an untinted chip carries no `data-tint` at all.
    expect(matrix.at('content').hasAttribute('data-tint')).toBe(false);
  });

  it('stands in every bar as tall as the bar’s buttons', () => {
    for (const bar of ['topBar', 'bottomBar', 'floatingBar'] as const) {
      expect([bar, CHIP_LOOKS[bar].controlSize]).toEqual([
        bar,
        BUTTON_LOOKS[bar].controlSize,
      ]);
    }
  });

  it('lets `uiTint` and `uiControlSize` written on the chip win everywhere', () => {
    const matrix = renderInEachContext({
      template:
        '<button type="button" uiChip uiTint="accent" uiControlSize="large">Иван</button>',
      imports: [UiChip],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toMatchObject({
        controlSize: 'large',
        tint: 'accent',
      });
    }
  });

  it('takes a size and a tint set around it, and a theme’s looks over the table', () => {
    const around = renderInEachContext({
      template: `<div uiControlSize="small" uiTint="neutral">${CHIP}</div>`,
      imports: [UiChip, UiControlSizeDirective, UiTintDirective],
      select: 'button',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context))).toMatchObject({
        controlSize: 'small',
        tint: 'neutral',
      });
    }

    const themed = renderInEachContext({
      template: CHIP,
      imports: [UiChip],
      providers: [provideUiLooks({ chip: { content: { tint: 'accent' } } })],
      contexts: ['content', 'card'],
    });
    expect(stamped(themed.at('content'))).toMatchObject({
      tint: 'accent',
      controlSize: CHIP_LOOKS.content.controlSize,
    });
    expect(stamped(themed.at('card')).tint).toBe(CHIP_LOOKS.card.tint);
  });
});
