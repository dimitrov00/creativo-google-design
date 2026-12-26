import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UI_ELEMENTS } from '@creativo/showcase/catalog/ui-elements.generated';

import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { SAMPLE_THEME_LOOKS, ScSampleTheme } from './sample-theme';

/*
 * THE SAMPLE THEME RESTYLES A CONTEXT FROM ITS TWO PLACES ONLY: its looks,
 * through `provideUiLooks`, and its sheet, which keeps the context sheet's
 * rules (libs/ui/support/tokens/theme-contexts.css) under the one prefix the page
 * scopes it to — a block names one element's class and one context the
 * looks name, turns only the knobs that element documents (its `@uiCssVar`
 * tags, as the element index lists them), sets tokens only, and sits in
 * `sys-tokens`.
 */
@Component({
  imports: [ScSampleTheme, UiButton, UiListGroup, UiListRow, UiToolbar],
  template: `
    <sc-sample-theme [scOn]="on">
      <ui-toolbar><button uiButton data-at="bar">Добави</button></ui-toolbar>
      <ui-list-group>
        <ui-list-row>
          Брада
          <button uiButton uiTrailing data-at="row">Добави</button>
        </ui-list-row>
      </ui-list-group>
      <button uiButton data-at="content">Добави</button>
    </sc-sample-theme>
  `,
})
class HostComponent {
  on = false;
}

/** The element index's names for the classes the sheet may name. */
const ELEMENT_OF: Readonly<Record<string, string>> = {
  'ui-button': 'uiButton',
  'ui-list-row': 'ui-list-row',
};

// The build may drop an attribute value's quotes (`[data-ui-context=topBar]`).
const SELECTOR =
  /^\[data-sample-theme\] \.(ui-[a-z-]+)\[data-ui-context='?(\w+)'?\]((?:\[data-[a-z-]+(?:='?[\w-]+'?)?\])*)$/;
const VALUE = /^(?:0|var\(--(?:sys|control)-[\w-]+\))$/;

function knobsOf(className: string): readonly string[] {
  const element = UI_ELEMENTS.find(
    (entry) => entry.name === ELEMENT_OF[className],
  );
  return element?.cssVars.map((knob) => knob.name) ?? [];
}

describe('ScSampleTheme', () => {
  function render(on: boolean) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.on = on;
    fixture.detectChanges();
    const at = (where: string): HTMLElement =>
      fixture.nativeElement.querySelector(`[data-at="${where}"]`);
    return { fixture, at };
  }

  it('changes no look while it is off', () => {
    const { fixture, at } = render(false);
    expect(
      fixture.nativeElement.querySelector('[data-sample-theme]'),
    ).toBeNull();
    expect(at('bar').getAttribute('data-button-style')).not.toBe('glass');
    expect(at('row').getAttribute('data-button-style')).not.toBe('plain');
  });

  it('on, gives the bar glass and the row plain, and leaves the content as it was', () => {
    const off = render(false).at('content').getAttribute('data-button-style');
    const { fixture, at } = render(true);
    expect(
      fixture.nativeElement.querySelector('[data-sample-theme]'),
    ).not.toBeNull();
    expect(at('bar').getAttribute('data-button-style')).toBe('glass');
    expect(at('row').getAttribute('data-button-style')).toBe('plain');
    expect(at('content').getAttribute('data-button-style')).toBe(off);
  });

  describe('its sheet', () => {
    function sheet(): string {
      render(true);
      return [...document.querySelectorAll('style')]
        .map((style) => style.textContent ?? '')
        .filter((text) => text.includes('[data-sample-theme]'))
        .join('\n')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ');
    }

    function blocksOf(css: string) {
      const start = css.indexOf('@layer sys-tokens');
      expect(start, 'the blocks sit in sys-tokens').toBeGreaterThanOrEqual(0);
      const layer = css.slice(css.indexOf('{', start) + 1);
      return [...layer.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
        ([, head, body]) => ({
          selectors: (head ?? '').split(',').map((one) => one.trim()),
          declarations: (body ?? '')
            .split(';')
            .map((one) => one.trim())
            .filter(Boolean)
            .map((one) => one.split(/:\s*/)),
        }),
      );
    }

    it('names one element and one context its looks name, under the prefix, and turns only that element’s knobs, to tokens', () => {
      const blocks = blocksOf(sheet());
      expect(blocks.length).toBeGreaterThan(0);
      const contexts = Object.keys(SAMPLE_THEME_LOOKS.button ?? {});
      for (const block of blocks) {
        for (const selector of block.selectors) {
          const match = SELECTOR.exec(selector);
          expect(match, selector).not.toBeNull();
          const className = match?.[1] ?? '';
          expect(contexts, selector).toContain(match?.[2]);
          const knobs = knobsOf(className);
          expect(knobs.length, `${className} documents knobs`).toBeGreaterThan(
            0,
          );
          for (const [knob, value] of block.declarations) {
            expect(knobs, `${selector} ${knob}`).toContain(knob);
            expect(value, `${selector} ${knob}`).toMatch(VALUE);
          }
        }
      }
    });
  });
});
