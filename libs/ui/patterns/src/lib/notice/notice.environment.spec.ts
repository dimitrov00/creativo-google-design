import { TestBed } from '@angular/core/testing';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiNotice } from './notice';

describe('UiNotice — where its content stands', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives its content notice wherever it stands, stamped from the one signal', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-notice><p uiNoticeTitle data-testid="title">Затворено</p><p data-testid="inside">Днес</p><div uiNoticeActions><button type="button" data-testid="action">Добре</button></div></ui-notice>',
      imports: [UiNotice],
      contexts: ['content', 'card', 'list'],
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const container = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiNotice);
      expect(container.environment().context).toBe('notice');
      expect(element.dataset['uiProvides']).toBe('notice');
      expect(
        uiEnvironmentAt(
          matrix.fixture,
          `[data-ui-cell="${context}"] [data-testid="inside"]`,
        ),
      ).toEqual(container.environment());
      // Its own element stands where it is put.
      expect(
        uiEnvironmentAt(matrix.fixture, `[data-ui-cell="${context}"] > *`)
          .context,
      ).toBe(context);
    }
  });
});
