import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiPageActionBar } from './page-action-bar';

@Component({
  imports: [UiPageActionBar],
  template: `<ui-page-action-bar data-testid="bar">
    <button type="button" data-testid="secondary">Skip</button>
    <button type="button" data-testid="primary" data-primary-action>
      Continue
    </button>
  </ui-page-action-bar>`,
})
class HostComponent {}

describe('UiPageActionBar', () => {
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
    expect(bar().classList.contains('ui-page-action-bar')).toBe(true);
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
    const css = readFileSync(resolve(__dirname, 'page-action-bar.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.ui-page-action-bar > :is([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).toContain(
      '.ui-page-action-bar > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).not.toMatch(/data-button-style/);
  });

  it('keeps a secondary from shrinking but leaves its grow its own, so a spacer takes the room (≙ Spacer())', () => {
    const css = readFileSync(resolve(__dirname, 'page-action-bar.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const at = css.indexOf(
      '.ui-page-action-bar > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(at).toBeGreaterThan(-1);
    const secondary = css.slice(at, css.indexOf('}', at));
    expect(secondary).toContain('flex-shrink: 0;');
    expect(secondary).not.toMatch(/\bflex(-grow)?\s*:/);
  });

  it('fades into the ground its ancestors say through `--ui-action-bar-scrim`, and never declares the knob itself', () => {
    // A declaration on the bar would mask the surface a sheet publishes on
    // its own surface: the fade would rise from the page background again.
    const css = readFileSync(resolve(__dirname, 'page-action-bar.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).not.toMatch(/--ui-action-bar-scrim\s*:/);
    const at = css.indexOf('.ui-page-action-bar::before {');
    if (at < 0) throw new Error('page-action-bar.css has no ::before rule');
    const scrim = css.slice(at, css.indexOf('}', at));
    expect(scrim).toContain(
      '--ui-page-action-bar-fade: var( --ui-action-bar-scrim, var(--sys-color-background) );',
    );
    expect(scrim).toContain(
      'background: linear-gradient( to top, var(--ui-page-action-bar-fade) 0%,',
    );
    // Solid under the controls: the ground holds to where the ramp starts.
    expect(scrim).toContain(
      'var(--ui-page-action-bar-fade) calc(100% - var(--ui-page-action-bar-ramp)),',
    );
    // Every stop of the ramp (0%, its foot and the seven mixes) reads the
    // same ground; only the fade itself reads the knob.
    expect(scrim.match(/var\(--ui-page-action-bar-fade\)/g)).toHaveLength(9);
    expect(css.match(/--ui-action-bar-scrim/g)).toHaveLength(1);
  });

  it('stays fully visible to assistive tech — pages never hide their bar', () => {
    expect(bar().getAttribute('aria-hidden')).toBeNull();
  });
});

@Component({
  imports: [UiPageActionBar],
  template: `<ui-page-action-bar data-testid="bar" [uiAvoidsKeyboard]="true">
    <input data-testid="field" />
  </ui-page-action-bar>`,
})
class KeyboardHostComponent {}

describe('UiPageActionBar · riding the keyboard', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  afterEach(() => {
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else Reflect.deleteProperty(window, 'visualViewport');
  });

  it('publishes what the visual viewport lost as the keyboard inset, and says it rides it', async () => {
    const listeners: Record<string, () => void> = {};
    const viewport = {
      height: window.innerHeight,
      offsetTop: 0,
      addEventListener: (type: string, fn: () => void) => {
        listeners[type] = fn;
      },
      removeEventListener: () => undefined,
    };
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });
    await TestBed.configureTestingModule({
      imports: [KeyboardHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(KeyboardHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const bar: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(bar.hasAttribute('data-avoids-keyboard')).toBe(true);
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('0px');
    viewport.height = window.innerHeight - 300;
    listeners['resize']?.();
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('300px');
  });
});
