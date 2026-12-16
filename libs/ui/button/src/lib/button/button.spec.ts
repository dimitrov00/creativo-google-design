import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiLabel } from '@creativo/ui/icons';
import { UiButton } from './button';

@Component({
  imports: [UiButton],
  template: `<button
    uiButton
    [uiButtonStyle]="'borderedProminent'"
    [uiRole]="'destructive'"
    [uiControlSize]="'small'"
    [uiLoading]="loading"
    [uiMultiline]="multiline"
  >
    Save
  </button>`,
})
class HostComponent {
  loading = false;
  multiline = false;
}

@Component({
  imports: [UiButton, UiLabel],
  template: `<button
    uiButton
    [uiButtonStyle]="'bordered'"
    [uiSelected]="selected"
    [uiDotBadge]="dot"
    [uiBadgeCount]="count"
  >
    <ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly">close</ui-label>
  </button>`,
})
class ToggleHostComponent {
  selected = false;
  dot = false;
  count: number | null = null;
}

describe('UiButton', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('writes style/role/size as data-* attributes, never as classes', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.classList.contains('ui-button')).toBe(true);
    expect(el.getAttribute('data-button-style')).toBe('borderedProminent');
    expect(el.getAttribute('data-role')).toBe('destructive');
    expect(el.getAttribute('data-control-size')).toBe('small');
  });

  it('draws its own ring while loading, hidden from assistive tech, the label kept for its width', () => {
    fixture.componentInstance.loading = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    const progress = el.querySelector('.ui-button__progress');
    expect(progress?.getAttribute('aria-hidden')).toBe('true');
    expect(
      progress
        ?.querySelector('ui-progress-view')
        ?.getAttribute('data-control-size'),
    ).toBe('small');
    expect(el.textContent).toContain('Save');
  });

  it('draws no ring at rest', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.querySelector('.ui-button__progress')).toBeNull();
    expect(el.querySelector('ui-progress-view')).toBeNull();
  });

  it('marks aria-busy and data-state="loading" while loading', () => {
    fixture.componentInstance.loading = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('aria-busy')).toBe('true');
    expect(el.getAttribute('data-state')).toBe('loading');
  });

  it('omits data-state when not loading', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-state')).toBeNull();
  });

  it('never announces plain buttons as toggles: no aria-pressed unless uiSelected is bound', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.hasAttribute('aria-pressed')).toBe(false);
    expect(el.hasAttribute('data-selected')).toBe(false);
    expect(el.hasAttribute('data-icon-only')).toBe(false);
    expect(el.hasAttribute('data-multiline')).toBe(false);
  });

  it('stamps data-multiline for wrapping labels', () => {
    fixture.componentInstance.multiline = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-multiline')).toBe('');
  });
});

describe('UiButton toggles (an icon-only label / uiSelected)', () => {
  let fixture: ComponentFixture<ToggleHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToggleHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(ToggleHostComponent);
  });

  it('stamps data-icon-only as a bare attribute when its label shows the glyph alone', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-icon-only')).toBe('');
  });

  it('wears no dot badge until uiDotBadge is on', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.hasAttribute('data-dot-badge')).toBe(false);
  });

  it('stamps data-dot-badge as a bare attribute while uiDotBadge is on', () => {
    fixture.componentInstance.dot = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-dot-badge')).toBe('');
  });

  it('draws no count until uiBadgeCount is above 0 — "0" is noise', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.hasAttribute('data-badge-count')).toBe(false);
    expect(el.querySelector('.ui-badge[data-corner]')).toBeNull();
    fixture.componentInstance.count = 0;
    fixture.detectChanges();
    expect(el.hasAttribute('data-badge-count')).toBe(false);
    expect(el.querySelector('.ui-badge[data-corner]')).toBeNull();
  });

  it('hangs the DS’s solid badge on the corner while uiBadgeCount is above 0, hidden from assistive tech', () => {
    fixture.componentInstance.count = 2;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-badge-count')).toBe('2');
    const badge = el.querySelector<HTMLElement>('.ui-badge[data-corner]');
    expect(badge?.classList.contains('ui-badge')).toBe(true);
    expect(badge?.getAttribute('data-prominence')).toBe('increased');
    expect(badge?.getAttribute('data-tone')).toBe('accent');
    expect(badge?.getAttribute('aria-hidden')).toBe('true');
    expect(badge?.textContent?.trim()).toBe('2');
  });

  it('announces aria-pressed="false" while unselected once uiSelected is bound', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('aria-pressed')).toBe('false');
    expect(el.hasAttribute('data-selected')).toBe(false);
  });

  it('stamps data-selected + aria-pressed="true" when selected', () => {
    fixture.componentInstance.selected = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('button');
    expect(el.getAttribute('data-selected')).toBe('');
    expect(el.getAttribute('aria-pressed')).toBe('true');
  });
});

/*
 * BUSY REFUSES THE CLICK. `aria-busy` blocks nothing and the stylesheet's
 * `pointer-events: none` stops a finger, never a key: Return or Space on a
 * focused busy button, and a form's implicit submit, fire `click` again.
 */
@Component({
  imports: [UiButton],
  template: `<form (submit)="submits = submits + 1; $event.preventDefault()">
    <button
      uiButton
      type="submit"
      [uiLoading]="loading()"
      (click)="clicks = clicks + 1"
    >
      Save
    </button>
  </form>`,
})
class BusyHostComponent {
  readonly loading = signal(false);
  clicks = 0;
  submits = 0;
}

describe('UiButton while busy', () => {
  let fixture: ComponentFixture<BusyHostComponent>;
  const button = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('button');
  /** A press as the pointer sends it: a bubbling, cancelable `click`. */
  const press = (): MouseEvent => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button().dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BusyHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(BusyHostComponent);
    fixture.detectChanges();
  });

  it('answers a press at rest', () => {
    expect(press().defaultPrevented).toBe(false);
    button().click();
    expect(fixture.componentInstance.clicks).toBe(2);
    expect(fixture.componentInstance.submits).toBe(2);
  });

  it('swallows the click while loading — by pointer, and by the `click()` a key or an implicit submit sends', () => {
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();

    expect(press().defaultPrevented).toBe(true);
    // What Return and Space on a focused button, and Return in a field of
    // its form, come down to: the element's own activation.
    button().click();

    expect(fixture.componentInstance.clicks).toBe(0);
    // The default went with it: a busy submit sends no form.
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('refuses a press on what the button holds, too — the listener is the host’s, in the capture phase', () => {
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();
    const ring = button().querySelector<HTMLElement>('.ui-button__progress');
    ring?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    expect(fixture.componentInstance.clicks).toBe(0);
  });

  it('answers again once the work is done', () => {
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();
    button().click();
    fixture.componentInstance.loading.set(false);
    fixture.detectChanges();

    button().click();
    expect(fixture.componentInstance.clicks).toBe(1);
    expect(fixture.componentInstance.submits).toBe(1);
  });
});

/*
 * THE 44 FLOOR IS A TARGET, NEVER PAINT, and the ring over media — read
 * from the stylesheet, as the faces below are (jsdom lays nothing out).
 */
describe('button.css · targets and the ring', () => {
  const css = readFileSync(resolve(__dirname, 'button.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** One rule's body, found by its exact (whitespace-folded) selector. */
  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in button.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  const SMALL = ".ui-button[data-control-size='small']";
  const SLOP =
    'calc((var(--control-size-small) - var(--control-size-regular)) / 2)';

  it('gives a small button a 44 target past its 36 paint: the block axis for a pill, both for an icon', () => {
    const slop = rule(`${SMALL}:where(button, a)::before`);
    expect(slop).toContain("content: '';");
    expect(slop).toContain('position: absolute;');
    expect(slop).toContain(`inset: ${SLOP} 0;`);
    expect(rule(`${SMALL}[data-icon-only]:where(button, a)::before`)).toBe(
      `inset: ${SLOP};`,
    );
    // The paint is untouched: the small rung is still 36.
    expect(rule(SMALL)).toContain('min-block-size: var(--control-size-small);');
  });

  it('anchors the target at zero specificity, so a positioned button keeps its own `position`', () => {
    expect(rule(`:where(${SMALL}):where(button, a)`)).toBe(
      'position: relative;',
    );
    // The busy button and the badges position the same host; theirs are
    // real selectors and win whatever the order.
    expect(rule(".ui-button[data-state='loading']")).toContain(
      'position: relative;',
    );
  });

  /*
   * The section header's action (`data-ui-context='sectionHeader'`) wears
   * the same recipe — for every size, and held inside the column on the
   * inline axis. The rule is the button's own for that context, after the
   * small rules, writing exactly the properties they write, so there it
   * replaces the button's slop whole; its icon-only twin ties the small
   * icon-only rule and wins by that order.
   */
  const HEADER = ".ui-button[data-ui-context='sectionHeader']";
  it('writes only what the small slop writes in a section header, after it, so it replaces it whole', () => {
    const names = (body: string): string[] =>
      body
        .split(';')
        .map((declaration) => declaration.split(':')[0]?.trim() ?? '')
        .filter((name) => name !== '')
        .sort();
    const group = `${HEADER}::before, ${HEADER}[data-icon-only]::before`;
    const theirs = rule(group);
    expect(theirs).toContain(`inset: ${SLOP} 0;`);
    expect(names(theirs)).toEqual(['content', 'inset', 'position']);
    expect(names(rule(`${SMALL}:where(button, a)::before`))).toEqual(
      names(theirs),
    );
    expect(
      names(rule(`${SMALL}[data-icon-only]:where(button, a)::before`)),
    ).toEqual(['inset']);
    expect(css.indexOf(`${group} {`)).toBeGreaterThan(
      css.indexOf(`${SMALL}[data-icon-only]:where(button, a)::before {`),
    );
    // …and the anchor there is a real rule, over the small rung's `:where()`.
    expect(rule(HEADER)).toBe('position: relative; z-index: 1;');
  });

  it('leaves the decorative span without a target of its own', () => {
    const target = `${SMALL}:where(button, a)`;
    for (const tag of ['button', 'a', 'span']) {
      const el = document.createElement(tag);
      el.className = 'ui-button';
      el.dataset['controlSize'] = 'small';
      expect(el.matches(target)).toBe(tag !== 'span');
    }
    const regular = document.createElement('button');
    regular.className = 'ui-button';
    regular.dataset['controlSize'] = 'regular';
    expect(regular.matches(target)).toBe(false);
  });

  it('draws the focus ring in the on-media white over footage, after the ink ring', () => {
    expect(rule('.ui-button:focus-visible')).toContain(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring);',
    );
    expect(rule('.ui-button[data-on-media]:focus-visible')).toBe(
      'outline-color: var(--sys-color-on-media);',
    );
    expect(
      css.indexOf('.ui-button[data-on-media]:focus-visible {'),
    ).toBeGreaterThan(css.indexOf('.ui-button:focus-visible {'));
  });
});

/*
 * THE BORDERED STYLE UNDER THE ACCENT LAW (2026-09-29), read from the
 * stylesheet (jsdom resolves no `color-mix` and no layered cascade): the
 * wash is the colour, the label is ink, the glyph beside a label is the
 * orange, and a glyph that stands alone stays ink.
 */
describe('button.css · bordered', () => {
  const css = readFileSync(resolve(__dirname, 'button.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')')
    .replace(/\) (?=:not\()/g, ')');

  /** One rule's body, found by its exact (whitespace-folded) selector. */
  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    const match = new RegExp(
      `(?:^|[{};])\\s*${escaped}\\s*\\{([^{}]*)\\}`,
    ).exec(css);
    if (!match) throw new Error(`no rule «${selector}» in button.css`);
    return (match[1] as string).trim();
  }

  const BORDERED = ".ui-button[data-button-style='bordered']";
  const GLYPH = `${BORDERED}:not([data-tint]):not([data-icon-only]):not([data-role='destructive']) .ui-icon`;

  it('labels the accent wash in the primary ink, the wash unchanged at 12%', () => {
    const rest = rule(BORDERED);
    expect(rest).toContain(
      'background: color-mix(in srgb, var(--sys-color-accent) 12%, transparent)',
    );
    expect(rest).toContain('color: var(--sys-color-foreground)');
    expect(css).not.toContain('--sys-color-accent-label');
  });

  it('deepens to 18% under the pointer, pressed and selected, ungated on press', () => {
    const deep =
      'background: color-mix(in srgb, var(--sys-color-accent) 18%, transparent)';
    expect(rule(`${BORDERED}:hover:not(:disabled)`)).toContain(deep);
    expect(rule(`${BORDERED}:active:not(:disabled)`)).toContain(deep);
    expect(rule(`${BORDERED}[data-selected]`)).toContain(deep);
    // The hover is pointer-only; the press mirror is outside the gate, so
    // a tap on a phone shows the wash too.
    const open = css.indexOf('@media (hover: hover) {');
    let close = css.indexOf('{', open) + 1;
    for (let depth = 1; depth > 0; close++) {
      const char = css.charAt(close);
      if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    const hover = css.indexOf(`${BORDERED}:hover:not(:disabled) {`);
    const press = css.indexOf(`${BORDERED}:active:not(:disabled) {`);
    expect(hover).toBeGreaterThan(open);
    expect(hover).toBeLessThan(close);
    expect(press).toBeGreaterThan(close);
  });

  it('tints the glyph beside a label with the main accent', () => {
    expect(rule(GLYPH)).toBe('color: var(--sys-color-accent);');
  });

  it('keeps a lone glyph, the neutral tint and the destructive role in their own ink', () => {
    const button = document.createElement('button');
    button.className = 'ui-button';
    button.dataset['buttonStyle'] = 'bordered';
    const glyph = button.appendChild(document.createElement('ui-icon'));
    glyph.className = 'ui-icon';
    expect(glyph.matches(GLYPH)).toBe(true);

    // Icon-only: nothing else names the control, so the glyph is ink
    // (the accent on its own wash is 2.67:1 in light).
    button.dataset['iconOnly'] = '';
    expect(glyph.matches(GLYPH)).toBe(false);
    delete button.dataset['iconOnly'];

    button.dataset['tint'] = 'neutral';
    expect(glyph.matches(GLYPH)).toBe(false);
    delete button.dataset['tint'];

    button.dataset['role'] = 'destructive';
    expect(glyph.matches(GLYPH)).toBe(false);
    // Only the destructive role has an ink of its own: a confirm, cancel or
    // close button keeps the accent glyph beside its label.
    for (const role of ['confirm', 'cancel', 'close']) {
      button.dataset['role'] = role;
      expect(glyph.matches(GLYPH)).toBe(true);
    }
    delete button.dataset['role'];

    // Another style's glyph rides its label's ink.
    button.dataset['buttonStyle'] = 'plain';
    expect(glyph.matches(GLYPH)).toBe(false);
  });

  it('paints the accent as `color` on glyphs only: the bordered glyph and the selected glass toggle', () => {
    const painted = [
      ...css.matchAll(
        /([^{}]+)\{[^{}]*(?<![\w-])color: var\(--sys-color-accent\)[^{}]*\}/g,
      ),
    ].map(([, selector]) => (selector as string).trim());
    expect(painted).toEqual([
      GLYPH,
      ".ui-button[data-button-style='glass'][data-selected]",
    ]);
  });
});

/*
 * THE GLYPH TIER, said through the knob `ui-icon` documents: the button
 * sets `--ui-icon-size` on itself (the medium step, the large one at its
 * large size) and names no glyph from outside; the unscaled glyph reads
 * the knob, an explicit step on it still wins.
 */
describe('button.css and icon.css · the glyph tier', () => {
  function folded(file: string): string {
    return readFileSync(resolve(__dirname, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
  }
  const button = folded('button.css');
  const icon = folded('../../../../icons/src/lib/icon/icon.css');

  /** Every rule with exactly this selector, their bodies joined. */
  function rule(css: string, selector: string): string {
    const bodies: string[] = [];
    for (
      let start = css.indexOf(` ${selector} {`);
      start >= 0;
      start = css.indexOf(` ${selector} {`, start + 1)
    ) {
      bodies.push(
        css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start)),
      );
    }
    if (bodies.length === 0) throw new Error(`no rule «${selector}»`);
    return bodies.join(' ');
  }

  it('sets the step on the button, never on a glyph inside it', () => {
    expect(rule(button, '.ui-button')).toContain(
      '--ui-icon-size: var(--ui-icon-medium);',
    );
    expect(rule(button, ".ui-button[data-control-size='large']")).toContain(
      '--ui-icon-size: var(--ui-icon-large);',
    );
    // The glyph's size is said nowhere else: no rule under a button sizes
    // a glyph inside it.
    expect(button).not.toMatch(/\.ui-icon \{[^}]*font-size/);
  });

  it('is read by the unscaled glyph, the surrounding font without it', () => {
    expect(rule(icon, '.ui-icon')).toContain(
      'font-size: var(--ui-icon-size, 1em);',
    );
  });
});
