import { TestBed } from '@angular/core/testing';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiSectionHeader } from './section-header';

describe('UiSectionHeader — where its content stands', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives its content sectionHeader wherever it stands, stamped from the one signal', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-section-header><h2 data-testid="inside">Услуги</h2></ui-section-header>',
      imports: [UiSectionHeader],
      contexts: ['content', 'card', 'list'],
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const container = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiSectionHeader);
      expect(container.environment().context).toBe('sectionHeader');
      expect(element.dataset['uiProvides']).toBe('sectionHeader');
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
