import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiListGroup } from './list-group';

describe('UiListGroup — where its content stands', () => {
  it('gives its rows the list on the segment grey they paint, stamped from the one signal', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-list-group><span data-testid="row">Ред</span></ui-list-group>',
      imports: [UiListGroup],
      contexts: ['content', 'card'],
      backdrop: 'media',
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const group = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiListGroup);
      expect(group.environment()).toMatchObject({
        context: 'list',
        backdrop: 'surfaceSecondary',
      });
      expect(element.dataset['uiProvides']).toBe('list');
    }
    expect(
      uiEnvironmentAt(
        matrix.fixture,
        '[data-ui-cell="card"] [data-testid="row"]',
      ),
    ).toMatchObject({ context: 'list', backdrop: 'surfaceSecondary' });
  });

  it('in a menu, keeps the menu’s material behind its translucent rows', () => {
    const matrix = renderInEachContext({
      template: '<ul uiListGroup><li data-testid="row">Ред</li></ul>',
      imports: [UiListGroup],
      contexts: ['menu'],
      backdrop: 'material',
    });

    expect(
      uiEnvironmentAt(matrix.fixture, '[data-testid="row"]'),
    ).toMatchObject({ context: 'list', backdrop: 'material' });
    expect(matrix.at('menu').dataset['uiProvides']).toBe('list');
  });

  it('is found by its directive, so a nav group provides too', () => {
    const matrix = renderInEachContext({
      template:
        '<nav uiListGroup><a href="#" data-testid="link">Начало</a></nav>',
      imports: [UiListGroup],
      contexts: ['content'],
    });

    expect(
      matrix.fixture.debugElement.query(By.directive(UiListGroup)),
    ).not.toBeNull();
    expect(
      uiEnvironmentAt(matrix.fixture, '[data-testid="link"]').context,
    ).toBe('list');
  });

  afterEach(() => TestBed.resetTestingModule());
});
