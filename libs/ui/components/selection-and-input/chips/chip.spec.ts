import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiIcon } from '@creativo/ui/foundations';
import { UiChip } from './chip';

@Component({
  imports: [UiChip],
  template: `<button uiChip [uiSelected]="selected()" [uiControlSize]="'small'">
    Filter
  </button>`,
})
class HostComponent {
  readonly selected = signal(false);
}

describe('UiChip', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('writes size as a data-* attribute', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.classList.contains('ui-chip')).toBe(true);
    expect(el.getAttribute('data-control-size')).toBe('small');
  });

  it('omits data-selected and reports aria-pressed=false when not selected', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-selected')).toBeNull();
    expect(el.getAttribute('aria-pressed')).toBe('false');
  });

  it('writes data-selected and aria-pressed=true when selected', async () => {
    fixture.detectChanges();
    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-selected')).toBe('');
    expect(el.getAttribute('aria-pressed')).toBe('true');
  });
});

@Component({
  imports: [UiChip, UiIcon],
  template: `<button uiChip [uiSelected]="true" uiTint="accent">
    Фейд
    <ui-icon uiName="sheet.close" aria-hidden="true" />
    <ui-icon uiLeading uiName="search.recent" aria-hidden="true" />
  </button>`,
})
class LeadingHost {}

describe('UiChip · the leading slot', () => {
  it('leads with the glyph marked uiLeading, wherever it is written', () => {
    const fixture = TestBed.createComponent(LeadingHost);
    fixture.detectChanges();
    const chip: HTMLElement = fixture.nativeElement.querySelector('button');
    const glyphs = [...chip.querySelectorAll(':scope > ui-icon')];
    expect(glyphs.map((glyph) => glyph.hasAttribute('uileading'))).toEqual([
      true,
      false,
    ]);
    expect(chip.firstElementChild?.hasAttribute('uileading')).toBe(true);
  });
});

/*
 * THE FACES, READ FROM THE STYLESHEET (jsdom resolves no `color-mix`).
 * The accent law (2026-09-29): a tinted selection is the accent's WASH
 * under the primary ink, never a solid accent under a small white label.
 */
describe('chip.css', () => {
  const css = readFileSync(resolve(__dirname, 'chip.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in chip.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  const TINTED = ".ui-chip[data-tint='accent'][data-selected]";

  it('sizes its own glyphs by its own font, so a slot that sizes the glyphs around it never reaches them', () => {
    expect(rule('.ui-chip')).toContain('--ui-icon-size: 1em;');
  });

  it('selects a tinted chip with the accent’s wash and the primary ink', () => {
    const selected = rule(TINTED);
    expect(selected).toContain(
      'background: color-mix(in srgb, var(--sys-color-accent) var(--sys-alpha-segment-selected), transparent);',
    );
    expect(selected).toContain('color: var(--sys-color-foreground);');
    // No small words on the solid accent: the white ink left the sheet.
    expect(css).not.toContain('--sys-color-on-accent');
    expect(css).not.toMatch(/background: var\(--sys-color-accent\)/);
  });

  it('draws the tinted chip’s leading glyph in the main accent, through the icon’s own ink knob', () => {
    const LEAD = `${TINTED} > [uileading]`;
    expect(rule(LEAD)).toBe('--ui-icon-ink: var(--sys-color-accent);');
    // The glyph is named by the slot, never by the icon's class.
    expect(css).not.toContain('.ui-icon');
    const chip = document.createElement('button');
    chip.className = 'ui-chip';
    chip.dataset['tint'] = 'accent';
    chip.dataset['selected'] = '';
    const lead = chip.appendChild(document.createElement('ui-icon'));
    lead.className = 'ui-icon';
    lead.setAttribute('uileading', '');
    chip.append('Фейд');
    const remove = chip.appendChild(document.createElement('ui-icon'));
    remove.className = 'ui-icon';
    expect(lead.matches(LEAD)).toBe(true);
    // A trailing ✕ rides the label's ink.
    expect(remove.matches(LEAD)).toBe(false);
    // At rest the glyph is ink: the tint is the selection's.
    delete chip.dataset['selected'];
    expect(lead.matches(LEAD)).toBe(false);
  });

  /*
   * THE KNOBS — a caller's own toggle look, set on its container: each
   * read with the look it replaces as its fallback, so a chip whose caller
   * sets none draws as before. The sheet never sets one.
   */
  it('reads the off knobs over the control fill, the foreground and no edge', () => {
    const base = rule('.ui-chip');
    expect(base).toContain(
      'background: var(--ui-chip-fill, var(--sys-color-fill));',
    );
    expect(base).toContain(
      'color: var(--ui-chip-ink, var(--sys-color-foreground));',
    );
    expect(base).toContain(
      'box-shadow: inset 0 0 0 1px var(--ui-chip-edge, transparent);',
    );
    expect(base).toMatch(/transition: [^;]*box-shadow /);
  });

  it('reads the on knobs over the primary fill and its ink, and drops the edge', () => {
    const selected = rule('.ui-chip[data-selected]');
    expect(selected).toContain(
      '--ui-avatar-group-ring: var(--ui-chip-selected-fill, var(--sys-color-primary));',
    );
    expect(selected).toContain(
      'background: var(--ui-chip-selected-fill, var(--sys-color-primary));',
    );
    expect(selected).toContain(
      'color: var(--ui-chip-selected-ink, var(--sys-color-on-primary));',
    );
    expect(selected).toContain('box-shadow: none;');
  });

  it('never sets a knob of its own', () => {
    expect(css).not.toMatch(/--ui-chip-[\w-]+:/);
  });

  it('frosts in floating chrome from the bar’s backdrop, at zero specificity', () => {
    expect(rule(':where(.ui-chip)')).toBe(
      '-webkit-backdrop-filter: var(--ui-control-backdrop, none); backdrop-filter: var(--ui-control-backdrop, none);',
    );
  });

  /*
   * HOVER AND PRESS — the chip's own tiers, in the neutral bordered
   * button's grammar: the chip's ink laid into its own fill, a rung deeper
   * when pressed. Hover is pointer-only; the press mirror is ungated.
   */
  const LIVE = ":not(:disabled, [aria-disabled='true'], [data-disabled])";
  const FACES: readonly (readonly [string, string])[] = [
    ['.ui-chip', 'var(--ui-chip-fill, var(--sys-color-fill))'],
    [
      '.ui-chip[data-selected]',
      'var(--ui-chip-selected-fill, var(--sys-color-primary))',
    ],
    [
      TINTED,
      'color-mix(in srgb, var(--sys-color-accent) var(--sys-alpha-segment-selected), transparent)',
    ],
  ];

  /** The `@media (hover: hover)` block's own span of the folded sheet. */
  function hoverGate(): readonly [number, number] {
    const open = css.indexOf('@media (hover: hover) {');
    let close = css.indexOf('{', open) + 1;
    for (let depth = 1; depth > 0; close++) {
      const char = css.charAt(close);
      if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    return [open, close];
  }

  it.each(FACES)(
    'lays the chip’s ink into its own fill under the pointer and deeper when pressed: %s',
    (face, fill) => {
      const hover = `${face}:where(button, a):hover${LIVE}`;
      const press = `${face}:where(button, a):active${LIVE}`;
      expect(rule(hover)).toBe(
        `background: color-mix(in srgb, currentColor var(--sys-alpha-fill-hover), ${fill});`,
      );
      expect(rule(press)).toContain(
        `background: color-mix(in srgb, currentColor var(--sys-alpha-press), ${fill});`,
      );
      // Pointer-only hover; the press mirror sits outside the gate, so a
      // tap on a phone shows it.
      const [open, close] = hoverGate();
      expect(css.indexOf(`${hover} {`)).toBeGreaterThan(open);
      expect(css.indexOf(`${hover} {`)).toBeLessThan(close);
      expect(css.indexOf(`${press} {`)).toBeGreaterThan(close);
    },
  );

  it('presses at the control scale, and not at all under reduced motion', () => {
    const press = `.ui-chip:where(button, a):active${LIVE}`;
    expect(rule(press)).toContain(
      'transform: scale(var(--sys-press-scale-control));',
    );
    const reduced = css.indexOf('@media (prefers-reduced-motion: reduce) {');
    expect(reduced).toBeGreaterThan(css.indexOf(`${press} {`));
    // The press rule's own selector, later: it wins on order.
    expect(css.slice(reduced)).toContain(`${press} { transform: none; }`);
  });

  it('answers on a real control only, never a disabled one or a static span', () => {
    const hover = `.ui-chip:where(button, a):hover${LIVE}`;
    // `:hover` cannot be raised in jsdom; the gate around it can be read.
    const gate = hover.replace(':hover', '');
    const chip = document.createElement('button');
    chip.className = 'ui-chip';
    expect(chip.matches(gate)).toBe(true);
    chip.disabled = true;
    expect(chip.matches(gate)).toBe(false);
    chip.disabled = false;
    chip.setAttribute('aria-disabled', 'true');
    expect(chip.matches(gate)).toBe(false);

    const label = document.createElement('span');
    label.className = 'ui-chip';
    expect(label.matches(gate)).toBe(false);
  });

  it('gives the small chip a 44 target past its 36 paint, on the block axis', () => {
    const small = ".ui-chip[data-control-size='small']";
    const slop = rule(`${small}:where(button, a)::before`);
    expect(slop).toContain("content: '';");
    expect(slop).toContain('position: absolute;');
    expect(slop).toContain(
      'inset: calc((var(--control-size-small) - var(--control-size-regular)) / 2) 0;',
    );
    // Anchored at zero specificity: a positioned chip keeps its own.
    expect(rule(`:where(${small}):where(button, a)`)).toBe(
      'position: relative;',
    );
    // The paint is untouched.
    expect(rule(small)).toContain('min-block-size: var(--control-size-small);');
  });

  it('leaves the untinted selection on the primary fill', () => {
    const selected = rule('.ui-chip[data-selected]');
    expect(selected).toContain(
      'background: var(--ui-chip-selected-fill, var(--sys-color-primary));',
    );
    expect(selected).toContain(
      'color: var(--ui-chip-selected-ink, var(--sys-color-on-primary));',
    );
    // The tinted rule comes after it and wins on specificity.
    expect(css.indexOf(`${TINTED} {`)).toBeGreaterThan(
      css.indexOf('.ui-chip[data-selected] {'),
    );
  });
});
