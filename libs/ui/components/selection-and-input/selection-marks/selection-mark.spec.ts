import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiSelectionMark } from './selection-mark';

/** The mark in each of its states, as a caller writes it. */
@Component({
  imports: [UiSelectionMark],
  template: `
    <ui-selection-mark
      data-testid="mark"
      [uiSelected]="selected()"
      [uiUnavailable]="unavailable()"
      [uiLabel]="label()"
    />
    <ui-selection-mark data-testid="bare" uiSelected />
  `,
})
class MarkHost {
  readonly selected = signal(false);
  readonly unavailable = signal(false);
  readonly label = signal('');
}

describe('ui-selection-mark', () => {
  const render = () => {
    TestBed.configureTestingModule({
      imports: [MarkHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    });
    const fixture = TestBed.createComponent(MarkHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const mark = () =>
      root.querySelector<HTMLElement>('[data-testid="mark"]') as HTMLElement;
    const glyph = () =>
      mark()
        .querySelector('.ui-selection-mark__glyph')
        ?.getAttribute('data-name');
    return { fixture, root, mark, glyph };
  };

  it('is an empty ring at rest, its check drawn and clear', () => {
    const { mark, glyph } = render();
    expect(mark().classList).toContain('ui-selection-mark');
    expect(mark().hasAttribute('data-selected')).toBe(false);
    expect(mark().hasAttribute('data-unavailable')).toBe(false);
    // Drawn at rest so choosing fades it in; the sheet keeps it clear.
    expect(glyph()).toBe('checklist.done');
  });

  it('says chosen with the check, and a bare attribute is enough', () => {
    const { fixture, root, mark, glyph } = render();
    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    expect(mark().hasAttribute('data-selected')).toBe(true);
    expect(glyph()).toBe('checklist.done');
    expect(
      root.querySelector('[data-testid="bare"]')?.hasAttribute('data-selected'),
    ).toBe(true);
  });

  it('holds `nosign` while it cannot be chosen, and the check once it is chosen', () => {
    const { fixture, mark, glyph } = render();
    fixture.componentInstance.unavailable.set(true);
    fixture.detectChanges();
    expect(mark().hasAttribute('data-unavailable')).toBe(true);
    expect(glyph()).toBe('selection.unavailable');

    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    expect(mark().hasAttribute('data-unavailable')).toBe(false);
    expect(mark().hasAttribute('data-selected')).toBe(true);
    expect(glyph()).toBe('checklist.done');
  });

  it('is decoration unless it says what its control does not', () => {
    const { fixture, mark } = render();
    expect(mark().getAttribute('aria-hidden')).toBe('true');
    expect(mark().hasAttribute('role')).toBe(false);
    expect(mark().hasAttribute('aria-label')).toBe(false);

    fixture.componentInstance.unavailable.set(true);
    fixture.componentInstance.label.set('Не се комбинира');
    fixture.detectChanges();
    expect(mark().getAttribute('role')).toBe('img');
    expect(mark().getAttribute('aria-label')).toBe('Не се комбинира');
    expect(mark().hasAttribute('aria-hidden')).toBe(false);
  });
});

describe('selection-mark.css', () => {
  // jsdom lays nothing out, so the stylesheet is the contract.
  const css = readFileSync(resolve(__dirname, 'selection-mark.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
  const body = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no block «${selector}»`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  it('is a 28px circle: the large icon step inside a 2px white ring, never in the press’s way', () => {
    const mark = body('.ui-selection-mark');
    expect(mark).toContain('inline-size: calc(var(--ui-icon-large) + 4px);');
    expect(mark).toContain('block-size: calc(var(--ui-icon-large) + 4px);');
    expect(mark).toContain('box-sizing: border-box;');
    expect(mark).toContain(
      'border: 2px solid color-mix(in srgb, var(--sys-color-on-media) 85%, transparent);',
    );
    expect(mark).toContain('border-radius: var(--control-radius-capsule);');
    expect(mark).toContain('pointer-events: none;');
  });

  it('fills with the accent when chosen and keeps the white ring round it', () => {
    const chosen = body('.ui-selection-mark[data-selected]');
    expect(chosen).toContain('background: var(--sys-color-accent);');
    // The disc stops inside the ring: the ring is white, never accent-tinted.
    expect(chosen).toContain('background-clip: padding-box;');
    expect(chosen).toContain('color: var(--sys-color-on-accent);');
    expect(chosen).not.toContain('border');
  });

  it('shows the glyph only when it says something, by opacity, never a clear ink', () => {
    expect(body('.ui-selection-mark__glyph')).toContain('opacity: 0;');
    expect(css).toContain(
      '.ui-selection-mark[data-selected] > .ui-selection-mark__glyph, .ui-selection-mark[data-unavailable] > .ui-selection-mark__glyph { opacity: 1; }',
    );
    expect(css).not.toContain('color: transparent');
  });

  it('names nothing but itself and its part', () => {
    expect(css).not.toMatch(/\.ui-(?!selection-mark)/);
  });
});
