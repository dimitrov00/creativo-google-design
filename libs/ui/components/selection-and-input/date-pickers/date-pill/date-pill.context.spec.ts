import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { MENU_LOOKS } from '@creativo/ui/menus-and-actions';
import { UiDateRow } from '../date-row/date-row';
import { DATE_ROW_INSTEAD } from '../date-row/date-row.context';
import { UiDatePill } from './date-pill';
import { DATE_PILL_INSTEAD, DATE_PILL_LOOKS } from './date-pill.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.6): the
 * date pill rendered once in every context, read back from what it stamps:
 * its rung on the host and the capsule, the edge its month hangs from, and
 * the side the month opens (the menu's table, where the pill stands).
 */

const PILL = '<ui-date-pill [uiSelected]="null" uiPlaceholder="Ден" />';

function stamped(pill: HTMLElement) {
  return {
    context: pill.dataset['uiContext'],
    controlSize: pill.dataset['size'],
    trigger: (pill.querySelector('.ui-date-pill__trigger') as HTMLElement)
      .dataset['controlSize'],
    alignment: pill
      .querySelector('.ui-menu__surface')
      ?.getAttribute('data-alignment'),
    placement: (pill.querySelector('ui-menu') as HTMLElement).dataset[
      'placement'
    ],
  };
}

describe('ui-date-pill · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: PILL,
      imports: [UiDatePill],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      const look = DATE_PILL_LOOKS[context];
      expect(stamped(matrix.at(context))).toEqual({
        context,
        controlSize: look.controlSize,
        trigger: look.controlSize,
        alignment: look.alignment,
        placement: MENU_LOOKS[context].placement,
      });
    }
  });

  it('is a row’s small trailing value, and the regular leading pill elsewhere', () => {
    const matrix = renderInEachContext({
      template: PILL,
      imports: [UiDatePill],
      contexts: ['listRow', 'form', 'topBar'],
    });

    expect(stamped(matrix.at('listRow'))).toMatchObject({
      controlSize: 'small',
      alignment: 'trailing',
    });
    expect(stamped(matrix.at('form'))).toMatchObject({
      controlSize: 'small',
      alignment: 'trailing',
    });
    expect(stamped(matrix.at('topBar'))).toMatchObject({
      controlSize: 'regular',
      alignment: 'leading',
      placement: 'bottom',
    });
  });

  it('lets inputs written on it win, then a size set around it, then a theme', () => {
    const own = renderInEachContext({
      template:
        '<ui-date-pill [uiSelected]="null" uiControlSize="regular" uiAlignment="leading" />',
      imports: [UiDatePill],
      contexts: ['listRow'],
    });
    expect(stamped(own.at('listRow'))).toMatchObject({
      controlSize: 'regular',
      alignment: 'leading',
    });

    const around = renderInEachContext({
      template: `<div uiControlSize="small">${PILL}</div>`,
      imports: [UiDatePill, UiControlSizeDirective],
      select: 'ui-date-pill',
      contexts: ['content'],
    });
    expect(stamped(around.at('content')).controlSize).toBe('small');

    const themed = renderInEachContext({
      template: PILL,
      imports: [UiDatePill],
      providers: [
        provideUiLooks({ datePill: { listRow: { alignment: 'leading' } } }),
      ],
      contexts: ['listRow'],
    });
    expect(stamped(themed.at('listRow'))).toMatchObject({
      controlSize: 'small',
      alignment: 'leading',
    });
  });

  it('is not drawn in a menu or a tab bar', () => {
    expect(
      UI_CONTEXTS.filter((context) => DATE_PILL_INSTEAD[context] !== null),
    ).toEqual(['menu', 'tabBar']);
  });
});

describe('ui-date-row · where it stands', () => {
  it('says where it stands, and its pill takes the row’s look with nothing written', () => {
    const matrix = renderInEachContext({
      template: '<ui-date-row uiLabel="Последен ден" [uiSelected]="null" />',
      imports: [UiDateRow],
      contexts: ['list', 'content', 'card'],
    });

    for (const context of matrix.contexts) {
      const row = matrix.at(context);
      expect(row.dataset['uiContext']).toBe(context);
      const pill = row.querySelector('ui-date-pill') as HTMLElement;
      expect(stamped(pill)).toMatchObject({
        context: 'listRow',
        controlSize: 'small',
        alignment: 'trailing',
      });
    }
  });

  it('is not drawn in a menu or a tab bar', () => {
    expect(
      UI_CONTEXTS.filter((context) => DATE_ROW_INSTEAD[context] !== null),
    ).toEqual(['menu', 'tabBar']);
  });
});
