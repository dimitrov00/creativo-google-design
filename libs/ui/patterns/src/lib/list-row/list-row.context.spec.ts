import { UI_CONTEXTS, provideUiLooks } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiCard } from '../card/card';
import { UiListGroup } from '../list-group/list-group';
import { UiMenu, UiMenuTrigger } from '../menu/menu';
import { UiListRow } from './list-row';
import { LIST_ROW_LOOKS, resolveListRowLook } from './list-row.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.8): the row
 * rendered once in every context, read back from what it stamps: where it
 * stands, what it draws behind itself, how it lays out what it holds. The
 * segment is the row's to draw, by where it stands, never a group's rule
 * over its children.
 */

const ROW = '<ui-list-row>Подстригване</ui-list-row>';

function stamped(row: HTMLElement) {
  return {
    context: row.dataset['uiContext'],
    background: row.dataset['rowBackground'],
    layout: row.dataset['rowLayout'],
  };
}

describe('ui-list-row · where it stands', () => {
  it('takes the table’s look in every context, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: ROW,
      imports: [UiListRow],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...LIST_ROW_LOOKS[context],
      });
    }
  });

  it('is a segment in a list and a form, and draws nothing of its own elsewhere', () => {
    expect(LIST_ROW_LOOKS.list).toEqual({
      background: 'segment',
      layout: 'inline',
    });
    expect(LIST_ROW_LOOKS.form).toEqual({
      background: 'segment',
      layout: 'columns',
    });
    for (const context of UI_CONTEXTS) {
      if (context === 'list' || context === 'form') continue;
      expect(LIST_ROW_LOOKS[context], context).toEqual({
        background: 'none',
        layout: 'inline',
      });
    }
  });

  it('draws the segment as glass over a material, and only the segment', () => {
    expect(resolveListRowLook(LIST_ROW_LOOKS.list, 'material')).toEqual({
      background: 'glass',
      layout: 'inline',
    });
    expect(resolveListRowLook(LIST_ROW_LOOKS.list, 'surfaceSecondary')).toEqual(
      LIST_ROW_LOOKS.list,
    );
    expect(resolveListRowLook(LIST_ROW_LOOKS.card, 'material')).toEqual(
      LIST_ROW_LOOKS.card,
    );
  });

  it('stands in the group it is written in, through a wrapper, and as a menu’s trigger', () => {
    const matrix = renderInEachContext({
      template: `<ul uiListGroup>
        <li uiListRow data-testid="bare">Начало</li>
        <li><ui-list-row data-testid="wrapped">Край</ui-list-row></li>
        <li>
          <ui-menu uiLabel="Бръснар">
            <button type="button" uiListRow uiMenuTrigger data-testid="trigger">
              Бръснар
            </button>
          </ui-menu>
        </li>
      </ul>`,
      imports: [UiListGroup, UiListRow, UiMenu, UiMenuTrigger],
      contexts: ['content', 'card'],
    });

    for (const context of matrix.contexts) {
      for (const id of ['bare', 'wrapped', 'trigger']) {
        const row = matrix
          .at(context)
          .querySelector(`[data-testid="${id}"]`) as HTMLElement;
        expect(stamped(row), `${id} in ${context}`).toEqual({
          context: 'list',
          background: 'segment',
          layout: 'inline',
        });
      }
    }
  });

  it('draws glass in a menu’s run, and stands in a card it is written in', () => {
    const menu = renderInEachContext({
      template: `<ul uiListGroup><li uiListRow>Иван</li></ul>`,
      imports: [UiListGroup, UiListRow],
      contexts: ['menu'],
      backdrop: 'material',
    });
    expect(
      stamped(menu.at('menu').querySelector('.ui-list-row') as HTMLElement),
    ).toEqual({ context: 'list', background: 'glass', layout: 'inline' });

    const card = renderInEachContext({
      template: `<ui-card uiPadding="none"><ui-list-row>Иван</ui-list-row></ui-card>`,
      imports: [UiCard, UiListRow],
      contexts: ['content'],
    });
    expect(
      stamped(card.at('content').querySelector('.ui-list-row') as HTMLElement),
    ).toEqual({ context: 'card', background: 'none', layout: 'inline' });
  });

  it('takes a theme’s looks over the table', () => {
    const themed = renderInEachContext({
      template: ROW,
      imports: [UiListRow],
      providers: [
        provideUiLooks({ listRow: { card: { background: 'segment' } } }),
      ],
      contexts: ['card', 'content'],
    });
    expect(stamped(themed.at('card')).background).toBe('segment');
    expect(stamped(themed.at('content')).background).toBe('none');
  });
});
