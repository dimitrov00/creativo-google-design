import {
  UI_CONTEXTS,
  UI_DEFAULT_ENVIRONMENT,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiProgressView } from './progress-view';
import {
  PROGRESS_VIEW_LOOKS,
  resolveProgressViewLook,
} from './progress-view.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.11): the
 * spinner rendered once in every context, read back from the attributes the
 * stylesheet keys on, and checked against the table itself.
 */

/** What the stylesheet reads off a progress view. */
function stamped(view: HTMLElement) {
  return {
    context: view.dataset['uiContext'],
    controlSize: view.dataset['controlSize'],
  };
}

describe('ui-progress-view · where it stands', () => {
  it('takes the table’s size in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<ui-progress-view />',
      imports: [UiProgressView],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        controlSize: PROGRESS_VIEW_LOOKS[context].controlSize,
      });
    }
  });

  it('turns small in a top bar and beside a row’s words, regular in content', () => {
    const matrix = renderInEachContext({
      template: '<ui-progress-view />',
      imports: [UiProgressView],
      contexts: ['content', 'topBar', 'listRow'],
    });

    expect(stamped(matrix.at('content')).controlSize).toBe('regular');
    expect(stamped(matrix.at('topBar')).controlSize).toBe('small');
    expect(stamped(matrix.at('listRow')).controlSize).toBe('small');
  });

  it('lets a size written on it win everywhere, and a size set around it win over the table', () => {
    const own = renderInEachContext({
      template: '<ui-progress-view uiControlSize="large" />',
      imports: [UiProgressView],
    });
    const around = renderInEachContext({
      template: '<div uiControlSize="large"><ui-progress-view /></div>',
      imports: [UiProgressView, UiControlSizeDirective],
      select: 'ui-progress-view',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).controlSize).toBe('large');
      expect(stamped(around.at(context)).controlSize).toBe('large');
    }
  });

  it('keeps its bar a bar: the determinate form stamps the size it resolved and draws its rail', () => {
    const matrix = renderInEachContext({
      template: '<ui-progress-view [uiValue]="0.4" uiLabel="Качване" />',
      imports: [UiProgressView],
      contexts: ['content', 'listRow'],
    });

    for (const context of matrix.contexts) {
      const view = matrix.at(context);
      expect(view.hasAttribute('data-determinate')).toBe(true);
      expect(stamped(view).controlSize).toBe(
        PROGRESS_VIEW_LOOKS[context].controlSize,
      );
    }
  });

  it('takes a theme’s looks over the table', () => {
    const matrix = renderInEachContext({
      template: '<ui-progress-view />',
      imports: [UiProgressView],
      providers: [
        provideUiLooks({
          progressView: { topBar: { controlSize: 'regular' } },
        }),
      ],
    });

    expect(stamped(matrix.at('topBar')).controlSize).toBe('regular');
    for (const context of UI_CONTEXTS.filter((c) => c !== 'topBar')) {
      expect(stamped(matrix.at(context)).controlSize).toBe(
        PROGRESS_VIEW_LOOKS[context].controlSize,
      );
    }
  });
});

describe('resolveProgressViewLook', () => {
  it('is pure, and takes the input, then the environment, then the look', () => {
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      controlSize: 'large',
    } as const;
    const once = resolveProgressViewLook(
      { controlSize: undefined },
      environment,
      PROGRESS_VIEW_LOOKS.topBar,
    );
    expect(once).toEqual({ controlSize: 'large' });
    expect(
      resolveProgressViewLook(
        { controlSize: undefined },
        environment,
        PROGRESS_VIEW_LOOKS.topBar,
      ),
    ).toEqual(once);
    expect(environment).toEqual({
      ...UI_DEFAULT_ENVIRONMENT,
      controlSize: 'large',
    });
    expect(
      resolveProgressViewLook(
        { controlSize: 'small' },
        environment,
        PROGRESS_VIEW_LOOKS.content,
      ),
    ).toEqual({ controlSize: 'small' });
    expect(
      resolveProgressViewLook(
        { controlSize: undefined },
        UI_DEFAULT_ENVIRONMENT,
        PROGRESS_VIEW_LOOKS.listRow,
      ),
    ).toEqual({ controlSize: 'small' });
  });
});
