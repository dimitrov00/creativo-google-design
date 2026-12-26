import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { localDate } from '@creativo/domains/contracts/testing';
import { formatDayPill, formatDayPillRange } from '@creativo/ui/wall-clock';
import { UiDatePill } from './date-pill';

describe('UiDatePill', () => {
  let fixture: ComponentFixture<UiDatePill>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UiDatePill],
    }).compileComponents();
    fixture = TestBed.createComponent(UiDatePill);
    fixture.componentRef.setInput('uiSelected', '2026-09-09');
    fixture.componentRef.setInput('uiLocale', 'bg');
    fixture.detectChanges();
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const trigger = () =>
    host().querySelector<HTMLButtonElement>('[data-testid="ui-date-pill"]');

  it("names the day the one way: the locale's own compact date, weekday first", () => {
    expect(formatDayPill(localDate('2026-09-09'), 'bg')).toBe('ср, 9.09');
    expect(formatDayPill(localDate('2026-09-09'), 'en')).toBe('Wed, Sep 9');
    expect(trigger()?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      'ср, 9.09',
    );
  });

  it('names a period in the same numeric grammar, the shared month said once', () => {
    // Inside one month the month is written once, on the side the locale
    // puts it (2026-09-23): «21 – 27.09» in Bulgarian, «Sep 21 – 27» in
    // English — the long-month range («21 – 27 Септември») pushed the
    // toolbar's cluster off a 390px bar.
    expect(
      formatDayPillRange(
        localDate('2026-09-21'),
        localDate('2026-09-27'),
        'bg',
      ),
    ).toBe('21 – 27.09');
    expect(
      formatDayPillRange(
        localDate('2026-09-21'),
        localDate('2026-09-27'),
        'en',
      ),
    ).toBe('Sep 21 – 27');
    // Across a month both dates carry theirs, in Intl's own range form —
    // which sets the dash in thin spaces in English; the words are what is
    // pinned, not the whitespace.
    const plain = (text: string) => text.replace(/\s/g, ' ');
    expect(
      plain(
        formatDayPillRange(
          localDate('2026-09-30'),
          localDate('2026-10-02'),
          'bg',
        ),
      ),
    ).toBe('30.09 – 2.10');
    expect(
      plain(
        formatDayPillRange(
          localDate('2026-09-30'),
          localDate('2026-10-02'),
          'en',
        ),
      ),
    ).toBe('Sep 30 – Oct 2');
    // Across a year the years come along — the one time they are news.
    expect(
      plain(
        formatDayPillRange(
          localDate('2026-12-28'),
          localDate('2027-01-03'),
          'en',
        ),
      ),
    ).toBe('Dec 28, 2026 – Jan 3, 2027');
  });

  it('opens the month on press and closes it on a pick, reporting both', () => {
    const presented: boolean[] = [];
    const picked: string[] = [];
    fixture.componentInstance.uiPresented.subscribe((v) => presented.push(v));
    fixture.componentInstance.uiPicked.subscribe((d) => picked.push(d));
    expect(
      host().querySelector('[data-testid="ui-date-pill-calendar"]'),
    ).toBeNull();
    trigger()?.click();
    fixture.detectChanges();
    expect(
      host().querySelector('[data-testid="ui-date-pill-calendar"]'),
    ).not.toBeNull();
    // The month's own cells are the DS's to test; the contract here is the
    // pill's: a pick closes it and names the day.
    (
      fixture.componentInstance as unknown as { pick: (d: string) => void }
    ).pick('2026-09-12');
    fixture.detectChanges();
    expect(picked).toEqual(['2026-09-12']);
    expect(presented).toEqual([true, false]);
    expect(
      host().querySelector('[data-testid="ui-date-pill-calendar"]'),
    ).toBeNull();
  });

  it('draws no foot under the month unless asked: no legend, and no «no day» answer for a date that is always set', () => {
    fixture.componentRef.setInput('uiMarked', ['2026-09-12']);
    trigger()?.click();
    fixture.detectChanges();
    expect(host().querySelector('.ui-date-pill__footer')).toBeNull();

    fixture.componentRef.setInput('uiMarkedLabel', 'Дни със записи');
    fixture.componentRef.setInput('uiClearLabel', 'Без дата');
    fixture.detectChanges();
    expect(
      host().querySelector('[data-testid="ui-date-pill-legend"]')?.textContent,
    ).toContain('Дни със записи');
    expect(
      host().querySelector('[data-testid="ui-date-pill-clear"]')?.textContent,
    ).toContain('Без дата');
  });

  /*
   * A DAY IS 44 WHERE THE WINDOW ALLOWS. The popover was a round 20rem,
   * which left each of the seven days 38.6 across; its width is now said
   * as what a month of 44s needs. Read from the stylesheet (jsdom lays
   * nothing out) and worked out from the tokens it names.
   */
  it('sizes the popover so that a day is a 44 target', () => {
    const fold = (path: string): string =>
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the DS's own stylesheets.
      readFileSync(resolve(__dirname, path), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .replace(/\(\s/g, '(')
        .replace(/\s\)/g, ')');
    const css = fold('date-pill.css');
    // Said through the menu's own knob, on the pill's own part.
    expect(css).toContain(
      '.ui-date-pill__menu { display: flex; --ui-menu-min-width: calc(7 * var(--control-size-regular) + 6 * var(--sys-space-tight) + 2 * var(--sys-space-compact) + 2 * var(--sys-space-tight) + 2px); }',
    );
    expect(host().querySelector(':scope > ui-menu')?.className).toContain(
      'ui-date-pill__menu',
    );
    // The sheet names no other element: the menu, the glyph and the
    // month's grid style themselves.
    expect(css).not.toMatch(/\.ui-(?!date-pill)[a-z]/);
    expect(css).not.toContain('ui-calendar-grid');

    // What stands round the grid, each read where it is written: this
    // month's own padding, the surface's padding and its hairline.
    expect(css).toMatch(
      /\.ui-date-pill__calendar \{ padding: var\(--sys-space-compact\);/,
    );
    const menu = fold('../../../../patterns/src/lib/menu/menu.css');
    expect(menu).toContain('padding: var(--sys-space-tight);');
    expect(menu).toContain('border: 1px solid var(--sys-color-separator);');
    // …and the grid's own cap is the same seven 44s and six gaps.
    expect(
      fold('../../../../patterns/src/lib/calendar-grid/calendar-grid.css'),
    ).toContain(
      'max-inline-size: calc(7 * var(--control-size-regular) + 6 * var(--sys-space-tight));',
    );

    // In pixels at the regular density (unit 4): 44 × 7 + 4 × 6 = 332 of
    // grid, + 16 + 8 + 2 round it = 358, where 320 gave (320 − 26 − 24) / 7.
    const unit = 4;
    const width = 7 * 11 * unit + 6 * unit + 2 * 2 * unit + 2 * unit + 2;
    expect(width).toBe(358);
    expect((width - 26 - 6 * unit) / 7).toBe(44);
    expect((320 - 26 - 6 * unit) / 7).toBeCloseTo(38.57, 2);
  });

  /*
   * THE PILL'S MENU IS A FLEX BOX WHEREVER IT STANDS. A menu standing in a
   * list is the row there (a SwiftUI Menu in a List), but a date picker's
   * compact anchor is not a menu row: the pill keeps its menu a flex box,
   * so its trigger may shrink and the label clip (MAY SHRINK), with no
   * line-box strut under it. Said in the pill's own unlayered sheet, so it
   * wins over any layered rule of the menu's.
   */
  it('keeps its own menu a flex box, unlayered, wherever the pill stands', () => {
    const css = readFileSync(resolve(__dirname, 'date-pill.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).not.toContain('@layer');
    expect(css).toMatch(/\.ui-date-pill__menu \{ display: flex;/);
    expect(
      host().querySelector(':scope > ui-menu.ui-date-pill__menu'),
    ).not.toBeNull();
  });

  it('prints its placeholder in the secondary ink while it holds no day', () => {
    fixture.componentRef.setInput('uiSelected', null);
    fixture.componentRef.setInput('uiPlaceholder', 'Няма');
    fixture.detectChanges();
    expect(trigger()?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      'Няма',
    );
    expect(trigger()?.hasAttribute('data-empty')).toBe(true);
  });

  it('reads «label: day» when a row names the value beside it, and names its month after it', () => {
    fixture.componentRef.setInput('uiAccessibleLabel', 'Начална дата');
    fixture.detectChanges();
    expect(trigger()?.getAttribute('aria-label')).toBe(
      'Начална дата: ср, 9.09',
    );
  });

  it("takes an owner label over the day's own — the toolbar's week range", () => {
    fixture.componentRef.setInput('uiLabel', '7 – 13 септември');
    fixture.detectChanges();
    expect(trigger()?.textContent).toContain('7 – 13 септември');
  });

  /*
   * ── THE POPOVER IS A DIALOG (2026-10-06) ───────────────────────────
   * A month has no menuitems: announced as `role="menu"` it was an empty
   * menu to a reader (axe `aria-required-children`, critical, on every
   * run of the review's capture). The DS surface is asked for its dialog
   * form, named after the pill's own label.
   */
  const surface = () => host().querySelector<HTMLElement>('.ui-menu__surface');

  async function open(): Promise<void> {
    trigger()?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('presents the month as a non-modal dialog named for the day — never an empty menu', async () => {
    await open();
    expect(surface()?.getAttribute('role')).toBe('dialog');
    expect(surface()?.getAttribute('aria-modal')).toBe('false');
    expect(surface()?.getAttribute('aria-label')).toBe('ср, 9.09');
    expect(trigger()?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger()?.getAttribute('aria-expanded')).toBe('true');
    // Nothing in it claims to be a menu item: the days are the month's own buttons.
    expect(surface()?.querySelector('[role="menuitem"]')).toBeNull();
    expect(
      surface()?.querySelector('[data-testid="ui-date-pill-calendar"]'),
    ).not.toBeNull();
  });

  it('carries the accent on the chevron while open, and the ink at rest', async () => {
    const chevron = () =>
      trigger()?.querySelector<HTMLElement>(
        'ui-icon[data-name="field.expand"]',
      );
    expect(chevron()?.getAttribute('data-foreground-style')).toBeNull();
    await open();
    expect(chevron()?.getAttribute('data-foreground-style')).toBe('accent');
    // The label stays ink.
    expect(
      trigger()
        ?.querySelector('.ui-date-pill__label')
        ?.hasAttribute('data-foreground-style'),
    ).toBe(false);
  });

  it('takes focus as a container on open, and Escape closes it with focus back on the pill', async () => {
    await open();
    expect(document.activeElement).toBe(surface());
    surface()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.uiPresented()).toBe(false);
    expect(document.activeElement).toBe(trigger());
    expect(trigger()?.getAttribute('aria-expanded')).toBe('false');
  });
});
