import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { UiImageScale } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiIcon } from './icon';
import { MATERIAL_GLYPHS } from '../material/material-glyphs.generated';
import { UiIconAsset } from '../manifest/icon-manifest';
import { UiIconName } from '../manifest/icon-vocabulary';
import {
  UI_ICON_REPORTER,
  UiIconDiagnostic,
  provideUiIcons,
} from '../registry/icon-registry.service';

@Component({
  imports: [UiIcon],
  template: `<ui-icon uiName="appointment.book" [uiImageScale]="scale()" />`,
})
class HostComponent {
  readonly scale = signal<UiImageScale | undefined>('medium');
}

@Component({
  imports: [UiIcon],
  template: `<ui-icon [uiName]="name()" [uiLabel]="label()" />`,
})
class DefaultHostComponent {
  readonly name = signal<UiIconName>('sheet.close');
  readonly label = signal<string | null>(null);
}

const pathOf = (glyph: string) => MATERIAL_GLYPHS[glyph];

describe('UiIcon', () => {
  let fixture: ComponentFixture<HostComponent>;
  const diagnostics: UiIconDiagnostic[] = [];

  beforeEach(async () => {
    diagnostics.length = 0;
    await TestBed.configureTestingModule({
      imports: [HostComponent, DefaultHostComponent],
      providers: [
        {
          provide: UI_ICON_REPORTER,
          useValue: { report: (d: UiIconDiagnostic) => diagnostics.push(d) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  const svgOf = (f: ComponentFixture<unknown>): SVGSVGElement | null =>
    (f.nativeElement as HTMLElement).querySelector('svg.ui-icon__glyph');
  const dOf = (f: ComponentFixture<unknown>): string | null | undefined =>
    svgOf(f)?.querySelector('path')?.getAttribute('d');

  it('renders the semantic key as inline SVG path data from the Material table', () => {
    fixture.detectChanges();
    const svg = svgOf(fixture);
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('viewBox')).toBe('0 -960 960 960');
    expect(svg?.getAttribute('fill')).toBe('currentColor');
    // 'appointment.book' is an INTENT — the artwork comes from the registry.
    expect(dOf(fixture)).toBe(pathOf('calendar_month'));
    // No text node: nothing to flash while a font loads.
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('');
  });

  it('tracks semantic-name changes through the registry', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.detectChanges();
    expect(dOf(f)).toBe(pathOf('close'));

    f.componentInstance.name.set('location.directions');
    f.detectChanges();
    expect(dOf(f)).toBe(pathOf('near_me'));
  });

  it('stamps the intent on the host so CSS can address it', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('ui-icon');
    expect(el.getAttribute('data-name')).toBe('appointment.book');
  });

  it('is decorative by default and labelled on request', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement.querySelector('ui-icon');
    expect(el.classList.contains('ui-icon')).toBe(true);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);

    f.componentInstance.label.set('Затвори');
    f.detectChanges();
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Затвори');
  });

  it('defaults UNSCALED: no data-scale attribute, glyph rides the current font', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement.querySelector('ui-icon');
    expect(el.hasAttribute('data-scale')).toBe(false);
  });

  it('stamps every fixed-ladder step and un-stamps when unset', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('ui-icon');
    expect(el.getAttribute('data-scale')).toBe('medium');
    fixture.componentInstance.scale.set('small');
    fixture.detectChanges();
    expect(el.getAttribute('data-scale')).toBe('small');
    fixture.componentInstance.scale.set('large');
    fixture.detectChanges();
    expect(el.getAttribute('data-scale')).toBe('large');
    fixture.componentInstance.scale.set(undefined);
    fixture.detectChanges();
    expect(el.hasAttribute('data-scale')).toBe(false);
  });

  it('renders a vector (non-Material) key with its own presentation attributes', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.componentInstance.name.set('social.instagram');
    f.detectChanges();
    const paths = svgOf(f)?.querySelectorAll('path') ?? [];
    expect(paths.length).toBe(3);
    expect(paths[0]?.getAttribute('stroke')).toBe('currentColor');
    expect(paths[0]?.getAttribute('fill')).toBe('none');
    expect(paths[0]?.getAttribute('stroke-width')).toBe('2');
  });

  it('renders an alias as its target', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.componentInstance.name.set('gallery.grid');
    f.detectChanges();
    expect(dOf(f)).toBe(pathOf('grid_view'));
    const el: HTMLElement = f.nativeElement.querySelector('ui-icon');
    // The requested INTENT is what the DOM carries, not the alias target.
    expect(el.getAttribute('data-name')).toBe('gallery.grid');
  });

  it('never crashes on an unresolvable key: empty box, data-missing, one report', () => {
    const f = TestBed.createComponent(DefaultHostComponent);
    f.componentInstance.name.set('nope.nothing' as UiIconName);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement.querySelector('ui-icon');
    expect(svgOf(f)).toBeNull();
    expect(el.hasAttribute('data-missing')).toBe(true);
    expect(diagnostics).toEqual([
      expect.objectContaining({ code: 'icon-missing', key: 'nope.nothing' }),
    ]);
  });

  describe('overrides', () => {
    it('provideUiIcons remaps a semantic key without touching the vocabulary', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [DefaultHostComponent],
        providers: [provideUiIcons({ 'sheet.close': 'cancel' })],
      }).compileComponents();

      const f = TestBed.createComponent(DefaultHostComponent);
      f.detectChanges();
      expect(dOf(f)).toBe(pathOf('cancel'));

      // Un-remapped keys keep their vocabulary glyph.
      f.componentInstance.name.set('location.call');
      f.detectChanges();
      expect(dOf(f)).toBe(pathOf('call'));
    });

    it('later override layers win, and an override may carry raw vector data', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [DefaultHostComponent],
        providers: [
          provideUiIcons({ 'sheet.close': 'cancel' }),
          provideUiIcons({
            'sheet.close': {
              iconAsset: UiIconAsset.Vector,
              viewBox: '0 0 2 2',
              paths: [{ d: 'M0 0h2v2H0z' }],
            },
          }),
        ],
      }).compileComponents();

      const f = TestBed.createComponent(DefaultHostComponent);
      f.detectChanges();
      expect(svgOf(f)?.getAttribute('viewBox')).toBe('0 0 2 2');
      expect(dOf(f)).toBe('M0 0h2v2H0z');
    });
  });
});

/*
 * A TRAILING ACCESSORY'S BOUNDS HUG ITS INK (≙ an SF Symbol, whose bounds
 * hug its ink wherever it stands): the disclosure › and the pop-up ⌃⌄ give
 * back the Material square's trailing padding, measured from the bundled
 * artwork. Keyed on the intent alone — the glyph's own trait, never its
 * place.
 */
describe('icon.css · a trailing accessory’s side bearing', () => {
  const css = readFileSync(resolve(__dirname, 'icon.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  /** One rule's body, by its exact selector. */
  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in icon.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  /**
   * The rightmost x a path reaches on the 960 grid: every end and control
   * point (a Bézier stays inside its control hull), for the commands the
   * two glyphs use.
   */
  function rightmost(d: string): number {
    const arity = new Map([
      ['m', 2],
      ['l', 2],
      ['h', 1],
      ['v', 1],
      ['q', 4],
      ['t', 2],
      ['c', 6],
      ['s', 4],
    ]);
    let x = 0;
    let y = 0;
    let max = -Infinity;
    for (const [, letter = '', list = ''] of d.matchAll(
      /([a-zA-Z])([^a-zA-Z]*)/g,
    )) {
      const lower = letter.toLowerCase();
      const relative = letter === lower;
      const n = arity.get(lower) ?? 0;
      const numbers = (list.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      // Repeated groups repeat the command (after a moveto, as linetos:
      // the same points for this purpose).
      for (let at = 0; n > 0 && at < numbers.length; at += n) {
        const group = numbers.slice(at, at + n);
        if (lower === 'h') {
          const [dx = 0] = group;
          x = relative ? x + dx : dx;
        } else if (lower === 'v') {
          const [dy = 0] = group;
          y = relative ? y + dy : dy;
        } else {
          const [x0, y0] = [x, y];
          for (let k = 0; k < n; k += 2) {
            const [px = 0, py = 0] = group.slice(k, k + 2);
            const ax = relative ? x0 + px : px;
            max = Math.max(max, ax);
            if (k === n - 2) {
              x = ax;
              y = relative ? y0 + py : py;
            }
          }
        }
        max = Math.max(max, x);
      }
    }
    return max;
  }

  it.each([
    ['nav.disclosure', 'chevron_right', '0.375em'],
    ['list.checkmark', 'check', '0.178em'],
    ['field.popUp', 'unfold_more', '0.33em'],
  ] as const)(
    'gives back %s’s trailing bearing, in the glyph’s own em',
    (intent, glyph, bearing) => {
      expect(rule(`.ui-icon[data-name='${intent}'] > .ui-icon__glyph`)).toBe(
        `margin-inline-end: -${bearing}; max-inline-size: none;`,
      );
      // The value is the artwork's: its ink ends that far short of the
      // 960-unit box, to a hundredth of the box.
      const ink = rightmost(pathOf(glyph) as string);
      expect((960 - ink) / 960).toBeCloseTo(parseFloat(bearing), 2);
    },
  );

  it('keeps a trimmed glyph its full 1em: the reset’s svg cap never fits it to its narrowed host', () => {
    // reset.css caps every svg at `max-inline-size: 100%`; the trim narrows
    // the host below the glyph's 1em on purpose, so without this the glyph
    // would be squeezed to the host and its artwork drawn at 62.5% (the
    // chevron) or 67% (the pop-up pair). jsdom lays nothing out, so the
    // declaration itself is the guard.
    for (const intent of ['nav.disclosure', 'list.checkmark', 'field.popUp']) {
      expect(
        rule(`.ui-icon[data-name='${intent}'] > .ui-icon__glyph`),
      ).toContain('max-inline-size: none;');
    }
  });

  it('lifts the cap on the trimmed glyphs alone: every other glyph may give way when its control is squeezed', () => {
    // A percentage cap leaves an svg no min-content width, so a squeezed
    // control (the landing header's «Вход» beside the wordmark at 320px, a
    // swipe action early in its reveal) shrinks its glyph instead of
    // pushing past its neighbour. Lifted on the base glyph, every glyph
    // became a fixed 1em floor.
    expect(rule('.ui-icon .ui-icon__glyph')).toContain('inline-size: 1em;');
    expect(rule('.ui-icon .ui-icon__glyph')).not.toContain('max-inline-size');
    const lifts = [
      ...css.matchAll(/([^{}]+)\{[^{}]*max-inline-size: none[^{}]*\}/g),
    ].map(([, selector]) => (selector as string).trim());
    expect(lifts).toEqual([
      ".ui-icon[data-name='nav.disclosure'] > .ui-icon__glyph",
      ".ui-icon[data-name='list.checkmark'] > .ui-icon__glyph",
      ".ui-icon[data-name='field.popUp'] > .ui-icon__glyph",
    ]);
  });

  it('keys the trim on the intent alone, never on where the glyph stands', () => {
    const trims = [
      ...css.matchAll(/([^{}]+)\{[^{}]*margin-inline-end[^{}]*\}/g),
    ].map(([, selector]) => (selector as string).trim());
    expect(trims).toEqual([
      ".ui-icon[data-name='nav.disclosure'] > .ui-icon__glyph",
      ".ui-icon[data-name='list.checkmark'] > .ui-icon__glyph",
      ".ui-icon[data-name='field.popUp'] > .ui-icon__glyph",
    ]);
  });
});

describe('UiIcon · a trailing accessory trims itself wherever it stands', () => {
  it.each(['nav.disclosure', 'list.checkmark', 'field.popUp'] as const)(
    '%s meets its trim in every context, a row’s, a header’s and a bar’s alike',
    (intent) => {
      const matrix = renderInEachContext({
        template: `<ui-icon uiName="${intent}" />`,
        imports: [UiIcon],
      });
      const trim = `.ui-icon[data-name='${intent}'] > .ui-icon__glyph`;
      for (const context of matrix.contexts) {
        const glyph = matrix.at(context).querySelector('.ui-icon__glyph');
        expect({ context, trimmed: glyph?.matches(trim) }).toEqual({
          context,
          trimmed: true,
        });
      }
    },
  );
});

/*
 * THE INK KNOB PAINTS A GLYPH, NEVER A WORD (the accent law, 2026-09-29:
 * colour is a shape, words are ink). A bordered button sets
 * `--ui-icon-ink: var(--sys-color-accent)` on itself and the knob inherits
 * through its words; only the glyph reads it, so the accent it carries can
 * never reach a word. The law's own spec (accent-rule.spec.ts) reads
 * `color` declarations and leaves an ink taken through a component's hook
 * to that component's spec: this is it.
 */
describe('icon.css · the ink knob is read by the glyph alone', () => {
  const REPO_ROOT = resolve(__dirname, '../../../../../..');

  /**
   * Every stylesheet, template and source file under a tree, specs left out,
   * and the generated catalogs, which print a knob's fallback as its
   * documented default without reading it.
   */
  function* sources(dir: string): Generator<string> {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own source trees.
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) yield* sources(path);
      else if (
        /\.(css|scss|html|ts)$/.test(entry.name) &&
        !entry.name.endsWith('.spec.ts') &&
        !entry.name.endsWith('.generated.ts')
      )
        yield path;
    }
  }

  it('is read in icon.css alone, once, as the glyph’s own ink', () => {
    const readers = ['libs', 'apps']
      .flatMap((tree) => [...sources(resolve(REPO_ROOT, tree))])
      .filter((path) =>
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file the walk above found.
        readFileSync(path, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .includes('var(--ui-icon-ink'),
      )
      .map((path) => relative(REPO_ROOT, path).split('\\').join('/'));
    expect(readers).toEqual(['libs/ui/icons/src/lib/icon/icon.css']);

    const css = readFileSync(resolve(__dirname, 'icon.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    // Twice, each time as a glyph's own `color`: every glyph's, and a
    // disclosure chevron's when no row says its ink (below).
    expect(css.match(/var\(--ui-icon-ink/g)).toHaveLength(2);
    expect(css).toContain(
      ':where(.ui-icon) { color: var(--ui-icon-ink, currentColor); }',
    );
    expect(css).toContain(
      "ui-icon:where([data-name='nav.disclosure']):not(svg) { color: var(--ui-disclosure-ink, var(--ui-icon-ink, currentColor)); }",
    );
  });
});

/*
 * THE DISCLOSURE'S INK (R2; ≙ a cell's disclosure indicator, which the cell
 * tints through the accessory's own option,
 * `UICellAccessory.DisclosureIndicatorOptions.tintColor`): a `nav.disclosure`
 * reads `--ui-disclosure-ink`, which a list row says on its trailing slot and
 * its own disclosure (list-row.spec.ts). The glyph reads it in its own sheet,
 * so the row names no glyph. Its weight is two type selectors (0,0,2): over
 * the zero-weight glyph ink and a row slot's quiet ink (one type selector,
 * `:not(svg)`), under any class, a `uiForegroundStyle` stamp first.
 */
describe('icon.css · the disclosure’s ink', () => {
  const READER = "ui-icon:where([data-name='nav.disclosure']):not(svg)";
  const REPO_ROOT = resolve(__dirname, '../../../../../..');

  /** Every stylesheet under a tree. */
  function* sheets(dir: string): Generator<string> {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own source trees.
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) yield* sheets(path);
      else if (entry.name.endsWith('.css')) yield path;
    }
  }

  it('is read on a disclosure chevron alone, and nowhere but the glyph’s sheet', () => {
    const glyph = (name: string): Element => {
      const icon = document.createElement('ui-icon');
      icon.className = 'ui-icon';
      icon.setAttribute('data-name', name);
      return icon;
    };
    expect(glyph('nav.disclosure').matches(READER)).toBe(true);
    for (const name of ['field.expand', 'field.popUp', 'nav.back']) {
      expect(glyph(name).matches(READER)).toBe(false);
    }
    const readers = ['libs', 'apps']
      .flatMap((tree) => [...sheets(resolve(REPO_ROOT, tree))])
      .filter((path) =>
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file the walk above found.
        readFileSync(path, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .includes('var(--ui-disclosure-ink'),
      )
      .map((path) => relative(REPO_ROOT, path).split('\\').join('/'));
    expect(readers).toEqual(['libs/ui/icons/src/lib/icon/icon.css']);
  });
});
