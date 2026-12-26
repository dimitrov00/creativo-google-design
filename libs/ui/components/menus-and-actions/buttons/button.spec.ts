import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { UiButton } from './button';

/*
 * THE BUTTON'S SHEETS. Angular holds each component sheet to the 10 kB
 * `anyComponentStyle` budget by itself, so the button keeps its look and
 * states in button.css, where it stands in button.placement.css and the
 * file picker in button.file-picker.css — appended in that `styleUrls`
 * order, which is the cascade's. A spec reading «after» reads them joined
 * in that order.
 */
const BUTTON_SHEETS = [
  'button.css',
  'button.placement.css',
  'button.file-picker.css',
] as const;

/** The button's styles as Angular appends them: every sheet, in order. */
function buttonStyles(): string {
  return BUTTON_SHEETS.map((name) =>
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the button's own sheets, named above.
    readFileSync(resolve(__dirname, name), 'utf8'),
  ).join('\n');
}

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

/*
 * THE TRAILING ACCESSORY (`[uiTrailing]`: the › of «Всички ›», a ⌃⌄, a ↗)
 * is a slot of its own, projected after the words whatever order it was
 * written in and before the count and the busy ring, so the button's own
 * structure keys on the slot (a section header's flush end) instead of on
 * another element's class.
 */
@Component({
  imports: [UiButton],
  template: `<button
    uiButton
    [uiLoading]="loading()"
    [uiBadgeCount]="count()"
    uiButtonStyle="plain"
  >
    <span uiTrailing class="accessory">›</span>
    <span class="words">Всички</span>
  </button>`,
})
class TrailingHostComponent {
  readonly loading = signal(false);
  readonly count = signal<number | null>(null);
}

describe('UiButton · the trailing accessory', () => {
  it('projects `[uiTrailing]` after the words, before the count and the ring', async () => {
    await TestBed.configureTestingModule({
      imports: [TrailingHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(TrailingHostComponent);
    fixture.detectChanges();
    const button: HTMLElement = fixture.nativeElement.querySelector('button');
    const order = (): string[] =>
      [...button.children].map((child) => child.className);

    expect(order()).toEqual(['words', 'accessory']);

    fixture.componentInstance.count.set(3);
    fixture.componentInstance.loading.set(true);
    fixture.detectChanges();
    expect(order().slice(0, 2)).toEqual(['words', 'accessory']);
    expect(button.lastElementChild?.className).toBe('ui-button__progress');
  });

  it('ends a section header’s plain action on the accessory’s ink, keyed on the slot', () => {
    const css = buttonStyles()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
    const selector =
      ".ui-button[data-ui-context='sectionHeader'][data-button-style='plain']:has(> [uitrailing])";
    const start = css.indexOf(`${selector} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(
      css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start)).trim(),
    ).toBe('padding-inline-end: 0;');

    const button = document.createElement('button');
    button.className = 'ui-button';
    button.dataset['uiContext'] = 'sectionHeader';
    button.dataset['buttonStyle'] = 'plain';
    button.append('Всички');
    expect(button.matches(selector)).toBe(false);
    const accessory = button.appendChild(document.createElement('ui-icon'));
    accessory.setAttribute('uitrailing', '');
    expect(button.matches(selector)).toBe(true);
    // Busy: the ring appended after the accessory keeps the flush end.
    button.appendChild(document.createElement('span')).className =
      'ui-button__progress';
    expect(button.matches(selector)).toBe(true);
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
describe('the button’s sheets', () => {
  /** A sheet's selectors as written, comments out, one per rule. */
  function selectorsOf(name: string): string[] {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the button's own sheets, named above.
    const text = readFileSync(resolve(__dirname, name), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    return [...text.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((match) =>
      (match[1] ?? '').trim(),
    );
  }

  it('lists them in button.ts in the cascade’s order', () => {
    const source = readFileSync(resolve(__dirname, 'button.ts'), 'utf8');
    const urls = /styleUrls: \[([^\]]*)\]/.exec(source)?.[1] ?? '';
    expect([...urls.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1])).toEqual([
      ...BUTTON_SHEETS,
    ]);
    expect(source).not.toMatch(/styleUrl:/);
  });

  it('keeps every rule keyed on where it stands in the placement sheet', () => {
    const placed = (selector: string): boolean =>
      selector.includes('data-ui-context') ||
      selector.includes('data-shared-background') ||
      selector === ":where(.ui-button[data-button-style='bordered'])";
    expect(selectorsOf('button.css').filter(placed)).toEqual([]);
    expect(selectorsOf('button.file-picker.css').filter(placed)).toEqual([]);
    const own = selectorsOf('button.placement.css');
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(placed)).toBe(true);
  });

  it('keeps every rule of the file picker in its own sheet', () => {
    const picker = (selector: string): boolean =>
      selector.includes("input[type='file']");
    expect(selectorsOf('button.css').filter(picker)).toEqual([]);
    expect(selectorsOf('button.placement.css').filter(picker)).toEqual([]);
    const own = selectorsOf('button.file-picker.css');
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(picker)).toBe(true);
  });
});

describe('button.css · targets and the ring', () => {
  const css = buttonStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** One rule's body, found by its exact (whitespace-folded) selector. */
  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0)
      throw new Error(`no rule «${selector}» in the button's sheets`);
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

  /*
   * …but an ICON-ONLY action there is 36 wide: the block axis alone left
   * it 36 × 44 (the booking review's pencils, 2026-12-17). It grows to
   * 44 × 44 on the leading side only, so its trailing edge stays on the
   * column's edge. The box is resolved from the rungs in tokens.css, the
   * way the browser would (jsdom lays nothing out).
   */
  it('gives an icon-only section-header action a 44 × 44 target that grows leading only', () => {
    const own = `${HEADER}[data-icon-only]::before`;
    // Its own rule, after the group that also names it, so the group's
    // `inset` reaches it first and this one takes the leading edge over.
    const at = css.indexOf(`} ${own} {`);
    expect(at).toBeGreaterThan(
      css.indexOf(`${HEADER}::before, ${HEADER}[data-icon-only]::before {`),
    );
    const body = css
      .slice(css.indexOf('{', at + 1) + 1, css.indexOf('}', at + 1))
      .trim();
    const LEAD =
      'calc(var(--control-size-small) - var(--control-size-regular))';
    expect(body).toBe(`inset-inline-start: ${LEAD};`);

    // The rungs, in space units, as tokens.css writes them.
    const tokens = readFileSync(
      resolve(__dirname, '../../../support/tokens/tokens.css'),
      'utf8',
    );
    const units = (name: string): number => {
      const match = new RegExp(
        `--control-size-${name}: calc\\(var\\(--sys-space-unit\\) \\* (\\d+)\\);`,
      ).exec(tokens);
      if (match === null) throw new Error(`no --control-size-${name}`);
      return Number(match[1]) * 4;
    };
    const small = units('small');
    const regular = units('regular');
    expect(small).toBe(36);
    /** A length the rules write, in px: the rungs, `calc()`, + − × ÷. */
    const px = (value: string): number => {
      const tokens = value
        .replaceAll('var(--control-size-small)', String(small))
        .replaceAll('var(--control-size-regular)', String(regular))
        .replaceAll('calc', '')
        .match(/\d+(?:\.\d+)?|[-+*/()]/g);
      if (tokens === null) throw new Error(`no length in «${value}»`);
      let i = 0;
      const atom = (): number => {
        const token = tokens[i++];
        if (token === '(') {
          const inner = sum();
          i++;
          return inner;
        }
        if (token === '-') return -atom();
        return Number(token);
      };
      const product = (): number => {
        let left = atom();
        while (tokens[i] === '*' || tokens[i] === '/') {
          left = tokens[i++] === '*' ? left * atom() : left / atom();
        }
        return left;
      };
      const sum = (): number => {
        let left = product();
        while (tokens[i] === '+' || tokens[i] === '-') {
          left = tokens[i++] === '+' ? left + product() : left - product();
        }
        return left;
      };
      return sum();
    };
    // The group's `inset: <block> <inline>`, then this rule's leading edge.
    const group = rule(`${HEADER}::before, ${HEADER}[data-icon-only]::before`);
    const shorthand = /inset: (calc\(.*\)) (\S+);/.exec(group);
    if (shorthand === null) throw new Error('no inset in the group');
    const block = px(shorthand[1] ?? '');
    const inset = {
      blockStart: block,
      blockEnd: block,
      start: px(LEAD),
      end: px(shorthand[2] ?? ''),
    };
    const target = {
      inline: small - inset.start - inset.end,
      block: small - inset.blockStart - inset.blockEnd,
    };
    expect(target).toEqual({ inline: 44, block: 44 });
    // Nothing past the trailing edge: the column's edge is the ink's.
    expect(inset.end).toBe(0);
    expect(inset.start).toBe(-8);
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
describe('the button’s sheets · bordered', () => {
  const css = buttonStyles()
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
  /** The bordered button whose glyph beside a label is the accent. */
  const GLYPH = `${BORDERED}:not([data-tint]):not([data-icon-only]):not([data-role='destructive'])`;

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

  it('tints the glyph beside a label with the main accent, through the knob `ui-icon` reads', () => {
    // Said on the button as `--ui-icon-ink`, never by reaching for a glyph
    // inside it: the glyph reads the knob (icon.css), at zero specificity,
    // so its own `uiForegroundStyle` still wins.
    expect(rule(GLYPH)).toBe('--ui-icon-ink: var(--sys-color-accent);');
    expect(css).not.toMatch(/\.ui-icon\s*\{/);
    const icon = readFileSync(
      resolve(__dirname, '../../../foundations/icons/icon/icon.css'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(icon).toContain(
      ':where(.ui-icon) { color: var(--ui-icon-ink, currentColor); }',
    );
  });

  it('keeps a lone glyph, the neutral tint and the destructive role in their own ink', () => {
    // The knob is set on the button, so the rule matches the button.
    const button = document.createElement('button');
    button.className = 'ui-button';
    button.dataset['buttonStyle'] = 'bordered';
    expect(button.matches(GLYPH)).toBe(true);

    // Icon-only: nothing else names the control, so the glyph is ink
    // (the accent on its own wash is 2.67:1 in light).
    button.dataset['iconOnly'] = '';
    expect(button.matches(GLYPH)).toBe(false);
    delete button.dataset['iconOnly'];

    button.dataset['tint'] = 'neutral';
    expect(button.matches(GLYPH)).toBe(false);
    delete button.dataset['tint'];

    button.dataset['role'] = 'destructive';
    expect(button.matches(GLYPH)).toBe(false);
    // Only the destructive role has an ink of its own: a confirm, cancel or
    // close button keeps the accent glyph beside its label.
    for (const role of ['confirm', 'cancel', 'close']) {
      button.dataset['role'] = role;
      expect(button.matches(GLYPH)).toBe(true);
    }
    delete button.dataset['role'];

    // Another style's glyph rides its label's ink.
    button.dataset['buttonStyle'] = 'plain';
    expect(button.matches(GLYPH)).toBe(false);
  });

  it('paints the accent as `color` only on the selected glass toggle; the bordered glyph takes it as its ink knob', () => {
    const painted = [
      ...css.matchAll(
        /([^{}]+)\{[^{}]*(?<![\w-])color: var\(--sys-color-accent\)[^{}]*\}/g,
      ),
    ].map(([, selector]) => (selector as string).trim());
    expect(painted).toEqual([
      ".ui-button[data-button-style='glass'][data-selected]",
    ]);
  });

  /*
   * FLOATING CHROME: the translucent fill frosts from the bar's
   * `--ui-control-backdrop` (control-backdrop.ts, `@creativo/ui/foundations`), none
   * where unset, at zero specificity so `glass` and `uiMaterial` keep their
   * own backdrop.
   */
  it('reads the bar’s control backdrop behind its fill, none where unset, at zero specificity', () => {
    expect(rule(`:where(${BORDERED})`)).toBe(
      '-webkit-backdrop-filter: var(--ui-control-backdrop, none); backdrop-filter: var(--ui-control-backdrop, none);',
    );
    // The button never writes the knob: a container does.
    expect(css).not.toMatch(/--ui-control-backdrop\s*:/);
  });
});

/*
 * THE FILLED STYLE'S ONE-OFF (≙ `.tint(_:)` written on one prominent
 * item): `--ui-button-prominent-fill` and `--ui-button-prominent-ink`, read
 * with the primary pair as their fallbacks, at rest and in the hover and
 * press mixes; the button never sets them.
 */
/*
 * A LABEL'S TITLE IS ONE LINE (≙ a `Label` in a `Button`, its title cut at
 * the tail when squeezed): a button whose `ui-label` shows its title stamps
 * it, keeps it on one line unless `uiMultiline`, and may give way down to
 * its glyph and padding; bare words and an icon-only label are untouched.
 */
@Component({
  imports: [UiButton, UiLabel],
  template: `<button uiButton id="titled" [uiMultiline]="multiline()">
      <ui-label uiIcon="sheet.close">Затвори</ui-label>
    </button>
    <button uiButton id="glyph">
      <ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly">Затвори</ui-label>
    </button>
    <button uiButton id="bare">Затвори</button>
    <button uiButton id="role" uiRole="close"></button>`,
})
class LabelTitleHostComponent {
  readonly multiline = signal(false);
}

describe('UiButton · a label’s title', () => {
  const css = buttonStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}»`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  }

  function render() {
    const fixture = TestBed.createComponent(LabelTitleHostComponent);
    fixture.detectChanges();
    const at = (id: string): HTMLElement =>
      fixture.nativeElement.querySelector(`#${id}`);
    return { fixture, at };
  }

  it('stamps data-label-title only where its label shows a title', () => {
    const { at } = render();
    expect(at('titled').getAttribute('data-label-title')).toBe('');
    expect(at('role').getAttribute('data-label-title')).toBe('');
    expect(at('glyph').hasAttribute('data-label-title')).toBe(false);
    expect(at('bare').hasAttribute('data-label-title')).toBe(false);
  });

  it('keeps the stamp beside uiMultiline, which the sheet reads to let the title wrap', () => {
    const { fixture, at } = render();
    fixture.componentInstance.multiline.set(true);
    fixture.detectChanges();
    expect(at('titled').getAttribute('data-label-title')).toBe('');
    expect(at('titled').getAttribute('data-multiline')).toBe('');
  });

  it('holds the title on one line, its least width the glyph and its size’s padding', () => {
    const TITLED = '.ui-button[data-label-title]';
    expect(rule(`${TITLED}:not([data-multiline])`)).toBe(
      ' white-space: nowrap; min-inline-size: calc(var(--ui-icon-size, 1em) + 2 * var(--ui-button-padding-inline, var(--sys-space-regular))); max-inline-size: 100%; ',
    );
    expect(
      rule(`${TITLED}[data-control-size='small']:not([data-multiline])`),
    ).toContain('var(--ui-button-padding-inline, var(--sys-space-compact))');
    expect(
      rule(`${TITLED}[data-control-size='large']:not([data-multiline])`),
    ).toContain(
      'var(--ui-button-padding-inline, var(--sys-space-comfortable))',
    );
  });

  it('keys the cut on its own stamp, never on its place', () => {
    const titled = [
      ...css.matchAll(/([^{}]+)\{[^{}]*white-space: nowrap[^{}]*\}/g),
    ]
      .map(([, selector]) => (selector as string).trim())
      .filter((selector) => selector.includes('data-label-title'));
    expect(titled).toEqual([
      '.ui-button[data-label-title]:not([data-multiline])',
    ]);
    expect(css).not.toMatch(/data-label-title[^{]*data-ui-context/);
  });
});

describe('button.css · the prominent knobs', () => {
  const css = readFileSync(resolve(__dirname, 'button.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** Every rule with exactly this selector, their bodies joined. */
  function rule(selector: string): string {
    const bodies: string[] = [];
    for (
      let start = css.indexOf(`${selector} {`);
      start >= 0;
      start = css.indexOf(`${selector} {`, start + 1)
    ) {
      bodies.push(
        css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start)),
      );
    }
    if (bodies.length === 0) throw new Error(`no rule «${selector}»`);
    return bodies.join(' ');
  }

  const PROMINENT = ".ui-button[data-button-style='borderedProminent']";
  const FILL = 'var(--ui-button-prominent-fill, var(--sys-color-primary))';

  it('fills with the knob, the primary pair when unset', () => {
    const rest = rule(PROMINENT);
    expect(rest).toContain(`background: ${FILL};`);
    expect(rest).toContain(
      'color: var(--ui-button-prominent-ink, var(--sys-color-on-primary));',
    );
  });

  it('mixes the same fill under the pointer and pressed', () => {
    const mix = `background: color-mix(in srgb, ${FILL} 85%, var(--sys-color-background));`;
    expect(rule(`${PROMINENT}:hover:not(:disabled)`)).toContain(mix);
    expect(rule(`${PROMINENT}:active:not(:disabled)`)).toContain(mix);
    // No mix of the bare primary is left to disagree with a one-off.
    expect(css).not.toContain(
      'color-mix(in srgb, var(--sys-color-primary) 85%',
    );
  });

  it('never sets either knob itself', () => {
    expect(css).not.toMatch(/--ui-button-prominent-(?:fill|ink)\s*:/);
  });
});

/*
 * THE FILE PICKER (≙ `PhotosPicker`, a `Button` presenting
 * `.fileImporter`): a `span[uiButton]` in a `<label>` holds the file input
 * it opens; the button hides it and draws its focus and its disabled state
 * as its own — never dimmed while busy (the BUSY ruling).
 */
describe('button.file-picker.css · the file picker', () => {
  const css = buttonStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** One rule's body, found by its exact (whitespace-folded) selector. */
  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0)
      throw new Error(`no rule «${selector}» in the button's sheets`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  const HOLDS = ":has(> input[type='file']";

  it('hides the input it holds with the clip recipe, anchored inside the pill', () => {
    expect(rule(".ui-button > input[type='file']")).toBe(
      'position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;',
    );
    // Zero specificity, so a positioned button keeps its own `position`.
    expect(rule(`:where(.ui-button${HOLDS}))`)).toBe('position: relative;');
  });

  it('draws the house ink ring while the input has keyboard focus, the white one over media', () => {
    expect(rule(`.ui-button${HOLDS}:focus-visible)`)).toBe(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring); outline-offset: var(--sys-focus-ring-offset);',
    );
    expect(rule(`.ui-button[data-on-media]${HOLDS}:focus-visible)`)).toBe(
      'outline-color: var(--sys-color-on-media);',
    );
    expect(
      css.indexOf(`.ui-button[data-on-media]${HOLDS}:focus-visible) {`),
    ).toBeGreaterThan(css.indexOf(`.ui-button${HOLDS}:focus-visible) {`));
  });

  it('dims with a disabled input and takes no pointer, never while busy', () => {
    const dim = `.ui-button:not([data-state='loading'])${HOLDS}:disabled)`;
    // No pointer (≙ `.disabled(_:)`, no highlight): the span never matches
    // the `:not(:disabled)` that gates the hover and press rules.
    expect(rule(dim)).toBe(
      'opacity: var(--sys-opacity-disabled); pointer-events: none;',
    );
    expect(document.createElement('span').matches(':disabled')).toBe(false);

    const pill = document.createElement('span');
    pill.className = 'ui-button';
    const input = pill.appendChild(document.createElement('input'));
    input.type = 'file';
    expect(pill.matches(dim)).toBe(false);
    input.disabled = true;
    expect(pill.matches(dim)).toBe(true);
    // A busy pill whose input is disabled for the upload keeps its ring
    // undimmed: «a button at work is not a button asleep».
    pill.dataset['state'] = 'loading';
    expect(pill.matches(dim)).toBe(false);
    // Only an input it holds itself counts.
    delete pill.dataset['state'];
    const nested = document.createElement('span');
    nested.className = 'ui-button';
    nested.appendChild(document.createElement('span')).appendChild(input);
    expect(nested.matches(dim)).toBe(false);
  });

  it('answers 44 when small, past its 36 paint on the block axis, as any small button does', () => {
    const SLOP =
      'calc((var(--control-size-small) - var(--control-size-regular)) / 2)';
    const target = `.ui-button[data-control-size='small']${HOLDS})::before`;
    expect(rule(target)).toBe(
      `content: ''; position: absolute; inset: ${SLOP} 0;`,
    );
    // The same box the small button's own slop draws, anchored by the
    // picker's zero-specificity `position: relative`.
    expect(
      rule(".ui-button[data-control-size='small']:where(button, a)::before"),
    ).toBe(rule(target));

    const host = `.ui-button[data-control-size='small']${HOLDS})`;
    const pill = document.createElement('span');
    pill.className = 'ui-button';
    pill.dataset['controlSize'] = 'small';
    expect(pill.matches(host)).toBe(false);
    const input = pill.appendChild(document.createElement('input'));
    input.type = 'file';
    expect(pill.matches(host)).toBe(true);
    pill.dataset['controlSize'] = 'regular';
    expect(pill.matches(host)).toBe(false);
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
  const icon = folded('../../../foundations/icons/icon/icon.css');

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

/*
 * NO SHARED CHROME (≙ `.sharedBackgroundVisibility(.hidden)`, 2026-12-16):
 * an item whose content is its own surface drops the button's chrome in
 * every state; the box, the press and the focus ring stay.
 */
@Component({
  imports: [UiButton],
  template: `<button uiButton [uiSharedBackgroundVisibility]="visibility()">
    Профил
  </button>`,
})
class SharedBackgroundHostComponent {
  readonly visibility = signal<'automatic' | 'hidden'>('automatic');
}

describe('UiButton · its shared background', () => {
  it('stamps nothing for automatic, and hidden while the chrome is hidden', async () => {
    await TestBed.configureTestingModule({
      imports: [SharedBackgroundHostComponent],
    }).compileComponents();
    const host = TestBed.createComponent(SharedBackgroundHostComponent);
    host.detectChanges();
    const button: HTMLElement = host.nativeElement.querySelector('button');
    expect(button.hasAttribute('data-shared-background')).toBe(false);

    host.componentInstance.visibility.set('hidden');
    host.detectChanges();
    expect(button.getAttribute('data-shared-background')).toBe('hidden');
    // The look is untouched: the chrome is dropped by the sheet, not the style.
    expect(button.getAttribute('data-button-style')).not.toBeNull();
  });

  it('drops fill, edge and frost in every state from the overrides layer, and keeps the press and the ring', () => {
    const css = buttonStyles()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const layer = css.indexOf('@layer sys-overrides {');
    expect(layer).toBeGreaterThan(-1);
    const inside = css.slice(layer);
    const head = ".ui-button[data-shared-background='hidden'] {";
    const at = inside.indexOf(head);
    expect(at).toBeGreaterThan(-1);
    const body = inside.slice(at + head.length, inside.indexOf('}', at)).trim();
    expect(body).toBe(
      'background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none;',
    );
    // Nothing that is the button's own: no transform, outline or size.
    expect(body).not.toMatch(/transform|outline|size|padding/);
  });
});

/*
 * THE CORNERS A CALLER RESHAPES (2026-12-16): a toolbar group's item rounds
 * whole under the press through the radius knob, and its ends and seams mix
 * round and squircle through the corner knob. The button eases the radius
 * (the morph, never a snap) and reads the shape, its own the fallback.
 */
describe('button.css · the corner knobs', () => {
  const css = readFileSync(resolve(__dirname, 'button.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
  const body = (selector: string): string => {
    const head = `${selector} {`;
    const at = css.indexOf(head);
    if (at < 0) throw new Error(`no rule «${selector}» in button.css`);
    return css.slice(at + head.length, css.indexOf('}', at)).trim();
  };

  it('eases its corners with its fill, at the regular tier', () => {
    expect(body('.ui-button')).toContain(
      'transition: background-color var(--sys-motion-duration-regular) var(--sys-motion-ease-standard), transform var(--sys-motion-duration-instant) var(--sys-motion-ease-standard), border-radius var(--sys-motion-duration-regular) var(--sys-motion-ease-standard);',
    );
  });

  it('reads the corner knob over each shape’s own: the squircle for a rounded rectangle, round for the capsule', () => {
    expect(body('.ui-button')).toContain(
      'corner-shape: var(--ui-button-corner-shape, var(--sys-corner-shape));',
    );
    expect(body(".ui-button[data-control-size='large']")).toContain(
      'corner-shape: var(--ui-button-corner-shape, var(--sys-corner-shape));',
    );
    expect(body(".ui-button[data-border-shape='capsule']")).toBe(
      'border-radius: var(--ui-button-radius, var(--control-radius-capsule)); corner-shape: var(--ui-button-corner-shape, round);',
    );
  });
});
