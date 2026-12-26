import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiToolbar } from '../toolbar';

@Component({
  imports: [UiToolbar],
  template: `<ui-toolbar uiPlacement="bottom" data-testid="bar">
    <button type="button" data-testid="secondary">Skip</button>
    <button type="button" data-testid="primary" data-primary-action>
      Continue
    </button>
  </ui-toolbar>`,
})
class HostComponent {}

describe('UiToolbar', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  function bar(): HTMLElement {
    return fixture.nativeElement.querySelector('[data-testid="bar"]');
  }

  it('writes the identity class and projects controls', () => {
    expect(bar().classList.contains('ui-toolbar--floating')).toBe(true);
    expect(
      bar().querySelector('[data-testid="primary"]')?.textContent,
    ).toContain('Continue');
  });

  it('keeps projection order — CSS docks the marked primary trailing', () => {
    // Leading/trailing composition is a CSS contract (margin-inline-start:
    // auto on the primary selector, shared with ui-sheet-action-bar); the
    // spec pins the contract's INPUT: order + the primary marker.
    const buttons = bar().querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('data-testid')).toBe('secondary');
    expect(buttons[1]?.hasAttribute('data-primary-action')).toBe(true);
  });

  it('docks the primary by its marker alone, never by how it looks', () => {
    // A look is the context's to choose (contextual styling, Phase 3), so
    // the bar cannot find its primary by a prominent style or a spread.
    const css = readFileSync(
      resolve(__dirname, 'toolbar.bottom-layout.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.ui-toolbar--floating > :is([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).toContain(
      '.ui-toolbar--floating > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).not.toMatch(/data-button-style/);
  });

  it('keeps a secondary from shrinking but leaves its grow its own, so a spacer takes the room (≙ Spacer())', () => {
    const css = readFileSync(
      resolve(__dirname, 'toolbar.bottom-layout.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const at = css.indexOf(
      '.ui-toolbar--floating > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(at).toBeGreaterThan(-1);
    const secondary = css.slice(at, css.indexOf('}', at));
    expect(secondary).toContain('flex-shrink: 0;');
    expect(secondary).not.toMatch(/\bflex(-grow)?\s*:/);
  });

  it('fades into the ground its ancestors say through `--ui-action-bar-scrim`, and never declares the knob itself', () => {
    // A declaration on the bar would mask the surface a sheet publishes on
    // its own surface: the fade would rise from the page background again.
    const css = readFileSync(
      resolve(__dirname, 'toolbar.bottom-layout.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).not.toMatch(/--ui-action-bar-scrim\s*:/);
    const at = css.indexOf('.ui-toolbar--floating::before {');
    if (at < 0)
      throw new Error('toolbar.bottom-layout.css has no ::before rule');
    const scrim = css.slice(at, css.indexOf('}', at));
    expect(scrim).toContain(
      '--ui-toolbar-bottom-fade: var( --ui-action-bar-scrim, var(--sys-color-background) );',
    );
    expect(scrim).toContain(
      'background: linear-gradient( to top, var(--ui-toolbar-bottom-fade) 0%,',
    );
    // Every stop of the ramp (0% and the seven mixes) reads the same
    // ground; only the fade itself reads the knob.
    expect(scrim.match(/var\(--ui-toolbar-bottom-fade\)/g)).toHaveLength(8);
    expect(css.match(/--ui-action-bar-scrim/g)).toHaveLength(1);
  });

  it('stays fully visible to assistive tech — pages never hide their bar', () => {
    expect(bar().getAttribute('aria-hidden')).toBeNull();
  });
});
