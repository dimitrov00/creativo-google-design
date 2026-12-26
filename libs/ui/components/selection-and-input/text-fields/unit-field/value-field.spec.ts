import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { UiTimeField } from '../../pickers/time-field/time-field';
import { UiUnitField } from './unit-field';
import type { UiValueFieldStyle } from './unit-field.context';

/*
 * THE VALUE FIELD'S CAPSULE (A.3, owner ruling R18; ≙ the grey capsule a
 * compact `DatePicker` draws round its value in a `Form` row). One recipe
 * for both value fields: each host carries the part's class and stamps the
 * style it draws, and both load the one sheet. The capsule is the
 * control's own look, so it is the default; `plain` is the owner's opt-out.
 */
@Component({
  imports: [UiTimeField, UiUnitField],
  template: `
    <ui-unit-field
      class="duration"
      uiUnit="мин"
      uiLabel="Времетраене"
      [uiValue]="minutes()"
      [uiValueFieldStyle]="fieldStyle()"
      [uiDisabled]="disabled()"
    />
    <ui-time-field
      class="start"
      uiLabel="Начало"
      [uiValue]="start()"
      [uiValueFieldStyle]="fieldStyle()"
      [uiDisabled]="disabled()"
    />
    <ui-unit-field class="bare" uiUnit="€" uiLabel="Цена" uiDisabled />
    <ui-time-field class="unset" uiLabel="Край" />
  `,
})
class Host {
  readonly minutes = signal('45');
  readonly start = signal('09:30');
  readonly fieldStyle = signal<UiValueFieldStyle>('bordered');
  readonly disabled = signal(false);
}

describe('the value field’s capsule', () => {
  function render() {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const field = (name: string) =>
      host.querySelector(`.${name}`) as HTMLElement;
    return { fixture, field };
  }

  it('is one part on both value fields: the capsule unasked, plain when the owner draws the surface', () => {
    const { fixture, field } = render();
    // Nothing written: the capsule, the control's own look.
    for (const name of ['bare', 'unset']) {
      expect(field(name).classList.contains('ui-value-field')).toBe(true);
      expect(field(name).dataset['valueFieldStyle']).toBe('bordered');
    }
    for (const name of ['duration', 'start']) {
      expect(field(name).classList.contains('ui-value-field')).toBe(true);
      expect(field(name).dataset['valueFieldStyle']).toBe('bordered');
      // Away from a row, the regular rung: the capsule's height there.
      expect(field(name).dataset['controlSize']).toBe('regular');
    }
    fixture.componentInstance.fieldStyle.set('plain');
    fixture.detectChanges();
    for (const name of ['duration', 'start']) {
      expect(field(name).dataset['valueFieldStyle']).toBe('plain');
    }
  });

  it('dims and takes the input out of reach while disabled (≙ .disabled)', () => {
    const { fixture, field } = render();
    const native = (name: string) =>
      field(name).querySelector('input') as HTMLInputElement;
    for (const name of ['duration', 'start']) {
      expect(field(name).hasAttribute('data-disabled')).toBe(false);
      expect(native(name).disabled).toBe(false);
    }
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    for (const name of ['duration', 'start']) {
      expect(field(name).hasAttribute('data-disabled')).toBe(true);
      expect(native(name).disabled).toBe(true);
    }
    // The bare attribute says it too.
    expect(field('bare').hasAttribute('data-disabled')).toBe(true);
    expect(native('bare').disabled).toBe(true);
  });

  it('keeps a disabled time field’s picker shut', () => {
    const { fixture, field } = render();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    const native = field('start').querySelector('input') as HTMLInputElement;
    const showPicker = vi.fn();
    Object.defineProperty(native, 'showPicker', { value: showPicker });
    native.dispatchEvent(new MouseEvent('click'));
    expect(showPicker).not.toHaveBeenCalled();
  });

  it('is loaded by both fields from the one sheet', () => {
    for (const [file, sheet] of [
      ['unit-field.ts', "'./value-field.css'"],
      [
        '../../pickers/time-field/time-field.ts',
        "'../../text-fields/unit-field/value-field.css'",
      ],
    ] as const) {
      const source = readFileSync(resolve(__dirname, file), 'utf8');
      expect(source).toMatch(/styleUrls: \[[^\]]*\]/);
      expect(/styleUrls: \[([^\]]*)\]/.exec(source)?.[1]).toContain(sheet);
    }
  });
});

/*
 * THE RECIPE, read from the sheet (jsdom lays nothing out and paints
 * nothing): the bordered button's neutral face, the date pill's open wash,
 * the compact padding each field's target reaches across, the rung's
 * height, and the unit at the capsule's ink. The contrast of its ink on
 * its fill and its wash is held in libs/ui/support/tokens (accent-label.spec.ts,
 * accent-rule.spec.ts).
 */
describe('value-field.css', () => {
  function folded(path: string): string {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the DS's own stylesheets.
    return readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
  }
  const css = folded(resolve(__dirname, 'value-field.css'));
  const button = folded(
    resolve(__dirname, '../../../menus-and-actions/buttons/button.css'),
  );
  const datePill = folded(
    resolve(__dirname, '../../date-pickers/date-pill/date-pill.css'),
  );

  /** One rule's declarations, found by its exact (folded) selector. */
  function rule(sheet: string, selector: string): Map<string, string> {
    const at = sheet.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no rule «${selector}»`);
    const body = sheet.slice(
      sheet.indexOf('{', at) + 1,
      sheet.indexOf('}', at),
    );
    const found = new Map<string, string>();
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 0) continue;
      found.set(
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      );
    }
    return found;
  }

  const CAPSULE = ".ui-value-field[data-value-field-style='bordered']";

  it('wears the bordered button’s neutral face, under the primary ink', () => {
    const capsule = rule(css, CAPSULE);
    const neutral = rule(
      button,
      ".ui-button[data-button-style='bordered'][data-tint='neutral']",
    );
    expect(capsule.get('background')).toBe(neutral.get('background'));
    expect(capsule.get('color')).toBe(neutral.get('color'));
    expect(capsule.get('color')).toBe('var(--sys-color-foreground)');
  });

  it('is a capsule at the row’s small rung, the regular one away from a row, padded by the step each target reaches across', () => {
    const capsule = rule(css, CAPSULE);
    expect(capsule.get('border-radius')).toBe('var(--control-radius-capsule)');
    expect(capsule.get('min-block-size')).toBe('var(--control-size-small)');
    expect(capsule.get('padding-inline')).toBe('var(--sys-space-compact)');
    expect(
      rule(css, `${CAPSULE}[data-control-size='regular']`).get(
        'min-block-size',
      ),
    ).toBe('var(--control-size-regular)');
    // The unit field's label and the time field's native control reach
    // across exactly that step.
    const unit = folded(resolve(__dirname, 'unit-field.css'));
    expect(rule(unit, '.ui-unit-field__label').get('padding')).toBe(
      'var(--ui-unit-field-slop-block) var(--sys-space-compact)',
    );
    const time = folded(
      resolve(__dirname, '../../pickers/time-field/time-field.css'),
    );
    expect(rule(time, '.ui-time-field__native').get('padding')).toBe(
      'var(--ui-time-field-slop-block) var(--sys-space-compact)',
    );
  });

  it('washes in the accent while it is edited or pressed — the date pill’s open wash — and never while disabled', () => {
    const open = rule(
      css,
      `${CAPSULE}:not([data-disabled]):is(:focus-within, :active)`,
    );
    expect(open.get('background')).toBe(
      rule(datePill, ".ui-date-pill__trigger[aria-expanded='true']").get(
        'background',
      ),
    );
    expect(open.get('background')).toBe(
      'color-mix(in srgb, var(--sys-color-accent) 18%, transparent)',
    );
  });

  it('prints the unit at the capsule’s ink, in the unit field’s own sheet', () => {
    // The knob stays the plain field's owner's: no sheet of the field sets
    // it, so the capsule says the unit's ink on the unit field's own parts.
    expect(css).not.toContain('--ui-unit-field-unit-ink:');
    const unit = folded(resolve(__dirname, 'unit-field.css'));
    expect(unit).not.toContain('--ui-unit-field-unit-ink:');
    expect(
      rule(
        unit,
        ".ui-unit-field[data-value-field-style='bordered'] .ui-unit-field__unit",
      ).get('color'),
    ).toBe('currentColor');
  });

  it('keeps an empty capsule’s prompt the quiet on-fill word, never the value’s ink (≙ a TextField’s prompt)', () => {
    const unit = folded(resolve(__dirname, 'unit-field.css'));
    // The capsule's own rung, not the plain field's knob: an owner's
    // `--ui-unit-field-unit-ink` never turns a prompt into a figure.
    expect(
      rule(
        unit,
        ".ui-unit-field[data-value-field-style='bordered'] .ui-unit-field__native::placeholder",
      ).get('color'),
    ).toBe('var(--sys-color-secondary-label-on-fill)');
  });

  it('dims a disabled unit field once, on the host: its input never dims again', () => {
    const unit = folded(resolve(__dirname, 'unit-field.css'));
    // `[data-disabled]` (modifiers.css) dims the host; iOS Safari's own
    // sheet would dim the disabled input a second time.
    expect(unit).not.toContain('--sys-opacity-disabled');
    expect(css).not.toContain('--sys-opacity-disabled');
    expect(rule(unit, '.ui-unit-field__native:disabled').get('opacity')).toBe(
      '1',
    );
  });

  it('names only its own part: no field, no other element', () => {
    for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
      const trimmed = (selector ?? '').trim();
      if (trimmed.startsWith('@layer')) continue;
      expect(trimmed.startsWith('.ui-value-field')).toBe(true);
      expect(trimmed).not.toMatch(/\.ui-(?!value-field)/);
    }
  });
});
