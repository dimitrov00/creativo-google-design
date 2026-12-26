import { TestBed } from '@angular/core/testing';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiNotice } from './notice';

/*
 * SwiftUI has no notice, so it is no context: it writes its action's style
 * once inside itself, as a custom SwiftUI view would (`.buttonStyle`,
 * `.tint`, `.controlSize`), and everything inside it stands where the notice
 * stands.
 */
describe('UiNotice — what its content stands in', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives its content the accent’s bordered button at 44, and stands it where the notice stands', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-notice><p uiNoticeTitle data-testid="title">Затворено</p><p data-testid="inside">Днес</p><div uiNoticeActions>' +
        '<button type="button" uiButton data-testid="action">Добре</button>' +
        '<button type="button" uiButton uiPrimaryAction data-testid="primary">Потвърди</button>' +
        '<button type="button" uiButton uiButtonStyle="bordered" data-testid="named">Опитай пак</button>' +
        '<button type="button" uiButton uiTint="neutral" data-testid="neutral">Опитай пак</button>' +
        '</div></ui-notice>',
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
        tint: 'accent',
        controlSize: 'regular',
      });
      // No context of its own, so nothing to stamp as provided, and where
      // it stands is not stamped either: no place steps its fill (a caller
      // who needs another fill sets `--ui-notice-fill` on its own element).
      expect(element.hasAttribute('data-ui-provides')).toBe(false);
      expect(element.hasAttribute('data-ui-context')).toBe(false);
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
      // Its actions draw the accent's bordered button at 44 (owner ruling
      // R11: one retry everywhere): the automatic one, the primary one,
      // and one that names `bordered` without a tint (the notice's
      // `.tint(.accentColor)` reaches it, as SwiftUI's would). The accent
      // stamps no tint: it is the bordered style's own.
      for (const testId of ['action', 'primary', 'named']) {
        const action = element.querySelector<HTMLElement>(
          `[data-testid="${testId}"]`,
        );
        expect(action?.dataset).toMatchObject({
          uiContext: context,
          buttonStyle: 'bordered',
          controlSize: 'regular',
        });
        expect(action?.dataset['tint']).toBeUndefined();
      }
      // A caller who wants the gray chip says so on the button
      // (`uiTint="neutral"`, ≙ `.tint(.gray)` on the one view).
      const neutral = element.querySelector<HTMLElement>(
        '[data-testid="neutral"]',
      );
      expect(neutral?.dataset).toMatchObject({
        uiContext: context,
        buttonStyle: 'bordered',
        tint: 'neutral',
        controlSize: 'regular',
      });
    }
  });
});
