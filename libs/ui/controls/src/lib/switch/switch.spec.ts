import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiSwitch } from './switch';

@Component({
  imports: [UiSwitch],
  template: `<button
    uiSwitch
    [(uiOn)]="on"
    [uiDisabled]="disabled()"
    aria-label="Save to my profile"
  ></button>`,
})
class Host {
  readonly on = signal(false);
  readonly disabled = signal(false);
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return {
    fixture,
    host: fixture.componentInstance,
    button: fixture.nativeElement.querySelector('button') as HTMLButtonElement,
  };
}

describe('UiSwitch', () => {
  it('announces itself as a switch, not a checkbox', () => {
    const { button } = render();
    expect(button.getAttribute('role')).toBe('switch');
    expect(button.getAttribute('aria-checked')).toBe('false');
  });

  it('flips on press and writes back through the model', () => {
    const { fixture, host, button } = render();

    button.click();
    fixture.detectChanges();

    expect(host.on()).toBe(true);
    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(button.hasAttribute('data-on')).toBe(true);
  });

  it('refuses to flip while disabled', () => {
    const { fixture, host, button } = render();
    host.disabled.set(true);
    fixture.detectChanges();

    button.click();
    fixture.detectChanges();

    expect(host.on()).toBe(false);
    // Natively disabled: what the dimming and the gated press both read.
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });
});

/*
 * THE STATES AND THE TARGET, READ FROM THE STYLESHEET (jsdom has no pointer
 * and cascades no layers).
 */
describe('switch.css', () => {
  const css = readFileSync(resolve(__dirname, 'switch.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in switch.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('draws the same 51×31 track wherever it stands: nothing in its sheet keys on its place', () => {
    // ≙ a SwiftUI Toggle, one size everywhere. A Form row holds its own
    // 44pt floor and centres its accessory (`defaultMinListRowHeight`, a
    // cell's `accessoryView`): that is the row's structure, in list-row.css,
    // never the switch reading where it stands.
    expect(css).not.toContain('data-ui-context');
    expect(rule('.ui-switch')).toContain('--ui-switch-track-block: 1.9375rem;');
  });

  it('dims a switch that cannot be flipped', () => {
    expect(rule('.ui-switch:disabled')).toBe(
      'opacity: var(--sys-opacity-disabled);',
    );
  });

  it('answers a tap across the 44 floor without growing the track', () => {
    expect(rule('.ui-switch::before')).toBe(
      "content: ''; position: absolute; inset: calc((var(--ui-switch-track-block) - var(--control-size-regular)) / 2) 0;",
    );
  });

  it('shows a press, and only on a switch that can be flipped', () => {
    expect(rule('.ui-switch:active:not(:disabled)::after')).toContain(
      'background: var(--sys-state-layer-press);',
    );
    expect(rule('.ui-switch:active:not(:disabled)')).toBe(
      'transform: scale(var(--sys-press-scale-control));',
    );
    // No hover tier, so nothing here needs the hover query.
    expect(css).not.toContain(':hover');
  });

  it('sends the knob the other way right-to-left', () => {
    expect(rule('.ui-switch[data-on] .ui-switch__knob')).toBe(
      'transform: translateX(calc(var(--ui-switch-track-inline) - var(--ui-switch-track-block)));',
    );
    expect(rule('.ui-switch[data-on]:dir(rtl) .ui-switch__knob')).toBe(
      'transform: translateX(calc(var(--ui-switch-track-block) - var(--ui-switch-track-inline)));',
    );
  });
});
