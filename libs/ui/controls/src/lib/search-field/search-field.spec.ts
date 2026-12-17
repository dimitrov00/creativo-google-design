import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UiListGroup } from '@creativo/ui/patterns';
import {
  UiSearchDropdown,
  UiSearchField,
  type UiSearchFieldToken,
} from './search-field';

/**
 * A button's accessible name: its `ui-label`'s title, which stays in the
 * accessibility tree when only the glyph shows — or null when there is no
 * title or something above it hides it from assistive tech.
 */
const nameOf = (el: Element | null | undefined): string | null => {
  const title = el?.querySelector('.ui-label__title');
  return title && title.closest('[aria-hidden="true"]') === null
    ? (title.textContent?.trim() ?? null)
    : null;
};

@Component({
  imports: [UiSearchField],
  template: `
    <ui-search-field
      [uiPinned]="pinned()"
      [uiControlSize]="size()"
      [uiDropdownPlacement]="placement()"
      [uiDismissLabel]="dismissLabel()"
      [uiEscapeClaimed]="claimed()"
      [uiTransitionName]="transitionName()"
      [uiValue]="value()"
      uiPlaceholder="Търси услуга…"
      uiTestId="probe"
      [uiBusy]="busy()"
      uiBusyTestId="probe-busy"
      uiClearLabel="Изчисти търсенето"
      [uiTokens]="tokens()"
      uiTokenPlaceholder="избери…"
      [uiActiveToken]="active()"
      [uiDropdownOpen]="dropdown()"
      uiDropdownLabel="Филтри"
      (uiTokenRemove)="removed.push($event)"
      (uiTokenActivate)="activated.push($event)"
      (uiEscape)="escaped = escaped + 1"
      (uiInput)="value.set($event)"
      (uiFocusChange)="focused.set($event)"
      (uiSubmit)="submitted = submitted + 1"
      (uiNavigate)="navigated = navigated + 1"
      (uiDismiss)="dismissed = dismissed + 1"
    >
      <div uiSearchDropdown>
        <button type="button" data-testid="row">Бръснар</button>
      </div>
      @if (accessory()) {
        <div uiSearchAccessory data-testid="accessory">
          <button type="button" data-testid="chip">Кога</button>
        </div>
      }
    </ui-search-field>
    <button type="button" data-testid="outside">outside</button>
  `,
})
class Host {
  readonly pinned = signal(false);
  readonly size = signal<'regular' | 'large'>('regular');
  readonly placement = signal<'below' | 'above'>('below');
  readonly dismissLabel = signal('');
  readonly claimed = signal(false);
  readonly transitionName = signal<string | null>(null);
  readonly accessory = signal(false);
  readonly value = signal('');
  readonly busy = signal(false);
  readonly focused = signal(false);
  readonly tokens = signal<readonly UiSearchFieldToken[]>([]);
  readonly active = signal<string | null>(null);
  readonly dropdown = signal(false);
  readonly removed: string[] = [];
  readonly activated: string[] = [];
  escaped = 0;
  submitted = 0;
  navigated = 0;
  dismissed = 0;
}

describe('UiSearchField', () => {
  let fixture: ComponentFixture<Host>;
  const el = (selector: string) =>
    fixture.nativeElement.querySelector(selector) as HTMLElement | null;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('is a search field with the glyph leading, named by its placeholder', () => {
    const input = el('[data-testid="probe"]') as HTMLInputElement;
    expect(input.type).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Търси услуга…');
    expect(input.getAttribute('enterkeyhint')).toBe('search');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(el('[data-testid="probe-glyph"]')?.tagName).toBe('UI-ICON');
  });

  describe('the floor (Mail and Photos)', () => {
    it('names the capsule for a view transition only when asked', () => {
      const frame = () => el('.ui-search-field__frame') as HTMLElement;
      expect(frame().style.viewTransitionName).toBe('');
      fixture.componentInstance.transitionName.set('probe-field');
      fixture.detectChanges();
      expect(frame().style.viewTransitionName).toBe('probe-field');
    });

    it('takes the bar’s rung for the field and its ✕ when asked', () => {
      const host = () => el('ui-search-field') as HTMLElement;
      fixture.componentInstance.dismissLabel.set('Затвори');
      fixture.componentInstance.size.set('large');
      fixture.detectChanges();
      expect(host().getAttribute('data-control-size')).toBe('large');
      expect(
        el('[data-testid="probe"]')?.getAttribute('data-control-size'),
      ).toBe('large');
      expect(
        el('[data-testid="probe-dismiss"]')?.getAttribute('data-control-size'),
      ).toBe('large');
    });

    it('says where the dropdown opens: under the field, or over it', () => {
      const host = () => el('ui-search-field') as HTMLElement;
      expect(host().getAttribute('data-dropdown-placement')).toBe('below');
      fixture.componentInstance.placement.set('above');
      fixture.detectChanges();
      expect(host().getAttribute('data-dropdown-placement')).toBe('above');
    });

    it('puts the ✕ beside the field only with a name, and asks the owner to end the search', () => {
      expect(el('[data-testid="probe-dismiss"]')).toBeNull();
      fixture.componentInstance.dismissLabel.set('Затвори');
      fixture.detectChanges();
      const dismiss = el('[data-testid="probe-dismiss"]') as HTMLButtonElement;
      expect(nameOf(dismiss)).toBe('Затвори');
      expect(el('ui-search-field')?.hasAttribute('data-has-dismiss')).toBe(
        true,
      );
      dismiss.click();
      expect(fixture.componentInstance.dismissed).toBe(1);
    });

    it('carries the accessory above the field, and keeps the focus on a press in it', () => {
      fixture.componentInstance.accessory.set(true);
      fixture.detectChanges();
      const accessory = el('.ui-search-field__accessory') as HTMLElement;
      const frame = el('.ui-search-field__frame') as HTMLElement;
      expect(accessory.querySelector('[data-testid="chip"]')).not.toBeNull();
      expect(
        accessory.compareDocumentPosition(frame) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const press = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      el('[data-testid="chip"]')?.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
    });

    it('keeps Escape for the owner while it claims it, and lets it pass otherwise', () => {
      const escape = () => {
        const event = new KeyboardEvent('keydown', {
          key: 'Escape',
          cancelable: true,
        });
        el('[data-testid="probe"]')?.dispatchEvent(event);
        return event;
      };
      expect(escape().defaultPrevented).toBe(false);
      expect(fixture.componentInstance.escaped).toBe(0);
      fixture.componentInstance.claimed.set(true);
      fixture.detectChanges();
      expect(escape().defaultPrevented).toBe(true);
      expect(fixture.componentInstance.escaped).toBe(1);
    });
  });

  it('pins as a band of the regular material only when asked', () => {
    const host = el('ui-search-field');
    expect(host?.hasAttribute('data-pinned')).toBe(false);
    expect(host?.hasAttribute('data-material')).toBe(false);
    fixture.componentInstance.pinned.set(true);
    fixture.detectChanges();
    expect(host?.hasAttribute('data-pinned')).toBe(true);
    expect(host?.getAttribute('data-material')).toBe('regular');
  });

  it('draws its own circled clear while there is a query: the query goes, the focus stays', () => {
    const input = el('[data-testid="probe"]') as HTMLInputElement;
    expect(el('[data-testid="probe-clear"]')).toBeNull();
    fixture.componentInstance.value.set('фейд');
    fixture.detectChanges();
    const clear = el('[data-testid="probe-clear"]') as HTMLButtonElement;
    expect(clear.getAttribute('aria-label')).toBe('Изчисти търсенето');
    expect(clear.querySelector('ui-icon')?.getAttribute('data-name')).toBe(
      'field.clear',
    );
    clear.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('');
    expect(document.activeElement).toBe(input);
    expect(el('[data-testid="probe-clear"]')).toBeNull();
  });

  it('reports typing, focus, Return and ↓ — and turns a ring while busy', () => {
    const input = el('[data-testid="probe"]') as HTMLInputElement;
    const host = fixture.componentInstance;
    input.value = 'фейд';
    input.dispatchEvent(new Event('input'));
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(host.value()).toBe('фейд');
    expect(host.focused()).toBe(true);
    expect(host.submitted).toBe(1);
    expect(host.navigated).toBe(1);
    (el('[data-testid="outside"]') as HTMLButtonElement).focus();
    expect(host.focused()).toBe(false);

    expect(el('[data-testid="probe-busy"]')).toBeNull();
    host.busy.set(true);
    fixture.detectChanges();
    expect(el('[data-testid="probe-busy"]')?.tagName).toBe('UI-PROGRESS-VIEW');
  });

  describe('tokens', () => {
    const BARBERS: UiSearchFieldToken = {
      id: 'BARBER',
      key: 'Бръснар',
      value: 'Николай, Иван',
      faces: [
        { src: null, name: 'Николай' },
        { src: '/ivan.jpg', name: 'Иван' },
      ],
      label: 'Бръснар: Николай, Иван. Промени филтъра',
      removeLabel: 'Махни филтъра Бръснар',
    };
    const WHEN: UiSearchFieldToken = {
      id: 'WHEN',
      key: 'Кога',
      value: 'Тази седмица',
      faces: [],
      label: 'Кога: Тази седмица. Промени филтъра',
      removeLabel: 'Махни филтъра Кога',
    };
    const BUILDING: UiSearchFieldToken = {
      id: 'SERVICE',
      key: 'Услуга',
      value: '',
      faces: [],
      label: 'Услуга: избери стойност',
      removeLabel: 'Махни филтъра Услуга',
    };
    const tokens = () =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.ui-search-field__token'),
      ) as HTMLButtonElement[];
    const text = (token: Element | undefined, part: string) =>
      token
        ?.querySelector(`.ui-search-field__token-${part}`)
        ?.textContent?.trim() ?? null;

    it('has none by default: no tokens, no token hook on the host', () => {
      expect(tokens()).toEqual([]);
      expect(el('ui-search-field')?.hasAttribute('data-has-tokens')).toBe(
        false,
      );
    });

    it('draws each token as a key and its value before the input, faces leading the value, no ✕', () => {
      fixture.componentInstance.tokens.set([BARBERS, WHEN]);
      fixture.detectChanges();
      const [barbers, when] = tokens();
      expect(text(barbers, 'key')).toBe('Бръснар');
      expect(text(barbers, 'text')).toBe('Николай, Иван');
      expect(barbers?.querySelectorAll('ui-avatar').length).toBe(2);
      // The faces are the DS's group at the small rung; the faces write no
      // size of their own.
      const faces = barbers?.querySelector('.ui-search-field__faces');
      expect(faces?.tagName).toBe('UI-AVATAR-GROUP');
      expect(faces?.getAttribute('aria-hidden')).toBe('true');
      expect(faces?.getAttribute('data-control-size')).toBe('small');
      for (const face of Array.from(
        faces?.querySelectorAll('ui-avatar') ?? [],
      )) {
        expect(face.getAttribute('data-control-size')).toBe('small');
      }
      expect(text(when, 'key')).toBe('Кога');
      expect(text(when, 'text')).toBe('Тази седмица');
      expect(when?.querySelectorAll('ui-avatar').length).toBe(0);
      expect(barbers?.querySelector('[data-name="field.clear"]')).toBeNull();
      expect(barbers?.getAttribute('aria-label')).toBe(
        'Бръснар: Николай, Иван. Промени филтъра',
      );
      expect(el('ui-search-field')?.hasAttribute('data-has-tokens')).toBe(true);
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      expect(
        (when as HTMLElement).compareDocumentPosition(input) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('draws a token still being built as its key and the placeholder in its value segment', () => {
      fixture.componentInstance.tokens.set([BUILDING]);
      fixture.detectChanges();
      const [building] = tokens();
      expect(building?.hasAttribute('data-building')).toBe(true);
      expect(text(building, 'key')).toBe('Услуга');
      expect(text(building, 'text')).toBe('избери…');
      expect(
        building
          ?.querySelector('.ui-search-field__token-value')
          ?.getAttribute('aria-hidden'),
      ).toBe('true');
    });

    it('asks the owner to open a pressed token, keeps the focus in the field, and rings the active one', () => {
      fixture.componentInstance.tokens.set([BARBERS, WHEN]);
      fixture.detectChanges();
      tokens()[1]?.click();
      expect(fixture.componentInstance.activated).toEqual(['WHEN']);
      expect(fixture.componentInstance.removed).toEqual([]);
      expect(document.activeElement).toBe(el('[data-testid="probe"]'));
      fixture.componentInstance.active.set('WHEN');
      fixture.detectChanges();
      expect(tokens()[1]?.hasAttribute('data-active')).toBe(true);
      expect(tokens()[0]?.hasAttribute('data-active')).toBe(false);
    });

    it('takes the last token off on Backspace in an empty field, and says so', () => {
      fixture.componentInstance.tokens.set([BARBERS, WHEN]);
      fixture.detectChanges();
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }),
      );
      fixture.detectChanges();
      expect(fixture.componentInstance.removed).toEqual(['WHEN']);
      expect(el('[data-testid="probe-announce"]')?.textContent?.trim()).toBe(
        'Махни филтъра Кога',
      );
    });

    it('leaves the tokens alone on Backspace while there is text to delete', () => {
      fixture.componentInstance.tokens.set([BARBERS]);
      fixture.componentInstance.value.set('иван');
      fixture.detectChanges();
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }),
      );
      expect(fixture.componentInstance.removed).toEqual([]);
    });

    it('does nothing on Backspace with no tokens', () => {
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }),
      );
      expect(fixture.componentInstance.removed).toEqual([]);
    });
  });

  describe('the dropdown', () => {
    it('hangs the projected content under the field only while open, named and controlled by the input', () => {
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      expect(el('[data-testid="probe-dropdown"]')).toBeNull();
      expect(input.getAttribute('aria-controls')).toBeNull();
      fixture.componentInstance.dropdown.set(true);
      fixture.detectChanges();
      const dropdown = el('[data-testid="probe-dropdown"]') as HTMLElement;
      expect(dropdown.getAttribute('aria-label')).toBe('Филтри');
      expect(dropdown.querySelector('[data-testid="row"]')).not.toBeNull();
      expect(input.getAttribute('aria-controls')).toBe(dropdown.id);
    });

    it('keeps the focus when a row is pressed, and moving into the list is no blur', () => {
      fixture.componentInstance.dropdown.set(true);
      fixture.detectChanges();
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      const row = el('[data-testid="row"]') as HTMLButtonElement;
      input.focus();
      const press = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      row.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
      row.focus();
      expect(fixture.componentInstance.focused()).toBe(true);
      (el('[data-testid="outside"]') as HTMLButtonElement).focus();
      expect(fixture.componentInstance.focused()).toBe(false);
    });

    it('wears the popover list recipe only when a run is the dropdown', () => {
      fixture.componentInstance.dropdown.set(true);
      fixture.detectChanges();
      // A plain block of the owner's: the elevated card.
      expect(
        el('[data-testid="probe-dropdown"]')?.hasAttribute('data-holds-list'),
      ).toBe(false);
    });

    it('closes on Escape before the sheet does', () => {
      const input = el('[data-testid="probe"]') as HTMLInputElement;
      const closed = new KeyboardEvent('keydown', {
        key: 'Escape',
        cancelable: true,
      });
      input.dispatchEvent(closed);
      expect(fixture.componentInstance.escaped).toBe(0);
      expect(closed.defaultPrevented).toBe(false);
      fixture.componentInstance.dropdown.set(true);
      fixture.detectChanges();
      const open = new KeyboardEvent('keydown', {
        key: 'Escape',
        cancelable: true,
      });
      input.dispatchEvent(open);
      expect(fixture.componentInstance.escaped).toBe(1);
      expect(open.defaultPrevented).toBe(true);
    });
  });
});

/** A run of the owner's projected as the dropdown, as the staff search does. */
@Component({
  imports: [UiSearchField, UiSearchDropdown, UiListGroup],
  template: `
    <ui-search-field uiTestId="runs" [uiDropdownOpen]="true">
      <ui-list-group uiSearchDropdown>
        <button type="button">Бръснар</button>
      </ui-list-group>
    </ui-search-field>
  `,
})
class RunHost {}

/** A run nested past the slot: the field's `ng-content` never projects it. */
@Component({
  imports: [UiSearchField, UiSearchDropdown, UiListGroup],
  template: `
    <ui-search-field uiTestId="buried" [uiDropdownOpen]="true">
      <div>
        <ui-list-group uiSearchDropdown>
          <button type="button">Бръснар</button>
        </ui-list-group>
      </div>
    </ui-search-field>
  `,
})
class BuriedRunHost {}

describe('UiSearchField — a run as the dropdown', () => {
  it('leaves the card plain for a run it does not project', async () => {
    await TestBed.configureTestingModule({
      imports: [BuriedRunHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(BuriedRunHost);
    fixture.detectChanges();
    const dropdown = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="buried-dropdown"]',
    );
    expect(dropdown).not.toBeNull();
    expect(dropdown?.hasAttribute('data-holds-list')).toBe(false);
    expect(dropdown?.querySelector('ui-list-group')).toBeNull();
  });

  it('stamps the recipe on its own card', async () => {
    await TestBed.configureTestingModule({
      imports: [RunHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(RunHost);
    fixture.detectChanges();
    const dropdown = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="runs-dropdown"]',
    );
    expect(dropdown?.hasAttribute('data-holds-list')).toBe(true);
    expect(dropdown?.querySelector(':scope > ui-list-group')).not.toBeNull();
  });
});

/*
 * THE TARGETS OF A FIELD WITH TOKENS, READ FROM THE STYLESHEET (jsdom lays
 * nothing out). Its row rides the chips' rung, 36, inside a 44 frame.
 */
describe('search-field.css', () => {
  const css = readFileSync(resolve(__dirname, 'search-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in search-field.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('reaches the 44 floor from the small rung', () => {
    expect(rule('.ui-search-field')).toContain(
      '--ui-search-field-slop: calc((var(--control-size-small) - var(--control-size-regular)) / 2);',
    );
  });

  it('extends a token above and below, never toward its neighbour', () => {
    expect(rule('.ui-search-field__token::before')).toBe(
      "content: ''; position: absolute; inset: var(--ui-search-field-slop) 0;",
    );
  });

  it('extends the clear on every side, inside the frame', () => {
    expect(
      rule('.ui-search-field[data-has-tokens] .ui-search-field__clear::before'),
    ).toBe(
      "content: ''; position: absolute; inset: var(--ui-search-field-slop);",
    );
    expect(
      rule('.ui-search-field[data-has-tokens] .ui-search-field__clear'),
    ).toContain('position: relative;');
  });

  it('keeps the capsule hairless through the text field’s own edge knob', () => {
    expect(rule('.ui-search-field .ui-search-field__native')).toContain(
      '--ui-text-field-edge: transparent;',
    );
    // No second fight with the text field's hover and rest edges.
    expect(css).not.toMatch(/__native[^{]*:not\(:focus-visible\)/);
  });

  it('draws the popover list recipe on its own card, and resets the bar’s frost there', () => {
    expect(rule('.ui-search-field__dropdown')).toContain(
      '--ui-control-backdrop: none;',
    );
    const recipe = rule('.ui-search-field__dropdown[data-holds-list]');
    expect(recipe).toContain('padding: var(--sys-space-tight);');
    expect(recipe).toContain(
      'border-radius: calc(var(--control-radius-prominent) + var(--sys-space-tight));',
    );
    expect(recipe).toContain('background-color: var(--sys-material-fill);');
    expect(recipe).toContain(
      'backdrop-filter: blur(var(--sys-material-regular-blur)) saturate(var(--sys-material-saturation));',
    );
  });

  it('stands its capsule on the glass button’s own surface, token for token, laid once', () => {
    const button = readFileSync(
      resolve(__dirname, '../../../../button/src/lib/button/button.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
    const selector = ".ui-button[data-button-style='glass'] {";
    const start = button.indexOf(selector);
    const glassButton = button.slice(
      start + selector.length,
      button.indexOf('}', start),
    );
    const declaration = (body: string, property: string) =>
      // eslint-disable-next-line security/detect-non-literal-regexp -- a property name this spec writes, over the DS's own sheets.
      new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+);`).exec(body)?.[1];

    const frame = rule('.ui-search-field[data-glass] .ui-search-field__frame');
    expect(start).toBeGreaterThan(-1);
    expect(declaration(frame, 'background')).toContain(
      'var(--sys-material-fill)',
    );
    expect(declaration(frame, 'backdrop-filter')).toContain(
      'var(--sys-material-regular-blur)',
    );
    // The button's film is `currentColor`, its ink the foreground: the
    // field names the foreground, whatever ink its frame inherits.
    expect(declaration(frame, 'background')).toBe(
      declaration(glassButton, 'background')?.replace(
        'currentColor',
        'var(--sys-color-foreground)',
      ),
    );
    expect(declaration(glassButton, 'color')).toBe(
      'var(--sys-color-foreground)',
    );
    for (const property of ['backdrop-filter', '-webkit-backdrop-filter']) {
      expect(declaration(frame, property)).toBe(
        declaration(glassButton, property),
      );
    }
    // The text inside lays no second film over it: no fill, and no frost.
    // The frame's blur makes it the text's backdrop root, so the frost the
    // text field takes from a bar (text-field.css, below) would sample the
    // frame's film and lay it again: 96% of it where the disc beside lays
    // 80%, a step darker in light and lighter in dark.
    expect(rule('.ui-search-field[data-glass] .ui-search-field__native')).toBe(
      'background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none;',
    );
    const textField = readFileSync(
      resolve(__dirname, '../text-field/text-field.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
    expect(textField).toContain(
      ':where(.ui-text-field) { -webkit-backdrop-filter: var(--ui-control-backdrop, none); backdrop-filter: var(--ui-control-backdrop, none); }',
    );
    // After the tokens' frame, which it overrides at equal specificity.
    expect(
      css.indexOf('.ui-search-field[data-glass] .ui-search-field__frame {'),
    ).toBeGreaterThan(
      css.indexOf(
        '.ui-search-field[data-has-tokens] .ui-search-field__frame {',
      ),
    );
  });

  it('words its prompt on glass in the secondary ink for a fill (accent-label.spec.ts measures it)', () => {
    expect(
      rule(
        '.ui-search-field[data-glass] .ui-search-field__native::placeholder',
      ),
    ).toBe('color: var(--sys-color-secondary-label-on-fill);');
  });

  it('frosts once as a pinned band: what the band holds takes no bar frost under its own material', () => {
    expect(rule('.ui-search-field[data-pinned]')).toContain(
      '--ui-control-backdrop: none;',
    );
    // The band's material is the modifier's, stamped on the host itself;
    // the frame and the text read the variable, so `none` reaches both.
    expect(rule(':where(.ui-search-field__frame)')).toContain(
      'backdrop-filter: var(--ui-control-backdrop, none);',
    );
  });

  it('frosts its frame from a bar, at no specificity', () => {
    expect(rule(':where(.ui-search-field__frame)')).toBe(
      '-webkit-backdrop-filter: var(--ui-control-backdrop, none); backdrop-filter: var(--ui-control-backdrop, none);',
    );
  });

  it('fits the faces through the avatar’s own knob and names no other element', () => {
    expect(rule('.ui-search-field__faces')).toContain(
      '--ui-avatar-fit: calc(var(--sys-space-unit) * 6);',
    );
    expect(css).not.toMatch(/\.ui-avatar\b/);
  });

  it('makes the bare input the regular control tall without growing its row', () => {
    const native = rule(
      '.ui-search-field[data-has-tokens] .ui-search-field__native',
    );
    expect(native).toContain('min-block-size: var(--control-size-regular);');
    expect(native).toContain('margin-block: var(--ui-search-field-slop);');
  });
});
