import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiUnitField } from './unit-field';

@Component({
  imports: [UiUnitField],
  template: `
    <label for="tip">Tip</label>
    <ui-unit-field
      uiId="tip"
      [uiValue]="value()"
      uiUnit="€"
      uiPlaceholder="0,00"
      uiTestId="tip-field"
      (uiInput)="typed.set($event)"
      (uiValueChange)="accept($event)"
    />
  `,
})
class Host {
  readonly value = signal('');
  readonly typed = signal('');
  /** Accepts two decimals only, formatted; refuses the rest. */
  accept(raw: string): void {
    const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(raw.trim());
    if (!match) return;
    this.value.set(`${match[1]},${(match[2] ?? '').padEnd(2, '0')}`);
  }
}

describe('UiUnitField', () => {
  async function render() {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const native = fixture.nativeElement.querySelector(
      '[data-testid="tip-field"]',
    ) as HTMLInputElement;
    return { fixture, host: fixture.nativeElement as HTMLElement, native };
  }

  it('says the unit beside the figure, and a placeholder rather than a blank', async () => {
    const { host, native } = await render();
    expect(native.value).toBe('');
    expect(native.getAttribute('placeholder')).toBe('0,00');
    const unit = host.querySelector('.ui-unit-field__unit');
    expect(unit?.textContent?.trim()).toBe('€');
    expect(unit?.getAttribute('aria-hidden')).toBe('true');
    expect(native.getAttribute('aria-describedby')).toBe(unit?.id);
    // The sizer holds what the field shows — the placeholder, for now.
    expect(
      host.querySelector('.ui-unit-field__sizer')?.textContent?.trim(),
    ).toBe('0,00');
  });

  it('takes a tap anywhere on the field, and stays named by its own label alone', async () => {
    const { host, native } = await render();
    const wrapper = native.closest('label');
    expect(wrapper?.classList.contains('ui-unit-field__label')).toBe(true);
    // The unit is inside the label, so a tap on it lands in the input.
    const unit = host.querySelector<HTMLElement>('.ui-unit-field__unit');
    expect(wrapper?.contains(unit)).toBe(true);
    let reached = 0;
    native.addEventListener('click', () => reached++);
    unit?.click();
    expect(reached).toBe(1);
    // Everything the wrapper holds besides the input is hidden from the
    // name: the `<label for>` beside the field is the only one with words.
    const words = Array.from(native.labels ?? []).map((label) =>
      Array.from(label.childNodes)
        .filter(
          (node) =>
            node !== native &&
            node.nodeType !== Node.COMMENT_NODE &&
            (node as Element).getAttribute?.('aria-hidden') !== 'true',
        )
        .map((node) => node.textContent?.trim() ?? '')
        .join(''),
    );
    expect(words.filter((word) => word !== '')).toEqual(['Tip']);
  });

  it('reports what was typed, then shows what the owner accepted', async () => {
    const { fixture, native } = await render();
    native.value = '12,5';
    native.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.typed()).toBe('12,5');
    native.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(native.value).toBe('12,50');

    // Refused: the field springs back rather than sitting there looking saved.
    native.value = 'free';
    native.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(native.value).toBe('12,50');
  });
});

/*
 * THE TARGET, READ FROM THE STYLESHEET (jsdom lays nothing out). The label
 * around the figure and its unit is what reaches past the field.
 */
describe('unit-field.css', () => {
  const css = readFileSync(resolve(__dirname, 'unit-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in unit-field.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('reaches the 44 floor and the pill’s padding, and hands the room back', () => {
    const label = rule('.ui-unit-field__label');
    expect(label).toContain(
      'margin: calc(var(--ui-unit-field-slop-block) * -1) calc(var(--sys-space-compact) * -1);',
    );
    expect(label).toContain(
      'padding: var(--ui-unit-field-slop-block) var(--sys-space-compact);',
    );
    // The field keeps the small rung's box.
    expect(rule('.ui-unit-field')).toContain(
      'min-block-size: var(--control-size-small);',
    );
  });
});
