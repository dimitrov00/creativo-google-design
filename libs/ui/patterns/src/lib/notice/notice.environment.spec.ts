import { TestBed } from '@angular/core/testing';
import { UiButton } from '@creativo/ui/button';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiNotice } from './notice';

/*
 * SwiftUI has no notice, so it is no context: it writes its action's style
 * once inside itself, as a custom SwiftUI view would (`.buttonStyle`,
 * `.tint`, `.controlSize`), and everything inside it stands where the notice
 * stands.
 */
describe('UiNotice — what its content stands in', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives its content the gray regular chip, and stands it where the notice stands', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-notice><p uiNoticeTitle data-testid="title">Затворено</p><p data-testid="inside">Днес</p><div uiNoticeActions><button type="button" uiButton data-testid="action">Добре</button></div></ui-notice>',
      imports: [UiNotice, UiButton],
      contexts: ['content', 'card', 'list'],
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const container = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiNotice);
      expect(container.environment()).toMatchObject({
        context,
        buttonStyle: 'bordered',
        tint: 'neutral',
        controlSize: 'regular',
      });
      // No context of its own, so nothing to stamp.
      expect(element.hasAttribute('data-ui-provides')).toBe(false);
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
      // Its action draws the gray chip at 44, the primary one too.
      const action = element.querySelector<HTMLElement>(
        '[data-testid="action"]',
      );
      expect(action?.dataset).toMatchObject({
        uiContext: context,
        buttonStyle: 'bordered',
        tint: 'neutral',
        controlSize: 'regular',
      });
    }
  });
});
