import { TestBed } from '@angular/core/testing';
import { UI_CONTEXTS, provideUiLooks } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { MATERIAL_GLYPHS } from '../material/material-glyphs.generated';
import {
  UI_ICON_ALIASES,
  filledVariantOf,
  isUiIconName,
} from '../manifest/icon-vocabulary';
import { provideUiIcons } from '../registry/icon-registry.service';
import { UiIcon } from './icon';
import { ICON_LOOKS } from './icon.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.2, § 5.12): a
 * glyph rendered once in every context, read back from the attributes it
 * stamps and the artwork it drew. Each cell is checked against the table.
 */

/** What a glyph says about itself. */
function stamped(icon: HTMLElement) {
  return {
    context: icon.dataset['uiContext'],
    scale: icon.dataset['scale'] ?? null,
    symbolVariant: icon.dataset['symbolVariant'] ?? 'none',
  };
}

const pathIn = (icon: HTMLElement): string | null | undefined =>
  icon.querySelector('svg path')?.getAttribute('d');

describe('ui-icon · where it stands', () => {
  it('takes the table’s look in every context with nothing written', () => {
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" />',
      imports: [UiIcon],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        scale: ICON_LOOKS[context].scale,
        symbolVariant: ICON_LOOKS[context].symbolVariant,
      });
    }
  });

  it('takes the filled variant on the large step in a tab bar, and nothing elsewhere', () => {
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" />',
      imports: [UiIcon],
    });

    expect(stamped(matrix.at('tabBar'))).toMatchObject({
      scale: 'large',
      symbolVariant: 'fill',
    });
    for (const context of UI_CONTEXTS.filter((c) => c !== 'tabBar')) {
      expect(stamped(matrix.at(context))).toMatchObject({
        scale: null,
        symbolVariant: 'none',
      });
    }
    // The intent stays what the caller wrote.
    expect(matrix.at('tabBar').dataset['name']).toBe('tab.home');
  });

  it('draws `<intent>.fill` in a tab bar, and the intent itself elsewhere', () => {
    // A manifest (here, an override) gives the filled tab its own artwork.
    TestBed.configureTestingModule({
      providers: [provideUiIcons({ 'tab.home.fill': 'cancel' })],
    });
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" />',
      imports: [UiIcon],
      contexts: ['content', 'topBar', 'tabBar'],
    });

    expect(pathIn(matrix.at('tabBar'))).toBe(MATERIAL_GLYPHS['cancel']);
    expect(pathIn(matrix.at('content'))).toBe(MATERIAL_GLYPHS['storefront']);
    expect(pathIn(matrix.at('topBar'))).toBe(MATERIAL_GLYPHS['storefront']);
  });

  it('draws the intent itself in a tab bar when the vocabulary has no filled sibling', () => {
    expect(filledVariantOf('action.add')).toBeNull();
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="action.add" />',
      imports: [UiIcon],
      contexts: ['content', 'tabBar'],
    });

    expect(pathIn(matrix.at('tabBar'))).toBe(pathIn(matrix.at('content')));
    expect(matrix.at('tabBar').hasAttribute('data-missing')).toBe(false);
  });

  it('lets its own `uiScale` win in a tab bar', () => {
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" uiScale="small" />',
      imports: [UiIcon],
      contexts: ['tabBar', 'content'],
    });

    expect(stamped(matrix.at('tabBar')).scale).toBe('small');
    expect(stamped(matrix.at('content')).scale).toBe('small');
  });

  it('takes a theme’s looks over the table', () => {
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" />',
      imports: [UiIcon],
      contexts: ['tabBar', 'topBar'],
      providers: [
        provideUiLooks({
          icon: {
            tabBar: { scale: 'medium' },
            topBar: { symbolVariant: 'fill' },
          },
        }),
      ],
    });

    expect(stamped(matrix.at('tabBar'))).toMatchObject({
      scale: 'medium',
      symbolVariant: 'fill',
    });
    expect(stamped(matrix.at('topBar'))).toMatchObject({
      scale: null,
      symbolVariant: 'fill',
    });
  });
});

describe('the filled-variant convention', () => {
  it('names each `.fill` sibling after a known intent, one segment deeper', () => {
    const fills = Object.keys(UI_ICON_ALIASES).filter((key) =>
      key.endsWith('.fill'),
    );
    expect(fills.length).toBeGreaterThan(0);
    for (const key of fills) {
      const intent = key.slice(0, -'.fill'.length);
      expect(isUiIconName(intent)).toBe(true);
      expect(filledVariantOf(intent as never)).toBe(key);
    }
  });

  it('gives every tab its filled sibling, so the tab bar draws one for each', () => {
    for (const tab of [
      'tab.home',
      'tab.visits',
      'tab.profile',
      'tab.schedule',
      'tab.analytics',
    ] as const) {
      expect(filledVariantOf(tab)).toBe(`${tab}.fill`);
    }
  });
});
