import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  model,
  signal,
} from '@angular/core';

type UiOtpSlotState = 'active' | 'filled' | 'idle';

/**
 * Custom element — fixed-length OTP input made of native, individually
 * focusable slots.
 *
 * Autofill/paste semantics: every slot is `inputmode="numeric"
 * autocomplete="one-time-code" pattern="[0-9]*"` (never `type="number"`),
 * and any multi-character arrival — a paste, an iOS keyboard code
 * suggestion, WebOTP — is DISTRIBUTED across the slots from the receiving
 * one onward (no `maxlength` attribute: browsers would truncate the paste
 * to one character before we ever saw it).
 *
 * One keystroke is one digit, in the slot it was typed in: a slot's digit is
 * selected whenever the slot takes focus or a tap, so typing REPLACES it,
 * and a keystroke that still lands beside the digit (the caret was moved
 * with an arrow key) replaces it too instead of spilling into the next slot.
 *
 * The slots are one group: `uiLabel` names it («Код от имейла»), and each
 * slot says which digit it is through `uiSlotLabel`.
 *
 * @uiPurpose The one-time code: a fixed run of single-digit slots that takes a
 *   paste or the keyboard's code suggestion.
 * @uiSwiftUI `TextField` with `.textContentType(.oneTimeCode)`
 * @uiAliases otp, one-time code, verification code, pin input, sms code
 * @uiNotThis A promo or gift code is `ui-code-field`.
 */
@Component({
  selector: 'ui-otp-field',
  template: `
    @for (i of indices(); track i) {
      <input
        class="ui-otp-field__slot"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        pattern="[0-9]*"
        [disabled]="uiDisabled()"
        [attr.data-state]="stateFor(i)"
        [value]="charAt(i)"
        (input)="onInput(i, $event)"
        (paste)="onPaste(i, $event)"
        (keydown)="onKeydown(i, $event)"
        (focus)="onFocus(i, $event)"
        (click)="selectDigit($event)"
        (blur)="onBlur(i)"
        [attr.aria-label]="slotLabel(i)"
        [attr.aria-invalid]="uiInvalid() ? true : null"
      />
    }
  `,
  styleUrl: './otp-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-otp-field',
    role: 'group',
    '[attr.aria-label]': 'uiLabel()',
    '[attr.data-invalid]': 'uiInvalid() ? "" : null',
    '[attr.data-disabled]': 'uiDisabled() ? "" : null',
    '[attr.data-accepted]': 'uiAccepted() ? "" : null',
  },
})
export class UiOtpField {
  readonly uiLength = input(6);
  readonly value = model('');
  /**
   * The code was refused. The host carries the styling hook and every slot
   * says `aria-invalid`, since the slots are what a screen reader lands on.
   */
  readonly uiInvalid = input(false);
  /**
   * The group's accessible name: what the code is («Код от имейла»). Leave
   * it out only when the owner names the host itself with `aria-labelledby`.
   */
  readonly uiLabel = input<string | null>(null);
  /**
   * What each slot is called. A word is followed by the slot's position
   * («Цифра» reads «Цифра 1»); a function gets the position, counted from
   * one, and the length, for a language that orders the words differently.
   */
  readonly uiSlotLabel = input<
    string | ((position: number, length: number) => string)
  >('Digit');
  /** Locks every slot (e.g. the auth flow's auto-verify "checking" state). */
  readonly uiDisabled = input(false);
  /**
   * The code was right: every slot rings in the accent at full ink, locked
   * or not — the field's half of a success beat (the auth code step's
   * `ui-progress-disc` fills beside it), never the dimmed locked look.
   */
  readonly uiAccepted = input(false);

  protected readonly focusedIndex = signal<number | null>(null);
  protected readonly indices = computed(() =>
    Array.from({ length: this.uiLength() }, (_, i) => i),
  );

  protected charAt(i: number): string {
    // eslint-disable-next-line security/detect-object-injection -- `i` is a numeric loop index derived from `indices()`, never external input.
    return this.value()[i] ?? '';
  }

  protected stateFor(i: number): UiOtpSlotState {
    if (this.focusedIndex() === i) {
      return 'active';
    }
    return this.charAt(i) !== '' ? 'filled' : 'idle';
  }

  protected slotLabel(i: number): string {
    const label = this.uiSlotLabel();
    return typeof label === 'function'
      ? label(i + 1, this.uiLength())
      : `${label} ${i + 1}`;
  }

  protected onFocus(i: number, event: FocusEvent): void {
    this.focusedIndex.set(i);
    this.selectDigit(event);
  }

  /**
   * Selects the slot's digit, so the next keystroke replaces it. On focus,
   * and again on a tap: a pointer places its caret after the focus event and
   * would leave it beside the digit.
   */
  protected selectDigit(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    inputEl.setSelectionRange(0, inputEl.value.length);
  }

  protected onInput(i: number, event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const previous = this.charAt(i);
    const typed = typedBeside(previous, inputEl.value, event);
    const raw = typed ?? inputEl.value;
    if (raw.length > 1) {
      // Autofill / programmatic multi-char entry — distribute like a paste.
      this.fillFrom(i, raw, inputEl);
      return;
    }
    const char = raw.slice(-1);
    if (char && !/[0-9]/.test(char)) {
      // Digits only — `inputmode`/`pattern` shape the mobile keyboard but
      // do NOT block hardware-keyboard letters; the paste path already
      // strips non-digits, this closes the single-keystroke hole.
      inputEl.value = previous;
      return;
    }
    const chars = this.value().split('');
    // eslint-disable-next-line security/detect-object-injection -- `i` is a numeric loop index derived from `indices()`, never external input.
    chars[i] = char;
    this.value.set(chars.join(''));
    if (typed !== null) {
      // The slot still shows both characters, and the binding rewrites it
      // only when the digit changed: the same digit typed again would stay
      // doubled.
      inputEl.value = char;
    }

    if (char && i < this.uiLength() - 1) {
      this.focusSlot(inputEl, i + 1);
    }
  }

  protected onPaste(i: number, event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text') ?? '';
    if (!text) return;
    event.preventDefault();
    this.fillFrom(i, text, event.target as HTMLInputElement);
  }

  /**
   * Distributes the digits of `text` across the slots starting at `start`
   * (a full-length code always fills from slot 0 — the common "paste the
   * whole code anywhere" gesture), then focuses the slot after the last
   * written digit.
   */
  private fillFrom(
    start: number,
    text: string,
    origin: HTMLInputElement,
  ): void {
    const digits = text.replace(/\D/g, '');
    if (!digits) {
      // Nothing usable — restore the slot's rendered value.
      origin.value = this.charAt(start);
      return;
    }
    const length = this.uiLength();
    const from = digits.length >= length ? 0 : start;
    const chars = Array.from(
      { length },
      // eslint-disable-next-line security/detect-object-injection -- `index` is a numeric Array.from index, never external input.
      (_, index) => this.value()[index] ?? '',
    );
    let written = 0;
    for (; written < digits.length && from + written < length; written++) {
      chars[from + written] = digits.charAt(written);
    }
    this.value.set(chars.join(''));
    const focusIndex = Math.min(from + written, length - 1);
    origin.value = this.charAt(start);
    this.focusSlot(origin, focusIndex);
  }

  protected onKeydown(i: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace' && this.charAt(i) === '' && i > 0) {
      this.focusSlot(event.target as HTMLInputElement, i - 1);
    }
  }

  protected onBlur(i: number): void {
    if (this.focusedIndex() === i) {
      this.focusedIndex.set(null);
    }
  }

  private focusSlot(current: HTMLInputElement, index: number): void {
    const slots = current
      .closest('.ui-otp-field')
      ?.querySelectorAll<HTMLInputElement>('.ui-otp-field__slot');
    // eslint-disable-next-line security/detect-object-injection -- `index` is a numeric slot offset, never external input.
    slots?.[index]?.focus();
  }
}

/**
 * The one character a keystroke added to a slot that already held
 * `previous`, or `null` when what arrived is not that.
 *
 * A filled slot whose caret was moved off the selection receives its old
 * digit and the new one together («4» typed after «7» reads «74»). Read as a
 * two-digit code that would be written across this slot and the next, and
 * the neighbour's digit would be lost. The event says what was typed where
 * the engine reports it; otherwise the new character is the one that is not
 * the old digit. Two characters that do not hold the old digit replaced it
 * together: that is a short code, and it is distributed.
 */
function typedBeside(
  previous: string,
  raw: string,
  event: Event,
): string | null {
  if (previous === '' || raw.length !== 2) return null;
  const data = event instanceof InputEvent ? event.data : null;
  if (data !== null) return data.length === 1 ? data : null;
  if (raw.startsWith(previous)) return raw.slice(1);
  if (raw.endsWith(previous)) return raw.slice(0, 1);
  return null;
}
