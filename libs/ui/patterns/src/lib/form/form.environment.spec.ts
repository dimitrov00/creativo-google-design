import { TestBed } from '@angular/core/testing';
import {
  UiBackdropDirective,
  UiControlSizeDirective,
} from '@creativo/ui/environment';
import {
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiForm } from './form';

describe('UiForm — where its content stands', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives its content form wherever it stands, stamped from the one signal', () => {
    const matrix = renderInEachContext({
      template:
        '<form uiForm><label data-testid="label">Име <input data-testid="field" /></label></form>',
      imports: [UiForm],
      contexts: ['content', 'card', 'list'],
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const container = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiForm);
      expect(container.environment().context).toBe('form');
      expect(element.dataset['uiProvides']).toBe('form');
      expect(element.classList).toContain('ui-form');
      for (const inside of ['label', 'field']) {
        expect(
          uiEnvironmentAt(
            matrix.fixture,
            `[data-ui-cell="${context}"] [data-testid="${inside}"]`,
          ),
        ).toEqual(container.environment());
      }
      // Its own element stands where it is put.
      expect(
        uiEnvironmentAt(matrix.fixture, `[data-ui-cell="${context}"] > *`)
          .context,
      ).toBe(context);
    }
  });

  it('keeps what is behind it and the styles a caller set above it: a form resets nothing', () => {
    const matrix = renderInEachContext({
      template:
        '<div uiControlSize="large" uiBackdrop="media"><form uiForm><span data-testid="inside"></span></form></div>',
      imports: [UiForm, UiControlSizeDirective, UiBackdropDirective],
      contexts: ['content'],
      select: 'form',
    });
    const inside = uiEnvironmentAt(
      matrix.fixture,
      '[data-ui-cell="content"] [data-testid="inside"]',
    );
    expect(inside).toMatchObject({
      context: 'form',
      backdrop: 'media',
      controlSize: 'large',
    });
  });

  it('is a directive on the native form, never on another element', () => {
    const matrix = renderInEachContext({
      template: '<div uiForm><span data-testid="inside"></span></div>',
      imports: [UiForm],
      contexts: ['card'],
    });
    expect(
      uiEnvironmentAt(
        matrix.fixture,
        '[data-ui-cell="card"] [data-testid="inside"]',
      ).context,
    ).toBe('card');
    expect(matrix.at('card').dataset['uiProvides']).toBeUndefined();
  });
});
