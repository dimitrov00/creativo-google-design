import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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

  it('draws the tinted chip’s leading glyph in the main accent', () => {
    expect(rule(`${TINTED} > .ui-icon:first-child`)).toBe(
      'color: var(--sys-color-accent);',
    );
    const chip = document.createElement('button');
    chip.className = 'ui-chip';
    chip.dataset['tint'] = 'accent';
    chip.dataset['selected'] = '';
    const lead = chip.appendChild(document.createElement('ui-icon'));
    lead.className = 'ui-icon';
    chip.append('Фейд');
    const remove = chip.appendChild(document.createElement('ui-icon'));
    remove.className = 'ui-icon';
    expect(lead.matches(`${TINTED} > .ui-icon:first-child`)).toBe(true);
    // A trailing ✕ rides the label's ink.
    expect(remove.matches(`${TINTED} > .ui-icon:first-child`)).toBe(false);
    // At rest the glyph is ink: the tint is the selection's.
    delete chip.dataset['selected'];
    expect(lead.matches(`${TINTED} > .ui-icon:first-child`)).toBe(false);
  });

  /*
   * HOVER AND PRESS — the chip's own tiers, in the neutral bordered
   * button's grammar: the chip's ink laid into its own fill, a rung deeper
   * when pressed. Hover is pointer-only; the press mirror is ungated.
   */
  const LIVE = ":not(:disabled, [aria-disabled='true'], [data-disabled])";
  const FACES: readonly (readonly [string, string])[] = [
    ['.ui-chip', 'var(--sys-color-fill)'],
    ['.ui-chip[data-selected]', 'var(--sys-color-primary)'],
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
    expect(selected).toContain('background: var(--sys-color-primary);');
    expect(selected).toContain('color: var(--sys-color-on-primary);');
    // The tinted rule comes after it and wins on specificity.
    expect(css.indexOf(`${TINTED} {`)).toBeGreaterThan(
      css.indexOf('.ui-chip[data-selected] {'),
    );
  });
});
