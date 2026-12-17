import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiSearchField } from './search-field';
import { SEARCH_FIELD_LOOKS } from './search-field.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.4): the
 * search field rendered once in every context, read back from the
 * attributes its stylesheet and the bars key on, each cell checked against
 * the table itself.
 */

function stamped(field: HTMLElement) {
  return {
    context: field.dataset['uiContext'],
    controlSize: field.dataset['controlSize'],
    fill: field.hasAttribute('data-fill'),
    glass: field.hasAttribute('data-glass'),
  };
}

const SEARCH =
  '<ui-search-field uiPlaceholder="Търси" uiDismissLabel="Затвори" />';

describe('ui-search-field · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: SEARCH,
      imports: [UiSearchField],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...SEARCH_FIELD_LOOKS[context],
      });
    }
  });

  it('fills a floating bar at its large rung, as the product wrote by hand', () => {
    const matrix = renderInEachContext({
      template: SEARCH,
      imports: [UiSearchField],
      contexts: ['floatingBar', 'content'],
    });

    expect(stamped(matrix.at('floatingBar'))).toMatchObject({
      controlSize: 'large',
      fill: true,
    });
    expect(stamped(matrix.at('content'))).toMatchObject({
      controlSize: 'regular',
      fill: false,
    });
  });

  it('stands on glass in a floating bar only, its ✕ a glass disc there (≙ iOS 26’s toolbar search)', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-search-field uiPlaceholder="Търси" uiDismissLabel="Затвори" />',
      imports: [UiSearchField],
    });

    for (const context of matrix.contexts) {
      const host = matrix.at(context);
      const glass = context === 'floatingBar';
      // eslint-disable-next-line security/detect-object-injection -- a context from the matrix, a key of the table.
      expect(SEARCH_FIELD_LOOKS[context].glass).toBe(glass);
      expect(host.hasAttribute('data-glass')).toBe(glass);
      const dismiss = host.querySelector(
        '.ui-search-field__dismiss',
      ) as HTMLElement;
      expect(dismiss.dataset['buttonStyle']).toBe(glass ? 'glass' : 'bordered');
    }
  });

  it('keeps the glass the place’s: no input turns it off, a theme’s looks may', () => {
    const written = renderInEachContext({
      template:
        '<ui-search-field uiControlSize="regular" [uiFill]="false" uiPlaceholder="Търси" />',
      imports: [UiSearchField],
      contexts: ['floatingBar'],
    });
    expect(stamped(written.at('floatingBar'))).toMatchObject({
      controlSize: 'regular',
      fill: false,
      glass: true,
    });

    const themed = renderInEachContext({
      template: SEARCH,
      imports: [UiSearchField],
      contexts: ['floatingBar'],
      providers: [
        provideUiLooks({ searchField: { floatingBar: { glass: false } } }),
      ],
    });
    expect(stamped(themed.at('floatingBar')).glass).toBe(false);
  });

  it('sizes its text and its ✕ at the rung it resolved, and keeps its text bordered in a form', () => {
    const matrix = renderInEachContext({
      template: SEARCH,
      imports: [UiSearchField],
    });

    for (const context of matrix.contexts) {
      const host = matrix.at(context);
      const text = host.querySelector('input') as HTMLElement;
      const dismiss = host.querySelector(
        '.ui-search-field__dismiss',
      ) as HTMLElement;
      expect(text.dataset['controlSize']).toBe(
        SEARCH_FIELD_LOOKS[context].controlSize,
      );
      expect(dismiss.dataset['controlSize']).toBe(
        SEARCH_FIELD_LOOKS[context].controlSize,
      );
      // The capsule is the search field's anatomy, wherever it stands.
      expect(text.dataset['textFieldStyle']).toBe('roundedBorder');
    }
  });

  it('lets an input written on the field win everywhere', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-search-field uiControlSize="small" [uiFill]="false" uiPlaceholder="Търси" />',
      imports: [UiSearchField],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toMatchObject({
        controlSize: 'small',
        fill: false,
      });
    }
  });

  it('reads a static `uiFill` as on', () => {
    const matrix = renderInEachContext({
      template: '<ui-search-field uiFill uiPlaceholder="Търси" />',
      imports: [UiSearchField],
      contexts: ['content'],
    });

    expect(stamped(matrix.at('content')).fill).toBe(true);
  });

  it('takes a size set around it, and a theme’s looks over the table', () => {
    const around = renderInEachContext({
      template: `<div uiControlSize="small">${SEARCH}</div>`,
      imports: [UiSearchField, UiControlSizeDirective],
      select: 'ui-search-field',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context)).controlSize).toBe('small');
    }

    const themed = renderInEachContext({
      template: SEARCH,
      imports: [UiSearchField],
      providers: [
        provideUiLooks({ searchField: { topBar: { controlSize: 'large' } } }),
      ],
    });
    expect(stamped(themed.at('topBar'))).toEqual({
      context: 'topBar',
      controlSize: 'large',
      fill: SEARCH_FIELD_LOOKS.topBar.fill,
      glass: SEARCH_FIELD_LOOKS.topBar.glass,
    });
  });
});
