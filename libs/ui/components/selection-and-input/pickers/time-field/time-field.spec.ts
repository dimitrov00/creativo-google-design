import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiTimeField } from './time-field';

@Component({
  imports: [UiTimeField],
  template: `
    <label for="start">Start</label>
    <ui-time-field
      uiId="start"
      [uiValue]="value()"
      uiMin="08:00"
      uiMax="19:00"
      uiTestId="start-field"
      (uiValueChange)="value.set($event)"
    />
  `,
})
class Host {
  readonly value = signal('10:00');
}

describe('UiTimeField', () => {
  async function render() {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('shows the value on its own face, with the platform picker beneath it', async () => {
    const { host } = await render();
    const face = host.querySelector('.ui-time-field__face');
    expect(face?.textContent?.replace(/\s+/g, ' ')).toContain('10:00');
    expect(face?.getAttribute('aria-hidden')).toBe('true');
    const native = host.querySelector<HTMLInputElement>(
      '[data-testid="start-field"]',
    );
    expect(native?.type).toBe('time');
    expect(native?.id).toBe('start');
    expect(native?.getAttribute('min')).toBe('08:00');
    expect(native?.getAttribute('max')).toBe('19:00');
    expect(native?.value).toBe('10:00');
  });

  it('reports what the picker produced, and draws it', async () => {
    const { fixture, host } = await render();
    const native = host.querySelector<HTMLInputElement>(
      '[data-testid="start-field"]',
    ) as HTMLInputElement;
    native.value = '12:35';
    native.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('12:35');
    expect(host.querySelector('.ui-time-field__value')?.textContent).toBe(
      '12:35',
    );
  });

  it('draws its clock as its own part, quieter by a role', async () => {
    const { host } = await render();
    const glyph = host.querySelector('.ui-time-field__face > .ui-icon');
    expect(glyph?.classList.contains('ui-time-field__glyph')).toBe(true);
    expect(glyph?.getAttribute('data-foreground-style')).toBe('secondary');
  });

  it('draws a placeholder for no value', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.value.set('');
    fixture.detectChanges();
    expect(host.querySelector('.ui-time-field__value')?.textContent).toBe(
      '––:––',
    );
  });
});

/*
 * THE TARGET, READ FROM THE STYLESHEET (jsdom lays nothing out). The native
 * control is unseen, so its own box is what reaches past the face.
 */
describe('time-field.css', () => {
  const css = readFileSync(resolve(__dirname, 'time-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in time-field.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('tints its glyph with the accent while it holds the focus, on its own part', () => {
    expect(rule('.ui-time-field:focus-within .ui-time-field__glyph')).toBe(
      'color: var(--sys-color-accent);',
    );
    // It names no other element: the quiet ink is the template's word.
    expect(css).not.toMatch(/\.ui-icon/);
  });

  it('reaches the 44 floor and the pill’s padding, and hands the room back', () => {
    const native = rule('.ui-time-field__native');
    expect(native).toContain(
      'inline-size: calc(100% + 2 * var(--sys-space-compact));',
    );
    expect(native).toContain(
      'block-size: calc(100% + 2 * var(--ui-time-field-slop-block));',
    );
    expect(native).toContain(
      'margin: calc(var(--ui-time-field-slop-block) * -1) calc(var(--sys-space-compact) * -1);',
    );
    // The same amounts as padding keep what the control adds to the field's
    // own size at nothing.
    expect(native).toContain(
      'padding: var(--ui-time-field-slop-block) var(--sys-space-compact);',
    );
    // The field keeps the small rung's box.
    expect(rule('.ui-time-field')).toContain(
      'min-block-size: var(--control-size-small);',
    );
  });
});
