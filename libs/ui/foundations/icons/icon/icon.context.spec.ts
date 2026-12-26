import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  UI_CONTEXTS,
  UI_DEFAULT_ENVIRONMENT,
} from '../../environment/environment';
import {
  UiImageScaleDirective,
  UiSymbolVariantDirective,
} from '../../environment/environment-modifiers';
import { provideUiLooks } from '../../environment/looks';
import {
  UiContextStage,
  renderInEachContext,
} from '@creativo/ui/foundations/testing';
import { MATERIAL_GLYPHS } from '../material/material-glyphs.generated';
import {
  UI_ICON_ALIASES,
  isUiIconName,
  symbolVariantOf,
} from '../manifest/icon-vocabulary';
import { provideUiIcons } from '../registry/icon-registry.service';
import { UiIcon } from './icon';
import { ICON_LOOKS, resolveIconLook } from './icon.context';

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
    expect(symbolVariantOf('action.add', 'fill')).toBe('action.add');
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="action.add" />',
      imports: [UiIcon],
      contexts: ['content', 'tabBar'],
    });

    expect(pathIn(matrix.at('tabBar'))).toBe(pathIn(matrix.at('content')));
    expect(matrix.at('tabBar').hasAttribute('data-missing')).toBe(false);
  });

  it('lets its own `uiImageScale` win in a tab bar', () => {
    const matrix = renderInEachContext({
      template: '<ui-icon uiName="tab.home" uiImageScale="small" />',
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

/** Renders `template` with the icon, the two modifiers and the stage. */
function render(template: string, providers: readonly Provider[] = []) {
  const host = Component({
    selector: 'ui-test-icons',
    template,
    imports: [
      UiIcon,
      UiImageScaleDirective,
      UiSymbolVariantDirective,
      UiContextStage,
    ],
  })(class {});
  TestBed.configureTestingModule({ providers: [...providers] });
  const fixture = TestBed.createComponent<unknown>(host);
  fixture.detectChanges();
  const at = (id: string): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector(
      `#${id}`,
    ) as HTMLElement;
  return { fixture, at };
}

describe('ui-icon · what a caller set above it', () => {
  it('takes `[uiImageScale]` and `[uiSymbolVariant]` from any ancestor, the nearest winning', () => {
    TestBed.configureTestingModule({
      providers: [provideUiIcons({ 'tab.home.fill': 'cancel' })],
    });
    const { at } = render(`
      <section uiImageScale="large" uiSymbolVariant="fill">
        <ui-icon id="inside" uiName="tab.home" />
        <div uiImageScale="small" uiSymbolVariant="none">
          <ui-icon id="nearer" uiName="tab.home" />
        </div>
      </section>
      <ui-icon id="outside" uiName="tab.home" />`);

    expect(stamped(at('inside'))).toMatchObject({
      scale: 'large',
      symbolVariant: 'fill',
    });
    expect(pathIn(at('inside'))).toBe(MATERIAL_GLYPHS['cancel']);
    expect(stamped(at('nearer'))).toMatchObject({
      scale: 'small',
      symbolVariant: 'none',
    });
    expect(pathIn(at('nearer'))).toBe(MATERIAL_GLYPHS['storefront']);
    expect(stamped(at('outside'))).toMatchObject({
      scale: null,
      symbolVariant: 'none',
    });
    // The intent stays what the caller wrote, whichever cut it drew.
    expect(at('inside').dataset['name']).toBe('tab.home');
  });

  it('lets its own inputs beat a modifier above it', () => {
    const { at } = render(`
      <section uiImageScale="large" uiSymbolVariant="fill">
        <ui-icon id="own" uiName="tab.home" uiImageScale="small" uiSymbolVariant="none" />
      </section>`);

    expect(stamped(at('own'))).toMatchObject({
      scale: 'small',
      symbolVariant: 'none',
    });
  });

  it('binds its own inputs by the same name where the modifiers are not imported', () => {
    const host = Component({
      selector: 'ui-test-bare',
      template:
        '<ui-icon id="bare" uiName="tab.home" uiImageScale="medium" uiSymbolVariant="fill" />',
      imports: [UiIcon],
    })(class {});
    const fixture = TestBed.createComponent<unknown>(host);
    fixture.detectChanges();
    const icon = (fixture.nativeElement as HTMLElement).querySelector(
      '#bare',
    ) as HTMLElement;

    expect(stamped(icon)).toMatchObject({
      scale: 'medium',
      symbolVariant: 'fill',
    });
  });

  it('a modifier beats the theme and the table: the tab bar draws what a caller set inside it', () => {
    const { at } = render(
      `
      <ui-context-stage uiContext="tabBar">
        <ui-icon id="table" uiName="tab.home" />
        <div uiImageScale="small" uiSymbolVariant="none">
          <ui-icon id="modified" uiName="tab.home" />
        </div>
      </ui-context-stage>
      <ui-context-stage uiContext="topBar">
        <ui-icon id="themed" uiName="tab.home" />
        <div uiImageScale="large"><ui-icon id="over-theme" uiName="tab.home" /></div>
      </ui-context-stage>`,
      [provideUiLooks({ icon: { topBar: { scale: 'medium' } } })],
    );

    expect(stamped(at('table'))).toMatchObject({
      scale: 'large',
      symbolVariant: 'fill',
    });
    expect(stamped(at('modified'))).toMatchObject({
      scale: 'small',
      symbolVariant: 'none',
    });
    expect(stamped(at('themed')).scale).toBe('medium');
    expect(stamped(at('over-theme')).scale).toBe('large');
  });

  it('a menu, an alert and the tab bar clear what a caller set above them', () => {
    const { at } = render(`
      <div uiImageScale="small" uiSymbolVariant="fill">
        <ui-context-stage uiContext="menu"><ui-icon id="menu" uiName="tab.home" /></ui-context-stage>
        <ui-context-stage uiContext="alert"><ui-icon id="alert" uiName="tab.home" /></ui-context-stage>
        <ui-context-stage uiContext="tabBar"><ui-icon id="tab" uiName="tab.home" /></ui-context-stage>
        <ui-context-stage uiContext="card"><ui-icon id="card" uiName="tab.home" /></ui-context-stage>
      </div>`);

    for (const id of ['menu', 'alert']) {
      expect(stamped(at(id))).toMatchObject({
        scale: null,
        symbolVariant: 'none',
      });
    }
    // The tab bar's own look, not the caller's.
    expect(stamped(at('tab'))).toMatchObject({
      scale: 'large',
      symbolVariant: 'fill',
    });
    expect(stamped(at('card'))).toMatchObject({
      scale: 'small',
      symbolVariant: 'fill',
    });
  });
});

describe('resolveIconLook', () => {
  const PLAIN = ICON_LOOKS.content;
  const NONE = { scale: undefined, symbolVariant: undefined } as const;

  it('reads the input, then the environment, then the look', () => {
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      imageScale: 'medium',
      symbolVariant: 'fill',
    } as const;
    expect(resolveIconLook(NONE, UI_DEFAULT_ENVIRONMENT, PLAIN)).toEqual({
      scale: null,
      symbolVariant: 'none',
    });
    expect(resolveIconLook(NONE, environment, PLAIN)).toEqual({
      scale: 'medium',
      symbolVariant: 'fill',
    });
    expect(
      resolveIconLook(
        { scale: 'small', symbolVariant: 'none' },
        environment,
        ICON_LOOKS.tabBar,
      ),
    ).toEqual({ scale: 'small', symbolVariant: 'none' });
    expect(
      resolveIconLook(NONE, UI_DEFAULT_ENVIRONMENT, ICON_LOOKS.tabBar),
    ).toEqual({ scale: 'large', symbolVariant: 'fill' });
  });

  it('is pure: the same answer twice, and no input changed', () => {
    const inputs = { scale: 'large', symbolVariant: undefined } as const;
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      symbolVariant: 'fill',
    } as const;
    const once = resolveIconLook(inputs, environment, PLAIN);
    expect(resolveIconLook(inputs, environment, PLAIN)).toEqual(once);
    expect(inputs).toEqual({ scale: 'large', symbolVariant: undefined });
    expect(environment).toEqual({
      ...UI_DEFAULT_ENVIRONMENT,
      symbolVariant: 'fill',
    });
    expect(PLAIN).toEqual({ scale: null, symbolVariant: 'none' });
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
      expect(symbolVariantOf(intent as never, 'fill')).toBe(key);
      expect(symbolVariantOf(intent as never, 'none')).toBe(intent);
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
      expect(symbolVariantOf(tab, 'fill')).toBe(`${tab}.fill`);
    }
  });
});
