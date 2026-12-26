import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { localDate } from '@creativo/domains/contracts/testing';
import { UiMonthPicker } from './month-picker';

@Component({
  imports: [UiMonthPicker],
  template: `
    <ui-month-picker
      [uiSelected]="selected()"
      [uiSelectedDays]="many()"
      [uiEnabledDays]="allowed()"
      [uiSelectionLimit]="2"
      (uiMonthChanged)="browsed.push($event)"
      [uiToday]="today()"
      uiLocale="bg"
      [uiRelatives]="relatives"
      [uiMarked]="marked()"
      [uiMarkedLabel]="markedLabel()"
      [uiMin]="min()"
      [uiOpensOn]="opensOn()"
      (uiPicked)="picked.push($event)"
    />
  `,
})
class Host {
  readonly many = signal<readonly LocalDate[] | null>(null);
  readonly allowed = signal<readonly LocalDate[] | null>(null);
  browsed: LocalDate[] = [];
  readonly selected = signal<LocalDate | null>(localDate('2026-08-26'));
  readonly today = signal<LocalDate | null>(localDate('2026-08-24'));
  readonly marked = signal<readonly LocalDate[]>([]);
  readonly markedLabel = signal<string | null>(null);
  readonly min = signal<LocalDate | null>(null);
  readonly opensOn = signal<LocalDate | null>(null);
  readonly relatives = [
    { offset: 0, label: 'Днес' },
    { offset: 1, label: 'Утре' },
  ];
  picked: LocalDate[] = [];
}

async function render() {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

const day = (host: HTMLElement, key: string) =>
  host.querySelector<HTMLElement>(`[data-testid="ui-month-day-${key}"]`);

describe('UiMonthPicker', () => {
  it('keeps multiple dates on different months, skips closed months and allows removal at the limit', async () => {
    const { fixture, host } = await render();
    const [august, october, extra] = [
      localDate('2026-08-26'),
      localDate('2026-10-07'),
      localDate('2026-10-08'),
    ] as const;
    const state = fixture.componentInstance;
    state.allowed.set([august, october, extra]);
    state.many.set([august, october]);
    fixture.detectChanges();
    expect(day(host, august)?.getAttribute('aria-pressed')).toBe('true');
    expect(day(host, '2026-08-27')?.hasAttribute('disabled')).toBe(true);
    const step = (direction: string) =>
      host.querySelector<HTMLButtonElement>(
        '[data-testid="ui-month-' + direction + '"]',
      );
    expect(step('prev')?.disabled).toBe(true);
    step('next')?.click();
    fixture.detectChanges();
    expect(state.browsed).toEqual(['2026-10-01']);
    expect(step('next')?.disabled).toBe(true);
    expect(day(host, october)?.getAttribute('aria-pressed')).toBe('true');
    expect(day(host, extra)?.hasAttribute('disabled')).toBe(true);
    day(host, october)?.click();
    expect(state.picked).toEqual([october]);
    state.many.set([august]);
    fixture.detectChanges();
    expect(day(host, extra)?.hasAttribute('disabled')).toBe(false);
    step('prev')?.click();
    fixture.detectChanges();
    expect(day(host, august)?.getAttribute('aria-pressed')).toBe('true');
  });
  /*
   * The bug this component exists to stop being fixed twice: BOTH
   * hand-rolled pickers rendered bare numerals, so neither highlighted the
   * selected day or today. Somebody found that, fixed it, and found it again
   * in the other file.
   */
  it('marks the selected day and today, and keeps them separable', async () => {
    const { host } = await render();

    const selected = day(host, '2026-08-26');
    expect(
      selected?.querySelector('ui-date-badge')?.getAttribute('data-state'),
    ).toBe('selected');

    const today = day(host, '2026-08-24');
    // `uiToday` is its own flag rather than a state, so a selected today
    // still says it is today.
    expect(
      today?.querySelector('ui-date-badge')?.hasAttribute('data-today'),
    ).toBe(true);
  });

  /*
   * The same two facts for a reader, in the two attributes made for them:
   * the CHOSEN day is a pressed button, TODAY is the current date. It used
   * to be the chosen day that wore `aria-current="date"`, and today said
   * nothing at all.
   */
  it('says the chosen day is pressed and today is the current date — two facts, two attributes', async () => {
    const { fixture, host } = await render();

    const selected = day(host, '2026-08-26');
    expect(selected?.getAttribute('aria-pressed')).toBe('true');
    expect(selected?.hasAttribute('aria-current')).toBe(false);

    const today = day(host, '2026-08-24');
    expect(today?.getAttribute('aria-current')).toBe('date');
    expect(today?.hasAttribute('aria-pressed')).toBe(false);

    // One of each in the month, and a plain day is a plain button: it
    // never announces as an unpressed toggle.
    expect(host.querySelectorAll('button[uiday][aria-pressed]')).toHaveLength(
      1,
    );
    expect(host.querySelectorAll('button[uiday][aria-current]')).toHaveLength(
      1,
    );

    // A chosen today wears both.
    fixture.componentInstance.selected.set(localDate('2026-08-24'));
    fixture.detectChanges();
    expect(today?.getAttribute('aria-pressed')).toBe('true');
    expect(today?.getAttribute('aria-current')).toBe('date');
  });

  /* A day's only words on screen are its number, and «16» names no day. */
  it('names each day in full, in the picker’s locale, the number it prints included', async () => {
    const { host } = await render();

    // 26 Aug 2026 is a Wednesday, 1 Aug a Saturday.
    expect(day(host, '2026-08-26')?.getAttribute('aria-label')).toBe(
      'сряда, 26 август',
    );
    expect(day(host, '2026-08-01')?.getAttribute('aria-label')).toBe(
      'събота, 1 август',
    );
    for (const cell of host.querySelectorAll<HTMLElement>(
      '[data-testid^="ui-month-day-"]',
    )) {
      // WCAG 2.5.3: the words printed are part of the name.
      expect(cell.getAttribute('aria-label')).toContain(
        cell.textContent?.trim(),
      );
    }
  });

  it('says what a marked day’s dot means after its name, once it is given the words', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.marked.set([localDate('2026-08-27')]);
    fixture.detectChanges();
    // No words given: a marked day is named like every other.
    expect(day(host, '2026-08-27')?.getAttribute('aria-label')).toBe(
      'четвъртък, 27 август',
    );

    fixture.componentInstance.markedLabel.set('Дни със записи');
    fixture.detectChanges();
    expect(day(host, '2026-08-27')?.getAttribute('aria-label')).toBe(
      'четвъртък, 27 август, Дни със записи',
    );
    expect(day(host, '2026-08-28')?.getAttribute('aria-label')).toBe(
      'петък, 28 август',
    );
  });

  it('announces the month it pages to: the title is a polite live region', async () => {
    const { host } = await render();
    const title = host.querySelector('.ui-month-picker__title');
    expect(title?.getAttribute('aria-live')).toBe('polite');
    expect(title?.getAttribute('aria-atomic')).toBe('true');
  });

  it('lays the month out Monday-first, with the right lead', async () => {
    const { host } = await render();

    const weekdays = [...host.querySelectorAll('[uiweekday]')].map((el) =>
      el.textContent?.trim(),
    );
    expect(weekdays.length).toBe(7);
    expect(weekdays[0]).toBe('пн');
    expect(weekdays[6]).toBe('нд');

    // 1 Aug 2026 is a Saturday, so the month opens with five blanks.
    const cells = [...host.querySelectorAll('ui-calendar-grid > *')].slice(7);
    const firstDay = cells.findIndex(
      (el) => el.getAttribute('data-testid') === 'ui-month-day-2026-08-01',
    );
    expect(firstDay).toBe(5);
    expect(day(host, '2026-08-31')).not.toBeNull();
    expect(day(host, '2026-09-01')).toBeNull();
  });

  /* Browsing is not choosing: paging must never move the selection. */
  it('pages the month without touching the selection', async () => {
    const { fixture, host } = await render();

    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();

    expect(day(host, '2026-09-15')).not.toBeNull();
    expect(day(host, '2026-08-26')).toBeNull();
    expect(fixture.componentInstance.picked).toEqual([]);
    expect(fixture.componentInstance.selected()).toBe('2026-08-26');
  });

  /* The head is a TITLE: the month in the locale's words, title-cased, and
     paging walks across a year boundary in both directions. */
  it('titles the month, and pages it across a year', async () => {
    const { fixture, host } = await render();
    const title = () =>
      host.querySelector('.ui-month-picker__title')?.textContent?.trim();
    fixture.componentInstance.selected.set(localDate('2026-12-10'));
    fixture.detectChanges();
    expect(title()).toBe('Декември 2026 г.');

    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();
    expect(title()).toBe('Януари 2027 г.');
    expect(day(host, '2027-01-01')).not.toBeNull();

    host.querySelector<HTMLElement>('[data-testid="ui-month-prev"]')?.click();
    host.querySelector<HTMLElement>('[data-testid="ui-month-prev"]')?.click();
    fixture.detectChanges();
    expect(title()).toBe('Ноември 2026 г.');
    expect(day(host, '2026-11-30')).not.toBeNull();
  });

  /*
   * ⚠ A paged month must SURVIVE an unrelated recompute. The browsed month
   * is a `linkedSignal` carrying `previous` forward for exactly this: source
   * equality is not what re-derivation keys on, so without it the grid
   * snapped back to the selection whenever anything else changed.
   */
  it('keeps the browsed month when something unrelated changes', async () => {
    const { fixture, host } = await render();

    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();
    expect(day(host, '2026-09-15')).not.toBeNull();

    fixture.componentInstance.today.set(localDate('2026-08-25'));
    fixture.detectChanges();

    expect(day(host, '2026-09-15')).not.toBeNull();
  });

  it('lands back on the selection when the selection moves', async () => {
    const { fixture, host } = await render();

    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();
    fixture.componentInstance.selected.set(localDate('2026-11-04'));
    fixture.detectChanges();

    expect(day(host, '2026-11-04')?.getAttribute('aria-pressed')).toBe('true');
  });

  /* Pass D (W2-U): no day chosen yet is `null` (the day pill's former
     `''` "none") — the head reads empty, no cell is drawn and the steps
     page nothing, exactly as the empty key drew before. */
  it('draws no month while there is no selection', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.selected.set(null);
    fixture.detectChanges();

    expect(
      host.querySelector('.ui-month-picker__title')?.textContent?.trim(),
    ).toBe('');
    expect(
      host.querySelectorAll('[data-testid^="ui-month-day-"]'),
    ).toHaveLength(0);
    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();
    expect(
      host.querySelectorAll('[data-testid^="ui-month-day-"]'),
    ).toHaveLength(0);
  });

  it('opens on the month it is told while nothing is chosen, with no day read as chosen — and a choice wins', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.selected.set(null);
    fixture.componentInstance.opensOn.set(localDate('2026-12-01'));
    fixture.detectChanges();

    expect(
      host.querySelector('.ui-month-picker__title')?.textContent?.trim(),
    ).toBe('Декември 2026 г.');
    expect(day(host, '2026-12-01')).not.toBeNull();
    expect(host.querySelector('button[uiday][aria-pressed="true"]')).toBeNull();
    // Paging works from the month it opened on.
    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    fixture.detectChanges();
    expect(day(host, '2027-01-15')).not.toBeNull();

    // A choice lands the grid on its own month.
    fixture.componentInstance.selected.set(localDate('2026-08-26'));
    fixture.detectChanges();
    expect(day(host, '2026-08-26')?.getAttribute('aria-pressed')).toBe('true');
    expect(day(host, '2026-12-01')).toBeNull();
  });

  it('emits the day a cell names', async () => {
    const { fixture, host } = await render();

    day(host, '2026-08-30')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.picked).toEqual(['2026-08-30']);
  });

  /* Resolved against `uiToday`, so a shortcut cannot drift from the shop's
     own today the way a locally-computed date could. */
  it('resolves relative shortcuts against today, not the device clock', async () => {
    const { fixture, host } = await render();

    host
      .querySelector<HTMLElement>('[data-testid="ui-month-relative-1"]')
      ?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.picked).toEqual(['2026-08-25']);
  });

  /* DEP-3 (ui-residue-cleanup): with no `uiToday` there is nothing to
     resolve a shortcut against, and this lib never reads a device clock —
     the chip is drawn as before and does nothing. */
  it('leaves a shortcut inert while there is no today to resolve it against', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.today.set(null);
    fixture.detectChanges();

    const chip = host.querySelector<HTMLElement>(
      '[data-testid="ui-month-relative-0"]',
    );
    expect(chip).not.toBeNull();
    chip?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.picked).toEqual([]);
  });

  it('offers no shortcuts unless a consumer asks', async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.relatives.length = 0;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.ui-month-picker__relatives')).toBeNull();
  });

  /* A series' days on the calendar that picks where it ends (2026-09-24):
     the badge's event dot, and nothing before the start answers. */
  it('dots the marked days, and holds back the ones before the minimum', async () => {
    const { fixture, host } = await render();
    fixture.componentInstance.marked.set([
      localDate('2026-08-20'),
      localDate('2026-08-27'),
    ]);
    fixture.componentInstance.min.set(localDate('2026-08-20'));
    fixture.detectChanges();

    const marked = day(host, '2026-08-27');
    expect(marked?.hasAttribute('data-marked')).toBe(true);
    expect(marked?.querySelector('.ui-date-badge__marker')).not.toBeNull();
    expect(
      day(host, '2026-08-28')?.querySelector('.ui-date-badge__marker'),
    ).toBeNull();

    const early = day(host, '2026-08-19') as HTMLButtonElement | null;
    expect(early?.disabled).toBe(true);
    expect(
      early?.querySelector('ui-date-badge')?.getAttribute('data-state'),
    ).toBe('unavailable');
    early?.click();
    day(host, '2026-08-20')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['2026-08-20']);
  });
});

/*
 * ── THE KEYBOARD ─────────────────────────────────────────────────────
 * The month is one tab stop and the arrows walk it — `ui-calendar-grid`'s
 * model. What is the picker's own is the CALENDAR: a step past the days on
 * screen pages the month and lands on the day it works out, never before
 * `uiMin`, and never touching the selection.
 */
describe('UiMonthPicker · the keyboard', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  /** Draws, then lets the grid hear what the draw changed. */
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    ({ fixture, host } = await render());
    await settle();
  });

  const stops = (): (string | null)[] =>
    [...host.querySelectorAll('button[uiday][tabindex="0"]')].map((el) =>
      el.getAttribute('data-day-key'),
    );
  const focused = (): string | null =>
    document.activeElement?.getAttribute('data-day-key') ?? null;
  const title = (): string | undefined =>
    host.querySelector('.ui-month-picker__title')?.textContent?.trim();

  async function press(
    key: string,
    init: KeyboardEventInit = {},
  ): Promise<void> {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
    await settle();
  }

  it('is one tab stop: the chosen day, else today, else the first day that answers', async () => {
    expect(stops()).toEqual(['2026-08-26']);

    // Paged to a month that holds neither: its first day.
    host.querySelector<HTMLElement>('[data-testid="ui-month-next"]')?.click();
    await settle();
    expect(stops()).toEqual(['2026-09-01']);

    // Back in August with nothing chosen: today.
    host.querySelector<HTMLElement>('[data-testid="ui-month-prev"]')?.click();
    fixture.componentInstance.selected.set(null);
    fixture.componentInstance.opensOn.set(localDate('2026-08-01'));
    await settle();
    expect(stops()).toEqual(['2026-08-24']);

    // Today held back by the floor: the first day that answers.
    fixture.componentInstance.min.set(localDate('2026-08-27'));
    await settle();
    expect(stops()).toEqual(['2026-08-27']);
  });

  it('walks the days with the arrows, and the ends of a week with Home and End', async () => {
    day(host, '2026-08-26')?.focus();
    await press('ArrowRight');
    expect(focused()).toBe('2026-08-27');
    await press('ArrowDown');
    // The 27th is a Thursday, and August closes on Monday the 31st: a week
    // down is September.
    expect(focused()).toBe('2026-09-03');
    expect(title()).toBe('Септември 2026 г.');
    await press('ArrowUp');
    expect(focused()).toBe('2026-08-27');
    expect(title()).toBe('Август 2026 г.');

    await press('Home');
    expect(focused()).toBe('2026-08-24');
    await press('End');
    expect(focused()).toBe('2026-08-30');
    // The keyboard's day is the month's one tab stop.
    expect(stops()).toEqual(['2026-08-30']);
  });

  it('crosses the month’s edge a day at a time, paging as it goes', async () => {
    day(host, '2026-08-31')?.focus();
    await press('ArrowRight');
    expect(focused()).toBe('2026-09-01');
    expect(title()).toBe('Септември 2026 г.');
    expect(stops()).toEqual(['2026-09-01']);

    await press('ArrowLeft');
    expect(focused()).toBe('2026-08-31');
    expect(title()).toBe('Август 2026 г.');
  });

  it('keeps Home and End inside the week row the month draws', async () => {
    // 1 Aug 2026 is a Saturday: its row holds the 1st and the 2nd alone.
    day(host, '2026-08-02')?.focus();
    await press('Home');
    expect(focused()).toBe('2026-08-01');
    await press('Home');
    expect(focused()).toBe('2026-08-01');
    expect(title()).toBe('Август 2026 г.');
  });

  it('pages a month with PageUp and PageDown and a year with Shift, on the same day number', async () => {
    day(host, '2026-08-31')?.focus();
    await press('PageDown');
    // September has no 31st.
    expect(focused()).toBe('2026-09-30');
    expect(title()).toBe('Септември 2026 г.');
    await press('PageUp');
    expect(focused()).toBe('2026-08-30');
    await press('PageUp');
    expect(focused()).toBe('2026-07-30');

    await press('PageDown', { shiftKey: true });
    expect(focused()).toBe('2027-07-30');
    expect(title()).toBe('Юли 2027 г.');
    await press('PageUp', { shiftKey: true });
    expect(focused()).toBe('2026-07-30');
  });

  it('mirrors Left and Right under dir="rtl", across the month’s edge too', async () => {
    // Stated on the grid, where jsdom can see it: a browser derives the
    // direction from an ancestor's `dir`, jsdom's computed style does not.
    host.setAttribute('dir', 'rtl');
    const grid = host.querySelector<HTMLElement>('ui-calendar-grid');
    grid?.style.setProperty('direction', 'rtl');

    day(host, '2026-08-31')?.focus();
    await press('ArrowLeft');
    expect(focused()).toBe('2026-09-01');
    await press('ArrowRight');
    expect(focused()).toBe('2026-08-31');
  });

  /* An end cannot come before its start: the keyboard never lands there. */
  it('never lands before the floor: a step that would is held on it', async () => {
    fixture.componentInstance.min.set(localDate('2026-08-20'));
    await settle();

    // A week up from the 26th is the 19th, before the floor.
    day(host, '2026-08-26')?.focus();
    await press('ArrowUp');
    expect(focused()).toBe('2026-08-20');
    // On the floor, a step back goes nowhere.
    await press('ArrowLeft');
    expect(focused()).toBe('2026-08-20');
    await press('PageUp');
    expect(focused()).toBe('2026-08-20');
    expect(title()).toBe('Август 2026 г.');
    // Home stops at the first day of the week that answers (the 20th is a
    // Thursday; Monday to Wednesday are held back).
    await press('ArrowRight');
    await press('Home');
    expect(focused()).toBe('2026-08-20');

    // From the month after, a page back comes home to the floor's month.
    await press('PageDown');
    expect(focused()).toBe('2026-09-20');
    await press('ArrowLeft');
    await press('PageUp');
    expect(focused()).toBe('2026-08-20');
    expect(title()).toBe('Август 2026 г.');
  });

  /* Browsing is not choosing: the arrows only look. */
  it('moves the keyboard and the month, never the selection — Return and Space choose', async () => {
    day(host, '2026-08-31')?.focus();
    await press('ArrowRight');
    await press('PageDown');
    await press('ArrowDown');
    expect(focused()).toBe('2026-10-08');
    expect(fixture.componentInstance.picked).toEqual([]);
    expect(fixture.componentInstance.selected()).toBe('2026-08-26');
    expect(host.querySelector('button[uiday][aria-pressed="true"]')).toBeNull();

    // The button's own activation — what Return and Space come down to.
    (document.activeElement as HTMLElement).click();
    expect(fixture.componentInstance.picked).toEqual(['2026-10-08']);
  });

  /*
   * The two steps show the small 36 and answer 44 (button.css), a compact
   * gap apart. Each target reaches one space unit past the paint and the
   * gap is two, so they meet and never overlap — read from the tokens.
   */
  it('seats the two steps’ 44 targets side by side without an overlap', () => {
    const steps = host.querySelectorAll<HTMLElement>(
      '[data-testid="ui-month-prev"], [data-testid="ui-month-next"]',
    );
    expect(steps).toHaveLength(2);
    for (const step of steps) {
      expect(step.getAttribute('data-control-size')).toBe('small');
      expect(step.hasAttribute('data-icon-only')).toBe(true);
    }
    expect(steps[0]?.parentElement?.getAttribute('data-spacing')).toBe(
      'compact',
    );

    const tokens = readFileSync(
      resolve(__dirname, '../../../../support/tokens/tokens.css'),
      'utf8',
    ).split('\n');
    /** A size token's value, in space units (`calc(var(--sys-space-unit) * n)`). */
    const units = (name: string): number => {
      const line = tokens.find((row) => row.trim().startsWith(`${name}:`));
      const match = /calc\(var\(--sys-space-unit\) \* (\d+)\)/.exec(line ?? '');
      if (!match) throw new Error(`${name} is not a multiple of the unit`);
      return Number(match[1]);
    };
    const slop =
      (units('--control-size-regular') - units('--control-size-small')) / 2;
    expect(slop * 2).toBeLessThanOrEqual(units('--sys-space-compact'));
  });
});
