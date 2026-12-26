import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { UiMenu, UiMenuTrigger } from '@creativo/ui/menus-and-actions';
function stamped(row: HTMLElement) {
  return {
    context: row.dataset['uiContext'],
    background: row.dataset['rowBackground'],
    layout: row.dataset['rowLayout'],
  };
}

describe('ui-list-row · where it stands', () => {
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
});
