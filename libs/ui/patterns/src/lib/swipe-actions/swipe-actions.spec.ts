import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiTintDirective } from '@creativo/ui/environment';
import { UiIcon } from '@creativo/ui/icons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UiListGroup } from '../list-group/list-group';
import { UiSwipeAction, UiSwipeActions } from './swipe-actions';

/*
 * The swipe actions: a row followed sideways, resting open past half its
 * actions' reach, the primary action run by a full swipe, and every action
 * reachable without a swipe at all.
 */

@Component({
  imports: [UiSwipeActions, UiSwipeAction],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-swipe-actions [uiFullSwipe]="fullSwipe">
      <button type="button" class="row" (click)="taps.push('row')">Row</button>
      <button uiSwipeAction uiTrailing (click)="taps.push('first')">
        First
      </button>
      <button
        uiSwipeAction
        uiTrailing
        uiRole="destructive"
        (click)="taps.push('second')"
      >
        Second
      </button>
    </ui-swipe-actions>
    <button type="button" class="elsewhere">Elsewhere</button>
  `,
})
class Host {
  fullSwipe = true;
  readonly taps: string[] = [];
}

/** One action's reach: its 76 px and the 2 px seam. */
const REACH = 78;

function pointer(type: string, clientX: number, at = 0, clientY = 0): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX,
    clientY,
  });
  Object.defineProperty(event, 'timeStamp', { value: at });
  return event;
}

describe('ui-swipe-actions', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let row: HTMLElement;
  const offset = () => host.style.getPropertyValue('--ui-swipe-offset');
  /** A slow drag from `from` to `to`, let go at rest. */
  const drag = (from: number, to: number): void => {
    row.dispatchEvent(pointer('pointerdown', from, 0));
    row.dispatchEvent(pointer('pointermove', (from + to) / 2, 400));
    row.dispatchEvent(pointer('pointermove', to, 800));
    row.dispatchEvent(pointer('pointermove', to, 1200));
    row.dispatchEvent(pointer('pointerup', to, 1600));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    host = (fixture.nativeElement as HTMLElement).querySelector(
      'ui-swipe-actions',
    ) as HTMLElement;
    row = host.querySelector('.row') as HTMLElement;
    host.getBoundingClientRect = () => ({ width: 300 }) as DOMRect;
  });

  it('puts each action behind its edge, the trailing one by default', () => {
    const edge = host.querySelector('[data-edge="trailing"]');
    expect(edge?.querySelectorAll('.ui-swipe-action').length).toBe(2);
    expect(
      host.querySelector('.ui-swipe-action[data-role="destructive"]')
        ?.textContent,
    ).toContain('Second');
  });

  it('follows the finger, rests open past half the reach and closes short of it', () => {
    row.dispatchEvent(pointer('pointerdown', 200, 0));
    row.dispatchEvent(pointer('pointermove', 150, 400));
    fixture.detectChanges();
    expect(offset()).toBe('-50px');
    expect(host.hasAttribute('data-swiping')).toBe(true);
    expect(host.getAttribute('data-swipe')).toBe('trailing');
    row.dispatchEvent(pointer('pointermove', 150, 800));
    row.dispatchEvent(pointer('pointerup', 150, 1200));
    fixture.detectChanges();
    expect(offset()).toBe('0px');
    expect(host.hasAttribute('data-swiping')).toBe(false);

    drag(200, 100);
    expect(offset()).toBe(`${-2 * REACH}px`);
  });

  it('refuses a pull toward an edge with no actions, and leaves a scroll alone', () => {
    drag(100, 200);
    expect(offset()).toBe('0px');

    row.dispatchEvent(pointer('pointerdown', 200, 0, 0));
    row.dispatchEvent(pointer('pointermove', 195, 100, 40));
    row.dispatchEvent(pointer('pointermove', 100, 200, 80));
    expect(host.hasAttribute('data-swiping')).toBe(false);
    expect(offset()).toBe('0px');
  });

  it('runs the primary action on a full swipe, and resists one when it is off', () => {
    row.dispatchEvent(pointer('pointerdown', 290, 0));
    row.dispatchEvent(pointer('pointermove', 40, 400));
    fixture.detectChanges();
    expect(host.getAttribute('data-full')).toBe('trailing');
    row.dispatchEvent(pointer('pointermove', 40, 800));
    row.dispatchEvent(pointer('pointerup', 40, 1200));
    fixture.detectChanges();
    expect(fixture.componentInstance.taps).toEqual(['first']);
    expect(offset()).toBe('0px');
  });

  it('swallows the click that ends a swipe; a tap on the open row only closes it', () => {
    drag(200, 100);
    row.click();
    expect(fixture.componentInstance.taps).toEqual([]);

    // Open still: the swallowed click closed nothing.
    expect(offset()).toBe(`${-2 * REACH}px`);
    row.click();
    expect(fixture.componentInstance.taps).toEqual([]);
    expect(offset()).toBe('0px');

    row.click();
    expect(fixture.componentInstance.taps).toEqual(['row']);
  });

  it('runs a tapped action and closes behind it', async () => {
    drag(200, 100);
    // The release's own click would have come and gone by now.
    await new Promise((resolve) => setTimeout(resolve));
    host.querySelector<HTMLElement>('.ui-swipe-action')?.click();
    expect(fixture.componentInstance.taps).toEqual(['first']);
    expect(offset()).toBe('0px');
  });

  it('opens for focus on an action and closes when focus leaves or a press lands elsewhere', () => {
    const action = host.querySelector<HTMLElement>('.ui-swipe-action');
    action?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(offset()).toBe(`${-2 * REACH}px`);

    action?.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );
    expect(offset()).toBe('0px');

    drag(200, 100);
    (fixture.nativeElement as HTMLElement)
      .querySelector('.elsewhere')
      ?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(offset()).toBe('0px');
  });
});

/*
 * ≙ `Button(role: .destructive)` inside `.swipeActions` (2026-12-17): what
 * an action does is its own `uiRole`, never a `uiTint` — that name is the
 * environment's `.tint(_:)` modifier (`UiTintDirective`, `[uiTint]`), which
 * a sheet's header carries in the same template.
 */
@Component({
  imports: [UiSwipeActions, UiSwipeAction, UiTintDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header uiTint="neutral">Sheet</header>
    <ui-swipe-actions>
      <button type="button" class="row">Row</button>
      <button uiSwipeAction uiTrailing uiRole="destructive" class="red">
        Remove
      </button>
      <button uiSwipeAction uiTrailing class="ink">Hide</button>
    </ui-swipe-actions>
  `,
})
class RoleHost {}

describe('ui-swipe-actions · roles', () => {
  it('says a destructive action as a role, beside a tint modifier in the same template', () => {
    const fixture = TestBed.createComponent(RoleHost);
    fixture.detectChanges();
    const actions = fixture.debugElement
      .queryAll(By.directive(UiSwipeAction))
      .map((at) => at.injector.get(UiSwipeAction));
    const [red, ink] = actions;

    expect(red?.uiRole()).toBe('destructive');
    expect(red?.element.getAttribute('data-role')).toBe('destructive');
    expect(ink?.uiRole()).toBeNull();
    expect(ink?.element.hasAttribute('data-role')).toBe(false);
    // No tint of its own: nothing for the modifier's input to meet.
    for (const action of actions) {
      expect('uiTint' in action).toBe(false);
      expect(action.element.hasAttribute('data-tint')).toBe(false);
    }
  });
});

/*
 * THE OPEN ROW IS THE TOPMOST THING ON THE PAGE (2026-12-17): it takes the
 * page's dismissals first, at the document, in the capture phase, only
 * while it is open. Escape stops there, so the sheet it stands in stays.
 */
@Component({
  imports: [UiSwipeActions, UiSwipeAction],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sheet">
      <ui-swipe-actions class="with-control">
        <button type="button" class="row">Row</button>
        <button uiSwipeAction uiTrailing class="act">Act</button>
      </ui-swipe-actions>
      <ui-swipe-actions class="static">
        <span>Static row</span>
        <button uiSwipeAction uiTrailing class="act">Act</button>
      </ui-swipe-actions>
      <ui-swipe-actions class="controls">
        <button uiSwipeAction uiLeading class="lead">Pin</button>
        <div class="row">
          <button type="button" class="first">Person</button>
          <button type="button" class="last">Remove</button>
        </div>
        <button uiSwipeAction uiTrailing class="trail">Act</button>
      </ui-swipe-actions>
      <button type="button" class="elsewhere">Elsewhere</button>
      <button
        type="button"
        class="stopper"
        (pointerdown)="$event.stopPropagation()"
      >
        Stopper
      </button>
    </div>
  `,
})
class SheetHost {
  readonly heard: string[] = [];
}

describe('ui-swipe-actions · dismissals', () => {
  let fixture: ComponentFixture<SheetHost>;
  let page: HTMLElement;
  const at = <T extends HTMLElement>(selector: string): T =>
    page.querySelector(selector) as T;
  const offsetOf = (selector: string) =>
    at(selector).style.getPropertyValue('--ui-swipe-offset');
  /** Opens a row the way a finger does: no focus anywhere near it. */
  const swipeOpen = (selector: string): void => {
    const host = at(selector);
    host.getBoundingClientRect = () => ({ width: 300 }) as DOMRect;
    const row = host.firstElementChild?.nextElementSibling as HTMLElement;
    row.dispatchEvent(pointer('pointerdown', 200, 0));
    row.dispatchEvent(pointer('pointermove', 100, 400));
    row.dispatchEvent(pointer('pointermove', 100, 800));
    row.dispatchEvent(pointer('pointerup', 100, 1200));
    fixture.detectChanges();
    expect(offsetOf(selector)).toBe(`${-REACH}px`);
  };
  const escape = (target: Element): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(SheetHost);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
    document.body.appendChild(page);
    // The sheet's own Escape, on a box around the rows.
    at('.sheet').addEventListener('keydown', (event) =>
      fixture.componentInstance.heard.push((event as KeyboardEvent).key),
    );
  });

  afterEach(() => {
    page.remove();
  });

  it('closes on Escape wherever focus is, and the sheet it stands in never hears it', () => {
    swipeOpen('.with-control');
    at('.elsewhere').focus();

    const first = escape(at('.elsewhere'));
    expect(offsetOf('.with-control')).toBe('0px');
    expect(first.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.heard).toEqual([]);

    // Closed, the row listens no more: the next Escape is the sheet's.
    const second = escape(at('.elsewhere'));
    expect(second.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.heard).toEqual(['Escape']);
  });

  it('closes on a press outside, ahead of whatever stops that press on its way, and not on one inside', () => {
    swipeOpen('.with-control');
    at('.with-control .row').dispatchEvent(
      new Event('pointerdown', { bubbles: true }),
    );
    expect(offsetOf('.with-control')).toBe(`${-REACH}px`);

    at('.stopper').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(offsetOf('.with-control')).toBe('0px');
  });

  it('hands focus back to the row’s own control when it closes with focus on an action, without scrolling the page', () => {
    const act = at('.with-control .act');
    const row = at('.with-control .row');
    const focusRow = vi.spyOn(row, 'focus');
    act.focus();
    expect(document.activeElement).toBe(act);
    expect(offsetOf('.with-control')).toBe(`${-REACH}px`);

    escape(act);
    expect(offsetOf('.with-control')).toBe('0px');
    expect(document.activeElement).toBe(row);
    expect(focusRow).toHaveBeenCalledWith({ preventScroll: true });
    expect(fixture.componentInstance.heard).toEqual([]);
  });

  it('leaves focus to a press outside: it never pulls focus back to the row, which would scroll the page under the press', () => {
    const act = at('.with-control .act');
    act.focus();
    expect(offsetOf('.with-control')).toBe(`${-REACH}px`);

    at('.elsewhere').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(offsetOf('.with-control')).toBe('0px');
    expect(document.activeElement).not.toBe(at('.with-control .row'));
  });

  it('hands focus to the wrapper in a row with no control, named by its row, and lets the wrapper go once it is left', () => {
    const host = at('.static');
    const act = at('.static .act');
    act.focus();
    expect(offsetOf('.static')).toBe(`${-REACH}px`);

    escape(act);
    expect(offsetOf('.static')).toBe('0px');
    expect(document.activeElement).toBe(host);
    expect(host.getAttribute('tabindex')).toBe('-1');
    // It stands in for the row: a group, named by what the row says.
    expect(host.getAttribute('role')).toBe('group');
    const names = host.getAttribute('aria-labelledby')?.split(' ') ?? [];
    expect(names.length).toBe(1);
    expect(document.getElementById(names[0] ?? '')?.textContent).toBe(
      'Static row',
    );

    at('.elsewhere').focus();
    expect(host.hasAttribute('tabindex')).toBe(false);
    expect(host.hasAttribute('role')).toBe(false);
    expect(host.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('hands focus back to the control Tab came from: the row’s last for a trailing action, its first for a leading one', () => {
    const trail = at('.controls .trail');
    trail.focus();
    expect(offsetOf('.controls')).toBe(`${-REACH}px`);
    escape(trail);
    expect(offsetOf('.controls')).toBe('0px');
    expect(document.activeElement).toBe(at('.controls .last'));

    const lead = at('.controls .lead');
    lead.focus();
    expect(offsetOf('.controls')).toBe(`${REACH}px`);
    escape(lead);
    expect(offsetOf('.controls')).toBe('0px');
    expect(document.activeElement).toBe(at('.controls .first'));
    expect(at('.controls').hasAttribute('role')).toBe(false);
  });

  it('passes over a control that does not take focus, and stands in for a row whose controls all refuse it', () => {
    const host = at('.controls');
    const trail = at('.controls .trail');
    // Hidden or inert: `focus()` leaves focus where it was.
    const refuse = (control: HTMLElement) =>
      vi.spyOn(control, 'focus').mockImplementation(() => undefined);
    refuse(at('.controls .last'));
    trail.focus();
    escape(trail);
    expect(document.activeElement).toBe(at('.controls .first'));

    refuse(at('.controls .first'));
    trail.focus();
    escape(trail);
    expect(offsetOf('.controls')).toBe('0px');
    expect(document.activeElement).toBe(host);
    expect(host.getAttribute('role')).toBe('group');
    expect(
      document.getElementById(host.getAttribute('aria-labelledby') ?? '')
        ?.textContent,
    ).toContain('Person');
  });

  it('puts the row back when focus goes from an action onto the row’s own control', () => {
    const act = at('.with-control .act');
    act.focus();
    expect(offsetOf('.with-control')).toBe(`${-REACH}px`);

    at('.with-control .row').focus();
    expect(offsetOf('.with-control')).toBe('0px');
    expect(document.activeElement).toBe(at('.with-control .row'));
  });

  it('keeps the edge an action’s focus opened through a scroll, and closes on any other scroll', () => {
    at('.with-control .act').focus();
    document.dispatchEvent(new Event('scroll'));
    expect(offsetOf('.with-control')).toBe(`${-REACH}px`);

    at('.elsewhere').focus();
    expect(offsetOf('.with-control')).toBe('0px');

    swipeOpen('.with-control');
    at('.elsewhere').dispatchEvent(new Event('scroll'));
    expect(offsetOf('.with-control')).toBe('0px');
  });
});

/*
 * ≙ SwiftUI, which draws a swipe action's image filled: each action gives
 * its glyph `symbolVariant: 'fill'`, and the row's own glyphs keep theirs.
 */
@Component({
  imports: [UiSwipeActions, UiSwipeAction, UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-swipe-actions>
      <button type="button" class="row">
        <ui-icon id="in-row" uiName="tab.home" /> Row
      </button>
      <button uiSwipeAction uiTrailing>
        <ui-icon id="in-action" uiName="tab.home" /> Act
      </button>
      <button uiSwipeAction uiLeading>
        <span><ui-icon id="deeper" uiName="tab.home" /></span> Pin
      </button>
    </ui-swipe-actions>
  `,
})
class GlyphHost {}

describe('ui-swipe-actions · glyphs', () => {
  it('draws an action’s glyph in its filled variant, and leaves the row’s alone', () => {
    const fixture = TestBed.createComponent(GlyphHost);
    fixture.detectChanges();
    const at = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `#${id}`,
      ) as HTMLElement;

    expect(at('in-action').dataset['symbolVariant']).toBe('fill');
    expect(at('deeper').dataset['symbolVariant']).toBe('fill');
    expect(at('in-row').hasAttribute('data-symbol-variant')).toBe(false);
  });
});

/*
 * ── HOVER, PRESS AND THE RING CAN BE SEEN (2026-12-01) ──────────────────
 * Read from the stylesheet and worked out from the themes. The neutral
 * action's fill is the ink: `filter: brightness()` moved near-black by one
 * step in 255, and the ring token is that same ink, 1.00:1 on the fill.
 * Hover and press are a state layer now and the ring is the label's own
 * colour. On the red the layer is mixed from the theme's ground, because
 * the word's white laid over the dark theme's red took the word under AA.
 */
describe('swipe-actions.css', () => {
  /** The house floor for words (docs/accessibility-conventions.md). */
  const WORDS = 4.6;
  /** WCAG 1.4.11, for a ring against what it is drawn on. */
  const SHAPES = 3;
  const THEMES = ['light', 'dark'] as const;
  type Theme = (typeof THEMES)[number];
  /** The two theme sheets, as the tokens library states them. */
  const LIGHT = readFileSync(
    resolve(__dirname, '../../../../tokens/theme-light.css'),
    'utf8',
  );
  const DARK = readFileSync(
    resolve(__dirname, '../../../../tokens/theme-dark.css'),
    'utf8',
  );

  let css = '';
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) {
      throw new Error(`swipe-actions.css has no «${selector}» rule`);
    }
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };
  /*
   * WCAG 2.x contrast, as `libs/ui/tokens/src/lib/contrast.ts` computes it
   * (unrounded channels, the 0.03928 knee axe uses). Restated in these few
   * lines rather than imported: an import would make the tokens library a
   * dependency of this one for one spec's arithmetic, and the project
   * references that would then have to name it are not this folder's.
   */
  type Srgb = readonly [red: number, green: number, blue: number];
  const parseHex = (hex: string): Srgb => {
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!match) throw new Error(`"${hex}" is not a #rrggbb colour`);
    const [, red = '', green = '', blue = ''] = match;
    return [parseInt(red, 16), parseInt(green, 16), parseInt(blue, 16)];
  };
  /** `top` at `alpha` over an opaque `under`: a state layer on its fill. */
  const composite = (top: Srgb, alpha: number, under: Srgb): Srgb => [
    top[0] * alpha + under[0] * (1 - alpha),
    top[1] * alpha + under[1] * (1 - alpha),
    top[2] * alpha + under[2] * (1 - alpha),
  ];
  const luminance = ([red, green, blue]: Srgb): number => {
    const linear = (channel: number): number => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return (
      0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    );
  };
  const contrastRatio = (a: Srgb, b: Srgb): number => {
    const lighter = Math.max(luminance(a), luminance(b));
    const darker = Math.min(luminance(a), luminance(b));
    return (lighter + 0.05) / (darker + 0.05);
  };

  /** A token's value as a theme file states it. */
  const token = (theme: Theme, name: string): string => {
    const sheet = theme === 'light' ? LIGHT : DARK;
    const start = sheet.indexOf(`${name}:`);
    if (start < 0) throw new Error(`the ${theme} theme has no ${name}`);
    return sheet
      .slice(start + name.length + 1, sheet.indexOf(';', start))
      .trim();
  };
  const colour = (theme: Theme, name: string): Srgb =>
    parseHex(token(theme, name));
  const alpha = (theme: Theme, name: string): number =>
    Number.parseFloat(token(theme, name)) / 100;

  beforeEach(() => {
    css = readFileSync(resolve(__dirname, 'swipe-actions.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
  });

  it('answers hover and press with a state layer over the fill, never a brightness filter', () => {
    expect(css).not.toContain('brightness(');
    expect(css).not.toContain('filter');

    const action = rule('.ui-swipe-action');
    // The fill is the colour alone, so the layer can lie over it.
    expect(action).toContain('background-color: var(--sys-color-primary);');
    expect(action).not.toMatch(/background:/);
    expect(action).toContain(
      '--ui-swipe-action-hover: var(--sys-state-layer-hover);',
    );
    expect(action).toContain(
      '--ui-swipe-action-press: var(--sys-state-layer-press);',
    );

    const available = ".ui-swipe-action:not(:disabled, [aria-disabled='true'])";
    expect(rule(`${available}:active`)).toContain(
      'background-image: linear-gradient(var(--ui-swipe-action-press), var(--ui-swipe-action-press));',
    );
    // Hover is for a pointer that can hover; the press above is ungated.
    const hover = css.indexOf(`${available}:hover {`);
    const gate = css.lastIndexOf('@media (hover: hover) {', hover);
    expect(hover).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(-1);
    expect(css.slice(gate, hover)).not.toContain('}');
    expect(rule(`${available}:hover`)).toContain(
      'background-image: linear-gradient(var(--ui-swipe-action-hover), var(--ui-swipe-action-hover));',
    );
    expect(css.indexOf(`${available}:active {`)).toBeGreaterThan(
      css.indexOf('}', hover),
    );
  });

  it('rings a focused action in its own label’s ink, which the fill was chosen against', () => {
    const ring = rule('.ui-swipe-action:focus-visible');
    expect(ring).toContain(
      'outline: var(--sys-focus-ring-width) solid currentColor;',
    );
    expect(ring).not.toContain('--sys-color-ring');

    for (const theme of THEMES) {
      // The ring token IS the neutral fill: why it could not be seen.
      expect(token(theme, '--sys-color-ring')).toBe(
        token(theme, '--sys-color-primary'),
      );
      expect(
        contrastRatio(
          colour(theme, '--sys-color-on-primary'),
          colour(theme, '--sys-color-primary'),
        ),
      ).toBeGreaterThanOrEqual(SHAPES);
      expect(
        contrastRatio(
          colour(theme, '--sys-color-on-destructive'),
          colour(theme, '--sys-color-destructive'),
        ),
      ).toBeGreaterThanOrEqual(SHAPES);
    }
  });

  it('keeps the red action’s word readable at rest, hovered and pressed, in both themes', () => {
    const red = rule(".ui-swipe-action[data-role='destructive']");
    expect(red).toContain('background-color: var(--sys-color-destructive);');
    expect(red).toContain(
      '--ui-swipe-action-hover: color-mix(in srgb, var(--sys-color-background) var(--sys-alpha-fill-hover), transparent);',
    );
    expect(red).toContain(
      '--ui-swipe-action-press: color-mix(in srgb, var(--sys-color-background) var(--sys-alpha-press), transparent);',
    );

    for (const theme of THEMES) {
      const word = colour(theme, '--sys-color-on-destructive');
      const fill = colour(theme, '--sys-color-destructive');
      const ground = colour(theme, '--sys-color-background');
      const hovered = composite(
        ground,
        alpha(theme, '--sys-alpha-fill-hover'),
        fill,
      );
      const pressed = composite(
        ground,
        alpha(theme, '--sys-alpha-press'),
        fill,
      );

      expect(contrastRatio(word, fill)).toBeGreaterThanOrEqual(WORDS);
      expect(contrastRatio(word, hovered)).toBeGreaterThanOrEqual(WORDS);
      expect(contrastRatio(word, pressed)).toBeGreaterThanOrEqual(WORDS);
      // And each state is a step the eye can find on the fill.
      expect(contrastRatio(fill, pressed)).toBeGreaterThan(1.1);
    }

    // What the house layer — the word's own white — did in dark: under AA.
    const dark: Theme = 'dark';
    expect(
      contrastRatio(
        colour(dark, '--sys-color-on-destructive'),
        composite(
          colour(dark, '--sys-color-on-destructive'),
          alpha(dark, '--sys-alpha-press'),
          colour(dark, '--sys-color-destructive'),
        ),
      ),
    ).toBeLessThan(4.5);
  });

  /*
   * WHERE IT STANDS (2026-12-16): standing in a list the clip takes the
   * segment's corners, the ones the group writes for the row it wraps —
   * keyed on its own `data-ui-context`, so no rule of this sheet names the
   * group, and the wrapper is a cell of the run without a box of its own
   * stated back.
   */
  it('clips a row away from rest by the segment’s corners where it stands in a list, naming no group', () => {
    expect(css).not.toContain('.ui-list-group');
    const clip = rule(
      ".ui-swipe-actions[data-ui-context='list']:is([data-swipe], :focus-visible)",
    );
    for (const [corner, knob] of [
      ['border-start-start-radius', '--ui-list-row-start-radius'],
      ['border-start-end-radius', '--ui-list-row-start-radius'],
      ['border-end-start-radius', '--ui-list-row-end-radius'],
      ['border-end-end-radius', '--ui-list-row-end-radius'],
    ]) {
      expect(clip).toContain(
        `${corner}: var(${knob}, var(--control-radius-subtle));`,
      );
    }
    expect(rule('.ui-swipe-actions[data-swipe]')).toContain('overflow: clip;');
  });

  it('gives an action’s glyph the control rung through the knob a glyph reads, naming no glyph', () => {
    expect(css).not.toContain('.ui-icon');
    expect(rule('.ui-swipe-action')).toContain(
      '--ui-icon-size: var(--ui-icon-medium);',
    );
  });

  it('keeps the neutral action’s word readable under the house layer, in both themes', () => {
    for (const theme of THEMES) {
      const word = colour(theme, '--sys-color-on-primary');
      const fill = colour(theme, '--sys-color-primary');
      const pressed = composite(word, alpha(theme, '--sys-alpha-press'), fill);

      expect(contrastRatio(word, pressed)).toBeGreaterThanOrEqual(WORDS);
      expect(contrastRatio(fill, pressed)).toBeGreaterThan(1.1);
    }
  });
});

@Component({
  imports: [UiListGroup, UiSwipeActions, UiSwipeAction],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-list-group>
      <ui-swipe-actions data-testid="in-list">
        <button type="button">Row</button>
        <button uiSwipeAction uiTrailing>Act</button>
      </ui-swipe-actions>
    </ui-list-group>
    <ui-swipe-actions data-testid="alone">
      <button type="button">Row</button>
      <button uiSwipeAction uiTrailing>Act</button>
    </ui-swipe-actions>
  `,
})
class PlaceHost {}

describe('ui-swipe-actions · where it stands', () => {
  it('stamps the list it stands in, and nothing of a list where it stands alone', () => {
    const fixture = TestBed.createComponent(PlaceHost);
    fixture.detectChanges();
    const at = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `[data-testid="${id}"]`,
      ) as HTMLElement;

    expect(at('in-list').getAttribute('data-ui-context')).toBe('list');
    expect(at('alone').getAttribute('data-ui-context')).not.toBe('list');
  });
});
