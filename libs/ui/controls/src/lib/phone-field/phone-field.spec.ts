import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CountryIso2 } from '@creativo/domains/foundation/components';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import { UiControlSizeDirective } from '@creativo/ui/environment';
import { afterEach, vi } from 'vitest';
import { UiPhoneField } from './phone-field';

// The component loads `PhoneSystem` lazily (`./phone-field.lazy`); the spec
// reads the same system statically to compute its expectations.
const BG = CountryIso2.of('BG');
const DE = CountryIso2.of('DE');

@Component({
  imports: [UiPhoneField],
  template: `<ui-phone-field
    [defaultCountry]="defaultCountry"
    [(country)]="country"
    [(value)]="value"
    label="Phone number"
    [error]="error()"
  />`,
})
class HostComponent {
  defaultCountry = BG;
  readonly country = signal<CountryIso2 | null>(null);
  readonly value = signal<string | null>(null);
  readonly error = signal<string | null>(null);
}

/** The same field named for Bulgarian — the picker's per-locale naming. */
@Component({
  imports: [UiPhoneField],
  template: `<ui-phone-field
    [defaultCountry]="defaultCountry"
    label="Телефон"
    locale="bg"
  />`,
})
class BulgarianHostComponent {
  defaultCountry = BG;
}

/** ≙ `.controlSize(.large)` on a container: it reaches the field inside. */
@Component({
  imports: [UiPhoneField, UiControlSizeDirective],
  template: `
    <div uiControlSize="large">
      <ui-phone-field label="Phone" data-testid="inherits" />
      <ui-phone-field label="Phone" uiControlSize="small" data-testid="own" />
    </div>
    <ui-phone-field label="Phone" data-testid="alone" />
  `,
})
class SizedHostComponent {}

describe('UiPhoneField — the size a container sets', () => {
  it('takes its own size, then its container’s, then regular', async () => {
    await TestBed.configureTestingModule({
      imports: [SizedHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(SizedHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const size = (testId: string) =>
      (fixture.nativeElement as HTMLElement)
        .querySelector(`[data-testid="${testId}"]`)
        ?.getAttribute('data-control-size');

    expect(size('inherits')).toBe('large');
    expect(size('own')).toBe('small');
    expect(size('alone')).toBe('regular');
  });

  it('keeps its picker at the regular rung, in a popover and in a sheet, whatever the container set (A.12)', async () => {
    await TestBed.configureTestingModule({
      imports: [SizedHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(SizedHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector<HTMLElement>('[data-testid="inherits"]');
    const search = () =>
      field?.querySelector<HTMLElement>('[data-testid="phone-field-search"]') ??
      null;
    const open = async (compact: boolean) => {
      // jsdom ships no matchMedia: the stub decides the presentation.
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: compact,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      field
        ?.querySelector<HTMLButtonElement>(
          '[data-testid="phone-field-trigger"]',
        )
        ?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    try {
      // The popover: the field large, its picker's search regular.
      await open(false);
      expect(field?.getAttribute('data-control-size')).toBe('large');
      expect(
        field?.querySelector('[data-testid="phone-field-popover"]'),
      ).not.toBeNull();
      expect(search()?.getAttribute('data-control-size')).toBe('regular');

      // Closed, then the sheet: the same.
      field
        ?.querySelector<HTMLButtonElement>(
          '[data-testid="phone-field-trigger"]',
        )
        ?.click();
      fixture.detectChanges();
      await open(true);
      expect(search()?.getAttribute('data-control-size')).toBe('regular');
      expect(field?.getAttribute('data-control-size')).toBe('large');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('UiPhoneField', () => {
  let fixture: ComponentFixture<HostComponent>;

  /** A real, valid national number for the default country — sourced from
   *  `PhoneSystem`'s own example data so validity is never a guess. */
  let exampleNational: string;
  let exampleDigits: string;

  beforeAll(() => {
    exampleNational = PhoneSystem.example(BG) as string;
    exampleDigits = exampleNational.replace(/\D/g, '');
  });

  const telInput = (): HTMLInputElement =>
    fixture.nativeElement.querySelector('[data-testid="phone-field-input"]');
  const trigger = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('[data-testid="phone-field-trigger"]');

  const type = (text: string): void => {
    const input = telInput();
    input.value = text;
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  const openPicker = async (): Promise<void> => {
    trigger().click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    // `PhoneSystem` is a lazy chunk behind PendingTasks —
    // whenStable resolves once it has landed.
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('formats the draft nationally as the user types (PhoneSystem formatting)', () => {
    type(exampleDigits);
    expect(telInput().value).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).formatted,
    );
  });

  it('shows the example number for the effective country as placeholder', () => {
    expect(telInput().placeholder).toBe(exampleNational);
  });

  it('emits E.164 only once the draft is valid, null otherwise', () => {
    type(exampleDigits.slice(0, 3));
    expect(fixture.componentInstance.value()).toBeNull();

    type(exampleDigits);
    expect(fixture.componentInstance.value()).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).e164,
    );

    // Deleting digits invalidates again — value returns to null.
    type(exampleDigits.slice(0, 4));
    expect(fixture.componentInstance.value()).toBeNull();
  });

  it('never writes the default into the country model — null until typed or picked', () => {
    expect(fixture.componentInstance.country()).toBeNull();
    expect(trigger().getAttribute('aria-label')).toContain('+359');

    type(exampleDigits);
    expect(fixture.componentInstance.country()).toBeNull();
  });

  it('switches the country model when a +international value is typed', () => {
    type('+49 171 2345678');
    expect(fixture.componentInstance.country()).toBe('DE');
  });

  it('prefilled +E.164 value populates the field and re-detects country', async () => {
    const e164 = PhoneSystem.formatDraft(exampleDigits, BG).e164 as string;
    fixture.componentInstance.value.set(e164);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.country()).toBe('BG');
    // Shown as typed digits are: the significant number, the dial code
    // left to the trigger — never «+359» twice.
    expect(telInput().value).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).formatted,
    );
    expect(telInput().value).not.toContain('+');
    // The model keeps the canonical value it was given.
    expect(fixture.componentInstance.value()).toBe(e164);
  });

  it('keeps the entered digits when the country changes from the picker', async () => {
    type(exampleDigits);
    await openPicker();

    const germany: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="phone-field-option-DE"]',
    );
    germany.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.country()).toBe('DE');
    expect(telInput().value.replace(/\D/g, '')).toBe(exampleDigits);
    expect(telInput().value).toBe(
      PhoneSystem.formatDraft(exampleDigits, DE).formatted,
    );
  });

  it('wires the APG combobox/listbox roles', async () => {
    const combo = trigger();
    expect(combo.getAttribute('role')).toBe('combobox');
    expect(combo.getAttribute('aria-haspopup')).toBe('listbox');
    expect(combo.getAttribute('aria-expanded')).toBe('false');

    await openPicker();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');

    const listbox: HTMLElement =
      fixture.nativeElement.querySelector('[role="listbox"]');
    expect(listbox).toBeTruthy();
    expect(combo.getAttribute('aria-controls')).toBe(listbox.id);

    const options = listbox.querySelectorAll('[role="option"]');
    expect(options.length).toBeGreaterThan(100);

    const selected = listbox.querySelector('[aria-selected="true"]');
    expect(selected?.getAttribute('data-testid')).toBe('phone-field-option-BG');
    // The selected row carries the checklist.done glyph.
    expect(selected?.querySelector('ui-icon')).toBeTruthy();
  });

  it('moves aria-activedescendant with arrow keys and selects on Enter', async () => {
    await openPicker();
    const search: HTMLInputElement = fixture.nativeElement.querySelector(
      '[data-testid="phone-field-search"]',
    );
    const listbox: HTMLElement =
      fixture.nativeElement.querySelector('[role="listbox"]');
    const before = listbox.getAttribute('aria-activedescendant');
    expect(before).toBeTruthy();

    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    fixture.detectChanges();
    const after = listbox.getAttribute('aria-activedescendant');
    expect(after).toBeTruthy();
    expect(after).not.toBe(before);
    // The row the field names says so itself (`uiActive`), and only it:
    // the row draws the ring, the field names no row's state.
    const active = listbox.querySelectorAll('.ui-list-row[data-active]');
    expect(active).toHaveLength(1);
    expect(active[0]?.id).toBe(after);

    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    fixture.detectChanges();
    // The active (next) option became the selected country and the picker
    // closed.
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    const expectedCode = after?.split('-option-')[1];
    expect(fixture.componentInstance.country()).toBe(expectedCode);
  });

  /* Listbox type-ahead: keystrokes inside the reset window refine one
     search; a keystroke after it starts a fresh one. The window is a
     monotonic interval (`performance.now()`), pinned here. */
  it('type-ahead refines inside its window and starts over after it', async () => {
    await openPicker();
    const listbox: HTMLElement =
      fixture.nativeElement.querySelector('[role="listbox"]');
    const press = (key: string): void => {
      listbox.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
      fixture.detectChanges();
    };
    const activeCode = (): string | undefined =>
      listbox.getAttribute('aria-activedescendant')?.split('-option-')[1];
    const now = vi.spyOn(performance, 'now');
    try {
      now.mockReturnValue(10_000);
      press('g');
      now.mockReturnValue(10_100);
      press('e');
      expect(activeCode()).toBe('GE');

      // 'b' 1 s later is a new search, not «geb» (which matches nothing
      // and would leave Georgia active).
      now.mockReturnValue(11_100);
      press('b');
      const active = activeCode();
      expect(active).not.toBe('GE');
      expect(
        fixture.nativeElement
          .querySelector(`[data-testid="phone-field-option-${active}"]`)
          ?.textContent?.trim()
          .toLowerCase()
          .startsWith('b'),
      ).toBe(true);
    } finally {
      now.mockRestore();
    }
  });

  it('filters countries by name, ISO code and dial code', async () => {
    await openPicker();
    const search: HTMLInputElement = fixture.nativeElement.querySelector(
      '[data-testid="phone-field-search"]',
    );

    search.value = '+359';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    let options = fixture.nativeElement.querySelectorAll('[role="option"]');
    expect(options.length).toBe(1);
    expect(options[0].getAttribute('data-testid')).toBe(
      'phone-field-option-BG',
    );

    search.value = 'germ';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    options = fixture.nativeElement.querySelectorAll('[role="option"]');
    expect(options.length).toBe(1);
    expect(options[0].getAttribute('data-testid')).toBe(
      'phone-field-option-DE',
    );
  });

  it('says no results outside the run, under the search', async () => {
    await openPicker();
    const search: HTMLInputElement = fixture.nativeElement.querySelector(
      '[data-testid="phone-field-search"]',
    );
    search.value = 'zzzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const empty: HTMLElement | null = fixture.nativeElement.querySelector(
      '.ui-phone-field__empty',
    );
    expect(empty).not.toBeNull();
    // Not a child of a list group, whose flatten would drop its padding.
    expect(empty?.closest('ui-list-group')).toBeNull();
    expect(empty?.closest('[role="listbox"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="option"]')).toBeNull();
  });

  it('renders aria-hidden SVG flag images on the trigger and picker rows', async () => {
    const triggerFlag = trigger().querySelector(
      '.ui-phone-field__flag',
    ) as HTMLImageElement;
    expect(triggerFlag).toBeTruthy();
    expect(triggerFlag.tagName).toBe('IMG');
    expect(triggerFlag.getAttribute('aria-hidden')).toBe('true');
    expect(triggerFlag.getAttribute('alt')).toBe('');
    expect(triggerFlag.getAttribute('src')).toBe('assets/flags/1x1/bg.svg');
    // The accessible name stays "Country code: Name +dial" — no flag.
    expect(trigger().getAttribute('aria-label')).not.toContain('flag');

    await openPicker();
    const bulgariaFlag = fixture.nativeElement.querySelector(
      '[data-testid="phone-field-option-BG"] .ui-phone-field__option-flag',
    ) as HTMLImageElement;
    expect(bulgariaFlag).toBeTruthy();
    expect(bulgariaFlag.tagName).toBe('IMG');
    expect(bulgariaFlag.getAttribute('aria-hidden')).toBe('true');
    expect(bulgariaFlag.getAttribute('src')).toBe('assets/flags/1x1/bg.svg');
  });

  it('re-renders a messy paste as the canonical national grouping', () => {
    // '08 88-12 34 56'-style mess: same digits, junk separators.
    const messy = `${exampleDigits.slice(0, 2)} ${exampleDigits.slice(
      2,
      4,
    )}-${exampleDigits.slice(4, 6)} ${exampleDigits.slice(6)}`;
    type(messy);
    expect(telInput().value).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).formatted,
    );
  });

  it('snaps the displayed text to canonical grouping on blur', () => {
    // Text the input event never processed (degraded/edge path): write the
    // DOM directly, then blur — the field must re-render canonically.
    const messy = `${exampleDigits.slice(0, 2)} ${exampleDigits.slice(
      2,
      4,
    )}-${exampleDigits.slice(4)}`;
    const input = telInput();
    input.value = messy;
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(input.value).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).formatted,
    );
    // The blur snap also re-syncs the model — pure E.164.
    expect(fixture.componentInstance.value()).toBe(
      PhoneSystem.formatDraft(exampleDigits, BG).e164,
    );
  });

  it('emits E.164 with no whitespace or punctuation, ever', () => {
    const messy = `${exampleDigits.slice(0, 3)} ${exampleDigits.slice(
      3,
      6,
    )}-${exampleDigits.slice(6)}`;
    type(messy);
    const value = fixture.componentInstance.value();
    expect(value).not.toBeNull();
    expect(value).toMatch(/^\+\d+$/);
  });

  it('reflects the consumer error input as data-invalid + aria-invalid', async () => {
    fixture.componentInstance.error.set('Too short');
    fixture.detectChanges();
    await fixture.whenStable();

    const host: HTMLElement =
      fixture.nativeElement.querySelector('ui-phone-field');
    expect(host.getAttribute('data-invalid')).toBe('');
    expect(telInput().getAttribute('aria-invalid')).toBe('true');
    const alert: HTMLElement =
      fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Too short');
    expect(telInput().getAttribute('aria-describedby')).toBe(alert.id);
  });

  describe('per-viewport presentation', () => {
    // jsdom ships no matchMedia — the component then falls back to the
    // sheet (exactly what every spec above exercises). Stubbing it decides
    // the split: matches=true is compact (sheet), false is regular
    // (anchored popover).
    const stubViewport = (compact: boolean): void => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: compact,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    };

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const popover = (): HTMLElement | null =>
      fixture.nativeElement.querySelector(
        '[data-testid="phone-field-popover"]',
      );
    const sheetPresented = (): boolean =>
      fixture.nativeElement
        .querySelector('ui-sheet')
        ?.hasAttribute('data-presented') ?? false;

    it('presents an anchored popover on regular widths, not the sheet', async () => {
      stubViewport(false);
      await openPicker();

      expect(popover()).toBeTruthy();
      expect(sheetPresented()).toBe(false);
      // The same combobox wiring: listbox + options render in the panel.
      const listbox = popover()?.querySelector('[role="listbox"]');
      expect(listbox).toBeTruthy();
      expect(
        listbox?.querySelectorAll('[role="option"]').length,
      ).toBeGreaterThan(100);
      expect(trigger().getAttribute('aria-expanded')).toBe('true');
    });

    it('keeps the sheet on compact widths', async () => {
      stubViewport(true);
      await openPicker();

      expect(popover()).toBeNull();
      expect(sheetPresented()).toBe(true);
    });

    it('re-resolves the presentation at every open (no reload needed)', async () => {
      stubViewport(false);
      await openPicker();
      expect(popover()).toBeTruthy();

      trigger().click(); // toggle closed
      fixture.detectChanges();
      expect(popover()).toBeNull();

      stubViewport(true); // "resize" to compact
      await openPicker();
      expect(popover()).toBeNull();
      expect(sheetPresented()).toBe(true);
    });

    it('selects from the popover and closes it', async () => {
      stubViewport(false);
      type(exampleDigits);
      await openPicker();

      const germany: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="phone-field-option-DE"]',
      );
      germany.click();
      fixture.detectChanges();

      expect(fixture.componentInstance.country()).toBe('DE');
      expect(popover()).toBeNull();
      expect(telInput().value.replace(/\D/g, '')).toBe(exampleDigits);
    });

    it('Escape closes the popover and returns focus to the trigger', async () => {
      stubViewport(false);
      await openPicker();
      const search: HTMLInputElement = fixture.nativeElement.querySelector(
        '[data-testid="phone-field-search"]',
      );

      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();

      expect(popover()).toBeNull();
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger());
    });

    it('frosts the search pinned under the sheet’s bar, and only there', async () => {
      const search = (): HTMLInputElement | null =>
        fixture.nativeElement.querySelector(
          '[data-testid="phone-field-search"]',
        );
      stubViewport(true);
      await openPicker();
      // ≙ `.background(.regularMaterial)` on the one view: the material's
      // own stamp, which text-field.css fills and modifiers.css frosts.
      expect(search()?.getAttribute('data-material')).toBe('regular');

      trigger().click();
      fixture.detectChanges();
      stubViewport(false);
      await openPicker();
      expect(popover()).toBeTruthy();
      expect(search()?.hasAttribute('data-material')).toBe(false);
    });

    it('an outside press closes the popover', async () => {
      stubViewport(false);
      await openPicker();
      expect(popover()).toBeTruthy();

      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(popover()).toBeNull();
    });
  });

  it('names and orders the picker countries in the field locale', async () => {
    const bulgarian = TestBed.createComponent(BulgarianHostComponent);
    bulgarian.detectChanges();
    await bulgarian.whenStable();
    bulgarian.detectChanges();

    const bgTrigger: HTMLButtonElement = bulgarian.nativeElement.querySelector(
      '[data-testid="phone-field-trigger"]',
    );
    bgTrigger.click();
    bulgarian.detectChanges();
    await bulgarian.whenStable();

    const options: HTMLElement[] = Array.from(
      bulgarian.nativeElement.querySelectorAll('[role="option"]'),
    );
    const bgRow = options.find(
      (option) =>
        option.getAttribute('data-testid') === 'phone-field-option-BG',
    );
    expect(bgRow?.textContent).toContain('България');

    // Sorted by the locale's collator, every row named.
    const names = options.map((option) => {
      const name = option.cloneNode(true) as HTMLElement;
      name.querySelector('.ui-phone-field__option-dial')?.remove();
      return (name.textContent ?? '').trim();
    });
    expect(names.every((name) => name !== '')).toBe(true);
    const collator = new Intl.Collator('bg');
    expect([...names].sort((a, b) => collator.compare(a, b))).toEqual(names);
  });
});

/*
 * FOCUS, DIMMING AND THE TARGET, READ FROM THE STYLESHEET (jsdom has no
 * keyboard modality and cascades no layers).
 */
describe('phone-field.css', () => {
  const css = readFileSync(resolve(__dirname, 'phone-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in phone-field.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('rings the country trigger for the keyboard, inside the frame', () => {
    expect(rule('.ui-phone-field__trigger:focus-visible')).toBe(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring); outline-offset: calc(-1 * var(--sys-focus-ring-width));',
    );
    // The house rule: `:focus-visible`, never a bare `:focus`.
    expect(css).not.toMatch(/:focus(?![-\w])/);
  });

  it('names no other element’s part: the search’s material and the rows’ shapes and ring are theirs', () => {
    expect(css).not.toContain('.modal-sheet__accessory');
    expect(css).not.toMatch(/\.ui-list-row\[data-selected\]/);
    expect(css).not.toContain('.ui-list-row');
  });

  it('dims a disabled field once, on the host', () => {
    expect(css).not.toContain('--sys-opacity-disabled');
    // 1, not nothing: iOS Safari dims a disabled input on its own.
    expect(rule('.ui-phone-field__input:disabled')).toContain('opacity: 1;');
  });

  it('answers a tap across the frame, and across the 44 floor at the small rung', () => {
    expect(rule('.ui-phone-field__trigger::before')).toBe(
      "content: ''; position: absolute; inset: var(--ui-phone-field-slop) 0;",
    );
    const input = rule('.ui-phone-field__input');
    expect(input).toContain('margin-block: var(--ui-phone-field-slop);');
    expect(input).toContain(
      'padding-block: calc(var(--ui-phone-field-slop) * -1);',
    );
  });
});
