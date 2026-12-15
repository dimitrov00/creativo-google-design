import {
  UI_CONTEXTS,
  UiLabelStyleDirective,
  provideUiLooks,
  type UiContext,
} from '@creativo/ui/environment';
import {
  UiContextStage,
  renderInEachContext,
} from '@creativo/ui/environment/testing';
import { UiLabel } from './label';
import { LABEL_LOOKS } from './label.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.2): the
 * label rendered once in every context, read back from the attributes it
 * stamps. Each cell is checked against the table itself, so the table and
 * the element cannot drift apart.
 */

/** What a label says about itself, and whether its title is hidden. */
function stamped(label: HTMLElement) {
  const title = label.querySelector<HTMLElement>('.ui-label__title');
  return {
    context: label.dataset['uiContext'],
    labelStyle: label.dataset['labelStyle'],
    titleHidden: title?.hasAttribute('data-visually-hidden') ?? null,
  };
}

const expected = (context: UiContext) => ({
  context,
  labelStyle: LABEL_LOOKS[context].labelStyle,
  titleHidden: LABEL_LOOKS[context].labelStyle === 'iconOnly',
});

describe('ui-label · where it stands', () => {
  it('takes the table’s style in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<ui-label uiIcon="action.add">Добави</ui-label>',
      imports: [UiLabel],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual(expected(context));
    }
  });

  it('shows the glyph alone in a bar and both in plain content', () => {
    const matrix = renderInEachContext({
      template: '<ui-label uiIcon="action.add">Добави</ui-label>',
      imports: [UiLabel],
      contexts: ['content', 'topBar', 'bottomBar', 'listRow'],
    });

    expect(stamped(matrix.at('content')).labelStyle).toBe('titleAndIcon');
    expect(stamped(matrix.at('topBar')).labelStyle).toBe('iconOnly');
    expect(stamped(matrix.at('bottomBar')).labelStyle).toBe('iconOnly');
    expect(stamped(matrix.at('listRow')).labelStyle).toBe('titleAndIcon');
  });

  it('keeps its title in the accessibility tree where it shows the glyph alone', () => {
    const matrix = renderInEachContext({
      template: '<ui-label uiIcon="sheet.close">Затвори</ui-label>',
      imports: [UiLabel],
      contexts: ['topBar'],
    });
    const label = matrix.at('topBar');
    const title = label.querySelector<HTMLElement>('.ui-label__title');

    // Visually hidden, never `aria-hidden` and never removed: it is the name.
    expect(title?.textContent?.trim()).toBe('Затвори');
    expect(title?.hasAttribute('data-visually-hidden')).toBe(true);
    expect(title?.closest('[aria-hidden="true"]')).toBeNull();
    // The glyph is decoration.
    expect(label.querySelector('ui-icon')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('lets its own `uiLabelStyle` win everywhere', () => {
    for (const style of ['titleAndIcon', 'iconOnly', 'titleOnly'] as const) {
      const matrix = renderInEachContext({
        template: `<ui-label uiIcon="action.add" uiLabelStyle="${style}">Добави</ui-label>`,
        imports: [UiLabel],
      });
      for (const context of matrix.contexts) {
        expect(stamped(matrix.at(context))).toEqual({
          context,
          labelStyle: style,
          titleHidden: style === 'iconOnly',
        });
      }
    }
  });

  it('takes a style set around it over the table, and its own over that', () => {
    const around = renderInEachContext({
      template:
        '<div uiLabelStyle="titleOnly"><ui-label uiIcon="action.add">Добави</ui-label></div>',
      imports: [UiLabel, UiLabelStyleDirective],
      select: 'ui-label',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context)).labelStyle).toBe('titleOnly');
    }

    const own = renderInEachContext({
      template:
        '<div uiLabelStyle="titleOnly"><ui-label uiIcon="action.add" uiLabelStyle="iconOnly">Добави</ui-label></div>',
      imports: [UiLabel, UiLabelStyleDirective],
      select: 'ui-label',
    });
    for (const context of own.contexts) {
      expect(stamped(own.at(context)).labelStyle).toBe('iconOnly');
    }
  });

  it('asks where it stands again under `uiLabelStyle="automatic"`, on it or around it', () => {
    const own = renderInEachContext({
      template:
        '<ui-label uiIcon="action.add" uiLabelStyle="automatic">Добави</ui-label>',
      imports: [UiLabel],
    });
    const around = renderInEachContext({
      template:
        '<div uiLabelStyle="automatic"><ui-label uiIcon="action.add">Добави</ui-label></div>',
      imports: [UiLabel, UiLabelStyleDirective],
      select: 'ui-label',
    });
    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context))).toEqual(expected(context));
      expect(stamped(around.at(context))).toEqual(expected(context));
    }
  });

  it('forgets a style set above it inside a menu, an alert or a tab bar, and keeps it elsewhere', () => {
    const matrix = renderInEachContext({
      template: `<div uiLabelStyle="iconOnly">
        @for (inner of ['menu', 'alert', 'tabBar', 'card', 'listRow']; track inner) {
          <ui-context-stage [uiContext]="inner" [attr.data-inner]="inner">
            <ui-label uiIcon="action.add">Добави</ui-label>
          </ui-context-stage>
        }
      </div>`,
      imports: [UiLabel, UiLabelStyleDirective, UiContextStage],
      contexts: ['content'],
      select: 'div',
    });
    const styleIn = (inner: UiContext) =>
      matrix
        .at('content')
        .querySelector<HTMLElement>(`[data-inner="${inner}"] ui-label`)
        ?.dataset['labelStyle'];

    for (const inner of ['menu', 'alert', 'tabBar'] as const) {
      // Never what was set above: the table's own.
      expect(LABEL_LOOKS[inner].labelStyle).not.toBe('iconOnly');
      expect(styleIn(inner)).toBe(LABEL_LOOKS[inner].labelStyle);
    }
    expect(styleIn('card')).toBe('iconOnly');
    expect(styleIn('listRow')).toBe('iconOnly');
  });

  it('takes a theme’s looks over the table, entry by entry', () => {
    const matrix = renderInEachContext({
      template: '<ui-label uiIcon="action.add">Добави</ui-label>',
      imports: [UiLabel],
      providers: [
        provideUiLooks({
          label: { topBar: { labelStyle: 'titleAndIcon' } },
        }),
      ],
    });

    expect(stamped(matrix.at('topBar')).labelStyle).toBe('titleAndIcon');
    for (const context of UI_CONTEXTS.filter((c) => c !== 'topBar')) {
      expect(stamped(matrix.at(context))).toEqual(expected(context));
    }
  });

  it('draws the glyph it is given, by key or projected, before its title', () => {
    const byKey = renderInEachContext({
      template: '<ui-label uiIcon="action.add">Добави</ui-label>',
      imports: [UiLabel],
      contexts: ['content'],
    }).at('content');
    expect(byKey.querySelector('ui-icon')?.getAttribute('data-name')).toBe(
      'action.add',
    );

    const projected = renderInEachContext({
      template:
        '<ui-label><span uiLabelIcon class="mark">★</span>Любими</ui-label>',
      imports: [UiLabel],
      contexts: ['content'],
    }).at('content');
    expect(projected.querySelector('ui-icon')).toBeNull();
    const children = Array.from(projected.children);
    expect(children.map((child) => child.className)).toEqual([
      'mark',
      'ui-label__title',
    ]);
    expect(
      projected.querySelector('.ui-label__title')?.textContent?.trim(),
    ).toBe('Любими');
  });
});
