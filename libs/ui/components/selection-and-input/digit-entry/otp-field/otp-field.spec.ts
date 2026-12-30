import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiOtpField } from './otp-field';

@Component({
  imports: [UiOtpField],
  template: `<ui-otp-field
    [uiLength]="4"
    [(value)]="value"
    [uiInvalid]="invalid()"
    [uiDisabled]="disabled()"
    [uiAccepted]="accepted()"
    [uiLabel]="label()"
    [uiSlotLabel]="slotLabel()"
  />`,
})
class HostComponent {
  value = '';
  readonly invalid = signal(false);
  readonly disabled = signal(false);
  readonly accepted = signal(false);
  readonly label = signal<string | null>(null);
  readonly slotLabel = signal<
    string | ((position: number, length: number) => string)
  >('Digit');
}

function pasteEvent(text: string): ClipboardEvent {
  const event = new Event('paste', {
    bubbles: true,
    cancelable: true,
  }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => text },
  });
  return event;
}

describe('UiOtpField', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  function slot(index: number): HTMLInputElement {
    return fixture.nativeElement.querySelector(
      `[aria-label="Digit ${index + 1}"]`,
    );
  }

  function slots(): HTMLInputElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.ui-otp-field__slot'),
    );
  }

  /** One keystroke as the engine reports it: the slot's new text and what was typed. */
  function type(target: HTMLInputElement, value: string, data?: string): void {
    target.value = value;
    target.dispatchEvent(
      data === undefined
        ? new Event('input')
        : new InputEvent('input', { data, inputType: 'insertText' }),
    );
    fixture.detectChanges();
  }

  it('renders one input slot per uiLength', () => {
    fixture.detectChanges();
    const slots = fixture.nativeElement.querySelectorAll('.ui-otp-field__slot');
    expect(slots.length).toBe(4);
  });

  it('propagates data-invalid onto the host', async () => {
    fixture.detectChanges();
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement =
      fixture.nativeElement.querySelector('ui-otp-field');
    expect(host.getAttribute('data-invalid')).toBe('');
  });

  it('says the refusal on every slot, where a screen reader lands', () => {
    fixture.detectChanges();
    expect(slots().every((s) => !s.hasAttribute('aria-invalid'))).toBe(true);
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    expect(slots().map((s) => s.getAttribute('aria-invalid'))).toEqual([
      'true',
      'true',
      'true',
      'true',
    ]);
  });

  it('is one group, named by uiLabel', () => {
    fixture.detectChanges();
    const host: HTMLElement =
      fixture.nativeElement.querySelector('ui-otp-field');
    expect(host.getAttribute('role')).toBe('group');
    expect(host.hasAttribute('aria-label')).toBe(false);
    fixture.componentInstance.label.set('Код от имейла');
    fixture.detectChanges();
    expect(host.getAttribute('aria-label')).toBe('Код от имейла');
  });

  it('names each slot by uiSlotLabel: a word before the position, or a function', () => {
    fixture.detectChanges();
    expect(slots().map((s) => s.getAttribute('aria-label'))).toEqual([
      'Digit 1',
      'Digit 2',
      'Digit 3',
      'Digit 4',
    ]);
    fixture.componentInstance.slotLabel.set('Цифра');
    fixture.detectChanges();
    expect(slots()[2]?.getAttribute('aria-label')).toBe('Цифра 3');
    fixture.componentInstance.slotLabel.set(
      (position, length) => `${position}. от ${length}`,
    );
    fixture.detectChanges();
    expect(slots()[2]?.getAttribute('aria-label')).toBe('3. от 4');
  });

  it('slots carry one-time-code autofill semantics, never type=number', () => {
    fixture.detectChanges();
    const first = slot(0);
    expect(first.getAttribute('type')).toBe('text');
    expect(first.getAttribute('inputmode')).toBe('numeric');
    expect(first.getAttribute('autocomplete')).toBe('one-time-code');
    expect(first.getAttribute('pattern')).toBe('[0-9]*');
    // No maxlength — it would truncate a pasted code to one char before
    // the paste handler ever ran.
    expect(first.hasAttribute('maxlength')).toBe(false);
  });

  it('uiDisabled locks every slot and stamps data-disabled', async () => {
    fixture.detectChanges();
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement =
      fixture.nativeElement.querySelector('ui-otp-field');
    expect(host.getAttribute('data-disabled')).toBe('');
    expect(slot(0).disabled).toBe(true);
    expect(slot(3).disabled).toBe(true);
  });

  it('uiAccepted stamps data-accepted, and nothing else changes', async () => {
    fixture.detectChanges();
    const host: HTMLElement =
      fixture.nativeElement.querySelector('ui-otp-field');
    expect(host.hasAttribute('data-accepted')).toBe(false);
    fixture.componentInstance.accepted.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.getAttribute('data-accepted')).toBe('');
    expect(slot(0).disabled).toBe(false);
  });

  it('typing a digit fills the slot and advances focus to the next slot', () => {
    fixture.detectChanges();
    const first = slot(0);
    first.value = '1';
    first.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('1');
    expect(document.activeElement).toBe(slot(1));
  });

  it('rejects a non-digit keystroke — the slot stays empty and the value untouched', () => {
    // inputmode/pattern shape the mobile keyboard but never block hardware
    // keys; the component itself is the digits-only gate.
    fixture.detectChanges();
    const first = slot(0);
    first.value = 'a';
    first.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('');
    expect(first.value).toBe('');
  });

  it('a full-length paste distributes across all slots from the start', () => {
    fixture.detectChanges();
    // Pasted into a MIDDLE slot — a complete code still fills from slot 0.
    slot(2).dispatchEvent(pasteEvent('4928'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('4928');
    expect(slot(0).value).toBe('4');
    expect(slot(3).value).toBe('8');
  });

  it('strips non-digits from a pasted code', () => {
    fixture.detectChanges();
    slot(0).dispatchEvent(pasteEvent('49-28'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('4928');
  });

  it('a partial paste fills forward from the receiving slot', () => {
    fixture.componentInstance.value = '12';
    fixture.detectChanges();
    slot(2).dispatchEvent(pasteEvent('34'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('1234');
  });

  it('a multi-character input (autofill) distributes like a paste', () => {
    fixture.detectChanges();
    const first = slot(0);
    first.value = '4928';
    first.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.value).toBe('4928');
    expect(slot(1).value).toBe('9');
  });

  it('selects a slot’s digit on focus and on a tap, so typing replaces it', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    const second = slot(1);
    second.focus();
    expect([second.selectionStart, second.selectionEnd]).toEqual([0, 1]);
    // A pointer places its caret after the focus event; the tap selects again.
    second.setSelectionRange(1, 1);
    second.click();
    expect([second.selectionStart, second.selectionEnd]).toEqual([0, 1]);
  });

  it('a keystroke beside a filled slot’s digit replaces it and leaves the neighbour alone', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    // The caret sat after the «9»: the slot now reads both characters.
    type(slot(1), '97');
    expect(fixture.componentInstance.value).toBe('4728');
    expect(slot(1).value).toBe('7');
    expect(slot(2).value).toBe('2');
    expect(document.activeElement).toBe(slot(2));

    // The caret sat before the digit: the new character leads.
    type(slot(2), '52');
    expect(fixture.componentInstance.value).toBe('4758');
    expect(slot(3).value).toBe('8');
  });

  it('reads what was typed from the event where the engine reports it', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    type(slot(0), '34', '3');
    expect(fixture.componentInstance.value).toBe('3928');
    expect(slot(1).value).toBe('9');
  });

  it('the same digit typed beside itself does not stay doubled in the slot', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    type(slot(1), '99');
    expect(fixture.componentInstance.value).toBe('4928');
    expect(slot(1).value).toBe('9');
  });

  it('a letter typed beside a filled slot’s digit is refused and the digit stays', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    type(slot(1), '9a');
    expect(fixture.componentInstance.value).toBe('4928');
    expect(slot(1).value).toBe('9');
  });

  it('a whole code arriving in a filled slot still fills every slot', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    // Autofill over the selected digit, as one multi-character entry.
    type(slot(1), '1357', '1357');
    expect(fixture.componentInstance.value).toBe('1357');
    // A paste, into the last slot.
    slot(3).dispatchEvent(pasteEvent('2468'));
    fixture.detectChanges();
    expect(fixture.componentInstance.value).toBe('2468');
  });

  it('two digits that replaced a filled slot’s digit are a short code, not a keystroke', () => {
    fixture.componentInstance.value = '4928';
    fixture.detectChanges();
    type(slot(1), '13');
    expect(fixture.componentInstance.value).toBe('4138');
  });

  it('a press on an empty slot lands on the first empty one', () => {
    fixture.componentInstance.value = '12';
    fixture.detectChanges();
    const press = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    slot(3).dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(slot(2));
  });

  it('a press on a typed digit, or on the first empty slot, is left where it is', () => {
    fixture.componentInstance.value = '12';
    fixture.detectChanges();
    for (const index of [0, 1, 2]) {
      const press = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      slot(index).dispatchEvent(press);
      expect(press.defaultPrevented).toBe(false);
    }
  });

  it('a press on an empty field lands on the first slot', () => {
    fixture.detectChanges();
    slot(2).dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(slot(0));
  });

  it('a focused digit is selected, and one key replaces it without touching the next slot', () => {
    fixture.componentInstance.value = '1234';
    fixture.detectChanges();
    const second = slot(1);
    second.focus();
    expect(second.selectionStart).toBe(0);
    expect(second.selectionEnd).toBe(1);
    // The caret stood after the digit: the slot's text is «old + new».
    second.value = '27';
    second.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertText',
        data: '7',
      }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.value).toBe('1734');
    expect(second.value).toBe('7');
    expect(document.activeElement).toBe(slot(2));
  });

  it('backspace on an empty slot moves focus back to the previous slot', () => {
    fixture.detectChanges();
    const first = slot(0);
    const second = slot(1);
    second.focus();
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));
    fixture.detectChanges();

    expect(document.activeElement).toBe(first);
  });
});

/*
 * THE DIMMING, READ FROM THE STYLESHEET (jsdom cascades no layers). The host
 * carries `[data-disabled]`'s opacity once (modifiers.css); a slot that
 * dimmed again read at 0.4 of 0.4.
 */
describe('otp-field.css', () => {
  const css = readFileSync(resolve(__dirname, 'otp-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in otp-field.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('keeps the slots inside a narrow column without shortening their tap height', () => {
    expect(rule('.ui-otp-field')).toContain('max-inline-size: 100%');
    expect(rule('.ui-otp-field__slot')).toContain('min-inline-size: 0');
    expect(rule('.ui-otp-field__slot')).toContain(
      'block-size: var(--control-size-regular)',
    );
    expect(css).toContain(
      '@media (max-width: 21.25rem) { .ui-otp-field { gap: var(--sys-space-tight);',
    );
  });

  it('dims a locked field once, on the host', () => {
    expect(css).not.toContain('--sys-opacity-disabled');
    expect(rule('.ui-otp-field__slot:disabled')).toBe('opacity: 1;');
  });

  it('keeps the accepted beat at full ink while locked', () => {
    expect(rule('.ui-otp-field[data-accepted][data-disabled]')).toBe(
      'opacity: 1;',
    );
  });
});
