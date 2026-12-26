import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiCalendarGrid,
  type UiCalendarDayLayout,
  type UiCalendarGridEdge,
} from './calendar-grid';

@Component({
  imports: [UiCalendarGrid],
  template: `<ui-calendar-grid data-testid="grid"
    ><span>a</span><span>b</span></ui-calendar-grid
  >`,
})
class HostComponent {}

describe('UiCalendarGrid', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('renders projected content inside the grid host class', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="grid"]',
    );
    expect(el.classList.contains('ui-calendar-grid')).toBe(true);
    expect(el.textContent).toContain('a');
    expect(el.textContent).toContain('b');
  });
});

@Component({
  imports: [UiCalendarGrid],
  template: `<ui-calendar-grid data-testid="sized" [uiSize]="size()">
    <span uiWeekday>Mo</span>
    <button uiDay type="button">1</button>
  </ui-calendar-grid>`,
})
class SizedHostComponent {
  size = signal<'regular' | 'large'>('regular');
}

describe('UiCalendarGrid — size', () => {
  let fixture: ComponentFixture<SizedHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SizedHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(SizedHostComponent);
  });

  const grid = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="sized"]');

  it('defaults to the standing control size', () => {
    fixture.detectChanges();
    expect(grid().getAttribute('data-size')).toBe('regular');
  });

  // The badge scale is published by the GRID, so a consumer sizes a month
  // once instead of threading an input through forty-two cells.
  it('stamps the size the stylesheet keys the badge scale off', () => {
    fixture.componentInstance.size.set('large');
    fixture.detectChanges();
    expect(grid().getAttribute('data-size')).toBe('large');
  });
});

@Component({
  imports: [UiCalendarGrid],
  template: `<ui-calendar-grid
    data-testid="laid"
    uiSize="large"
    [uiDayLayout]="layout()"
  >
    <button uiDay type="button">1</button>
  </ui-calendar-grid>`,
})
class LaidOutHostComponent {
  layout = signal<UiCalendarDayLayout>('square');
}

describe('UiCalendarGrid — day layout', () => {
  let fixture: ComponentFixture<LaidOutHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LaidOutHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(LaidOutHostComponent);
  });

  const grid = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="laid"]');

  it('stamps nothing for the square day, the default', () => {
    fixture.detectChanges();
    expect(grid().hasAttribute('data-day-layout')).toBe(false);
  });

  it('stamps the tall day, a mark under the date, which the stylesheet keys the cell off', () => {
    fixture.componentInstance.layout.set('tall');
    fixture.detectChanges();
    expect(grid().getAttribute('data-day-layout')).toBe('tall');
  });
});

/*
 * ── ONE TAB STOP, AND THE ARROWS ─────────────────────────────────────
 * The keyboard model lives in the grid, so every calendar built on it gets
 * it: a roving `tabindex` over the enabled days, the ARIA date-grid keys
 * inside the days on screen, and `uiEdge` for a step that would leave them.
 *
 * A month of twelve cells in two week rows, Monday first:
 *
 *   ·    d02  d03  d04x d05  d06  d07      (· an empty filler, x disabled)
 *   d08  d09  d10  d11  s12  d13  ·        (s a day stated, not pressed)
 */
interface Cell {
  readonly key: string;
  readonly form: 'day' | 'filler' | 'stated';
}

const day = (key: string): Cell => ({ key, form: 'day' });

@Component({
  imports: [UiCalendarGrid],
  // The direction is stated where jsdom can see it: a browser derives
  // `direction` from an ancestor's `dir`, jsdom's computed style does not,
  // and the grid reads the computed direction (the one true source: it
  // holds for `dir="rtl"`, `dir="auto"` and a stylesheet alike).
  template: `<div [attr.dir]="dir()">
    <ui-calendar-grid
      data-testid="keys"
      [style.direction]="dir()"
      (uiEdge)="edges.push($event)"
    >
      @for (name of weekdays; track name) {
        <span uiWeekday>{{ name }}</span>
      }
      @for (cell of cells(); track $index) {
        @if (cell.form === 'day') {
          <button
            type="button"
            uiDay
            [disabled]="disabled().includes(cell.key)"
            [attr.data-day-key]="cell.key"
            [attr.aria-pressed]="cell.key === chosen() ? 'true' : null"
            [attr.aria-current]="cell.key === today() ? 'date' : null"
          >
            {{ cell.key }}
          </button>
        } @else if (cell.form === 'stated') {
          <span uiDay>{{ cell.key }}</span>
        } @else {
          <span uiDay aria-hidden="true"></span>
        }
      }
    </ui-calendar-grid>
  </div>`,
})
class KeysHostComponent {
  readonly weekdays = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
  readonly cells = signal<readonly Cell[]>([
    { key: '', form: 'filler' },
    day('d02'),
    day('d03'),
    day('d04'),
    day('d05'),
    day('d06'),
    day('d07'),
    day('d08'),
    day('d09'),
    day('d10'),
    day('d11'),
    { key: 's12', form: 'stated' },
    day('d13'),
    { key: '', form: 'filler' },
  ]);
  readonly disabled = signal<readonly string[]>(['d04']);
  readonly chosen = signal<string | null>(null);
  readonly today = signal<string | null>(null);
  readonly dir = signal<'ltr' | 'rtl' | null>(null);
  readonly edges: UiCalendarGridEdge[] = [];
}

describe('UiCalendarGrid — one tab stop, and the arrows', () => {
  let fixture: ComponentFixture<KeysHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [KeysHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(KeysHostComponent);
  });

  const host = (): HTMLElement => fixture.nativeElement;
  const at = (key: string): HTMLButtonElement => {
    const found = host().querySelector<HTMLButtonElement>(
      `button[data-day-key="${key}"]`,
    );
    if (found === null) throw new Error(`no day «${key}»`);
    return found;
  };
  /** The days in the tab order: the keys of every `tabindex="0"`. */
  const stops = (): string[] =>
    [...host().querySelectorAll('button[uiday][tabindex="0"]')].map(
      (el) => el.getAttribute('data-day-key') ?? '',
    );
  const focused = (): string | null =>
    document.activeElement?.getAttribute('data-day-key') ?? null;

  /** Draws, then lets the grid's observer hear what the draw changed. */
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
  }

  function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    document.activeElement?.dispatchEvent(event);
    return event;
  }

  describe('the tab stop', () => {
    it('is the first enabled day when nothing is chosen and today is elsewhere', async () => {
      await settle();
      expect(stops()).toEqual(['d02']);
      // Every other day left the tab order — the disabled one included.
      expect(
        host().querySelectorAll('button[uiday][tabindex="-1"]'),
      ).toHaveLength(10);
    });

    it('is today over the first day, and the chosen day over today', async () => {
      fixture.componentInstance.today.set('d09');
      await settle();
      expect(stops()).toEqual(['d09']);

      fixture.componentInstance.chosen.set('d06');
      await settle();
      expect(stops()).toEqual(['d06']);

      fixture.componentInstance.chosen.set(null);
      await settle();
      expect(stops()).toEqual(['d09']);
    });

    it('never rests on a disabled day, chosen or today as it may be', async () => {
      fixture.componentInstance.chosen.set('d04');
      fixture.componentInstance.today.set('d04');
      await settle();
      expect(stops()).toEqual(['d02']);

      fixture.componentInstance.disabled.set(['d02', 'd03', 'd04']);
      await settle();
      expect(stops()).toEqual(['d05']);
    });

    it('follows the days when the owner draws another month', async () => {
      fixture.componentInstance.chosen.set('d06');
      await settle();
      fixture.componentInstance.chosen.set(null);
      fixture.componentInstance.disabled.set([]);
      fixture.componentInstance.cells.set([
        { key: '', form: 'filler' },
        { key: '', form: 'filler' },
        day('n01'),
        day('n02'),
        day('n03'),
        day('n04'),
        day('n05'),
      ]);
      await settle();
      expect(stops()).toEqual(['n01']);
    });

    it('follows the keyboard: the day focus lands on is the stop', async () => {
      fixture.componentInstance.chosen.set('d06');
      await settle();
      at('d10').focus();
      expect(stops()).toEqual(['d10']);
    });
  });

  describe('the keys', () => {
    beforeEach(async () => {
      await settle();
    });

    it('steps a day with Left and Right, and takes the key from the page', () => {
      at('d05').focus();
      const right = press('ArrowRight');
      expect(focused()).toBe('d06');
      expect(right.defaultPrevented).toBe(true);
      press('ArrowLeft');
      expect(focused()).toBe('d05');
      expect(stops()).toEqual(['d05']);
    });

    it('steps over a disabled day and a cell nobody presses', () => {
      at('d05').focus();
      press('ArrowLeft');
      // d04 is disabled.
      expect(focused()).toBe('d03');
      at('d11').focus();
      press('ArrowRight');
      // s12 is a day stated, not pressed.
      expect(focused()).toBe('d13');
    });

    it('steps a week with Up and Down, in the same column', () => {
      at('d03').focus();
      press('ArrowDown');
      expect(focused()).toBe('d10');
      press('ArrowUp');
      expect(focused()).toBe('d03');
    });

    it('goes to the ends of the week row with Home and End, enabled days only', () => {
      at('d05').focus();
      press('Home');
      // The row opens with a filler: its first day is the 2nd.
      expect(focused()).toBe('d02');
      press('End');
      expect(focused()).toBe('d07');

      at('d10').focus();
      press('End');
      // The row closes with a filler.
      expect(focused()).toBe('d13');
      press('Home');
      expect(focused()).toBe('d08');
      // Already there: nothing moves, and nothing is asked of the owner.
      press('Home');
      expect(focused()).toBe('d08');
      expect(fixture.componentInstance.edges).toEqual([]);
    });

    it('mirrors Left and Right under dir="rtl"', async () => {
      fixture.componentInstance.dir.set('rtl');
      await settle();
      at('d05').focus();
      press('ArrowLeft');
      expect(focused()).toBe('d06');
      press('ArrowRight');
      expect(focused()).toBe('d05');
      // Up and Down are not mirrored: a week is a week.
      at('d03').focus();
      press('ArrowDown');
      expect(focused()).toBe('d10');
      press('ArrowUp');
      expect(focused()).toBe('d03');
    });

    it('leaves Return, Space, Tab and a modified arrow to the platform', () => {
      at('d05').focus();
      for (const event of [
        press('Enter'),
        press(' '),
        press('Tab'),
        press('ArrowRight', { ctrlKey: true }),
        press('ArrowRight', { metaKey: true }),
        press('ArrowRight', { altKey: true }),
        press('ArrowRight', { shiftKey: true }),
      ]) {
        expect(event.defaultPrevented).toBe(false);
      }
      expect(focused()).toBe('d05');
    });

    it('hears nothing from outside its days', () => {
      const weekday = host().querySelector<HTMLElement>('[uiweekday]');
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      weekday?.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(fixture.componentInstance.edges).toEqual([]);
    });
  });

  describe('the edge', () => {
    beforeEach(async () => {
      await settle();
    });

    it('asks the owner when a step would leave the days on screen, and stays put', () => {
      const { edges } = fixture.componentInstance;
      at('d02').focus();
      const left = press('ArrowLeft');
      expect(focused()).toBe('d02');
      expect(left.defaultPrevented).toBe(true);
      press('ArrowUp');
      at('d13').focus();
      press('ArrowRight');
      press('ArrowDown');
      expect(edges).toEqual([
        { move: 'day', direction: -1, key: 'd02', index: 1 },
        { move: 'week', direction: -1, key: 'd02', index: 1 },
        { move: 'day', direction: 1, key: 'd13', index: 12 },
        { move: 'week', direction: 1, key: 'd13', index: 12 },
      ]);
    });

    it('asks, too, when only disabled days stand in the way', () => {
      at('d11').focus();
      press('ArrowUp');
      // d04, a week up, is disabled, and there is no row above it.
      expect(focused()).toBe('d11');
      expect(fixture.componentInstance.edges).toEqual([
        { move: 'week', direction: -1, key: 'd11', index: 10 },
      ]);
    });

    it('always asks for a page: a month with PageUp and PageDown, a year with Shift', () => {
      at('d09').focus();
      press('PageUp');
      press('PageDown');
      press('PageUp', { shiftKey: true });
      press('PageDown', { shiftKey: true });
      expect(
        fixture.componentInstance.edges.map((e) => [e.move, e.direction]),
      ).toEqual([
        ['month', -1],
        ['month', 1],
        ['year', -1],
        ['year', 1],
      ]);
      expect(focused()).toBe('d09');
    });

    it('reads the direction in reading order: under rtl, Left at the last day asks for the next', async () => {
      fixture.componentInstance.dir.set('rtl');
      await settle();
      at('d13').focus();
      press('ArrowLeft');
      expect(fixture.componentInstance.edges).toEqual([
        { move: 'day', direction: 1, key: 'd13', index: 12 },
      ]);
    });

    it('puts the keyboard on the day the owner names, once it is drawn', async () => {
      const grid = fixture.debugElement.query(By.directive(UiCalendarGrid))
        .componentInstance as UiCalendarGrid;
      at('d13').focus();

      // The owner pages, and asks for a day of the month about to be drawn.
      fixture.componentInstance.disabled.set([]);
      fixture.componentInstance.cells.set([day('n01'), day('n02'), day('n03')]);
      grid.focusDay('n02');
      await settle();

      expect(focused()).toBe('n02');
      expect(stops()).toEqual(['n02']);
    });

    it('moves nothing for a key no enabled day carries', async () => {
      const grid = fixture.debugElement.query(By.directive(UiCalendarGrid))
        .componentInstance as UiCalendarGrid;
      at('d05').focus();
      grid.focusDay('d04');
      grid.focusDay('nowhere');
      await settle();
      expect(focused()).toBe('d05');
    });
  });
});

/*
 * THE GAP ANSWERS TOO, read from the stylesheet (jsdom lays nothing out):
 * each day takes half the gap on every side as a target, never as paint.
 */
describe('calendar-grid.css · the day target', () => {
  const css = readFileSync(resolve(__dirname, 'calendar-grid.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0)
      throw new Error(`no rule «${selector}» in calendar-grid.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  const DAY = '.ui-calendar-grid > button[uiday]';

  it('extends each day by half the gap, so the days tile the grid', () => {
    expect(rule('.ui-calendar-grid')).toContain('gap: var(--sys-space-tight);');
    const slop = rule(`${DAY}::before`);
    expect(slop).toContain("content: '';");
    expect(slop).toContain('position: absolute;');
    expect(slop).toContain('inset: calc(var(--sys-space-tight) / -2);');
    expect(rule(DAY)).toContain('position: relative;');
    // `large` rows stand a compact rung apart.
    expect(rule(".ui-calendar-grid[data-size='large']")).toContain(
      'row-gap: var(--sys-space-compact);',
    );
    expect(
      rule(".ui-calendar-grid[data-size='large'] > button[uiday]::before"),
    ).toBe('inset-block: calc(var(--sys-space-compact) / -2);');
  });

  it('keeps the first and the last column inside the grid on the inline axis', () => {
    expect(rule(`${DAY}:nth-child(7n + 1)::before`)).toBe(
      'inset-inline-start: 0;',
    );
    expect(rule(`${DAY}:nth-child(7n)::before`)).toBe('inset-inline-end: 0;');
  });
});

/*
 * TALL DAYS, read from the stylesheet: every cell the same tall box, the
 * date at its top and room for a mark beneath it (iOS Calendar's month).
 */
describe('calendar-grid.css · tall days', () => {
  const css = readFileSync(resolve(__dirname, 'calendar-grid.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  const TALL =
    ".ui-calendar-grid[data-day-layout='tall'] > button[uiday], .ui-calendar-grid[data-day-layout='tall'] > span[uiday]";
  const LARGE =
    ".ui-calendar-grid[data-size='large'] > button[uiday], .ui-calendar-grid[data-size='large'] > span[uiday]";

  it('draws the date at the regular control size', () => {
    expect(css).toContain(
      ".ui-calendar-grid[data-day-layout='tall'] { --ui-date-badge-size: var(--control-size-regular); }",
    );
  });

  it('gives every day the same tall cell, the date at its top', () => {
    expect(css).toContain(
      `${TALL} { aspect-ratio: auto; block-size: calc(var(--sys-space-unit) * 18); flex-direction: column; justify-content: flex-start; gap: calc(var(--sys-space-unit) / 2); }`,
    );
  });

  it('comes after the size rules, which it ties in specificity', () => {
    expect(css.indexOf(`${TALL} {`)).toBeGreaterThan(css.indexOf(`${LARGE} {`));
    expect(
      css.indexOf(".ui-calendar-grid[data-day-layout='tall'] {"),
    ).toBeGreaterThan(css.indexOf(".ui-calendar-grid[data-size='large'] {"));
  });
});
