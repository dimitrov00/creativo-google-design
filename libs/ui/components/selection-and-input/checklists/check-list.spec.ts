import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UiCheckList, type UiCheckOption } from './check-list';

/*
 * The check list: a head row that stands for every option — checked, mixed
 * or empty — and one row per option; data in, the chosen ids out in the
 * options' order.
 */

@Component({
  imports: [UiCheckList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-check-list
      [uiOptions]="options()"
      [uiSelectedIds]="selected()"
      [uiDisabled]="disabled()"
      [uiInvalid]="invalid()"
      [uiSummary]="summary()"
      [uiAllLabel]="allLabel()"
      (uiToggled)="changes.push($event)"
      uiLabel="Shops"
      uiAllTestId="all"
      (uiSelectedIdsChange)="picks.push($event); selected.set($event)"
    />
  `,
})
class Host {
  readonly allLabel = signal<string | null>('All shops');
  readonly changes: string[] = [];
  readonly options = signal<readonly UiCheckOption[]>([
    { id: 'a', label: 'Center', testId: 'a', avatarSrc: null },
    { id: 'b', label: 'Mladost', testId: 'b', detail: 'bul. 1' },
    { id: 'c', label: 'Old Town', testId: 'c' },
  ]);
  readonly selected = signal<readonly string[]>([]);
  readonly disabled = signal(false);
  readonly invalid = signal(false);
  readonly summary = signal<string | null>(null);
  readonly picks: (readonly string[])[] = [];
}

describe('ui-check-list', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  const row = (id: string) =>
    host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  const checked = (id: string) => row(id)?.getAttribute('aria-checked');
  const mark = (id: string) =>
    row(id)?.querySelector('.ui-check-list__mark')?.getAttribute('data-state');
  const tap = (id: string) => {
    row(id)?.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  it('omits a redundant bulk action with one option and keeps the individual action', () => {
    const page = fixture.componentInstance;
    page.options.set(page.options().slice(0, 1));
    fixture.detectChanges();
    expect(row('all')).toBeNull();
    expect(host.querySelectorAll('[role="checkbox"]')).toHaveLength(1);
    tap('a');
    expect(page.changes).toEqual(['a']);
    expect(page.selected()).toEqual(['a']);
  });

  it('offers independent choices without a bulk action and protects locked options', () => {
    const page = fixture.componentInstance;
    page.allLabel.set(null);
    fixture.detectChanges();
    expect(row('all')).toBeNull();
    expect(host.querySelector('.ui-check-list__branch')).toBeNull();
    page.allLabel.set('All shops');
    page.options.set([
      {
        id: 'a',
        label: 'Center',
        disabled: true,
        description: 'Scheduled hours',
        testId: 'a',
      },
      { id: 'b', label: 'Mladost', testId: 'b' },
    ]);
    page.selected.set(['a']);
    fixture.detectChanges();
    expect(row('all')).toBeNull();
    expect(row('a')?.disabled).toBe(true);
    expect(row('a')?.textContent).toContain('Scheduled hours');
    tap('a');
    tap('b');
    expect(page.changes).toEqual(['b']);
    expect(page.selected()).toEqual(['a', 'b']);
  });

  it('pairs people with a decorative avatar and leaves plain choices alone', () => {
    expect(
      row('a')?.querySelector('ui-avatar')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(row('b')?.querySelector('ui-avatar')).toBeNull();
    tap('a');
    expect(checked('a')).toBe('true');
  });

  it('is a named group of checkboxes: the head, then one per option with its detail', () => {
    const group = host.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('Shops');
    expect(
      Array.from(host.querySelectorAll('[role="checkbox"]'), (each) =>
        each.querySelector('.ui-check-list__label')?.textContent?.trim(),
      ),
    ).toEqual(['All shops', 'Center', 'Mladost', 'Old Town']);
    expect(
      row('b')?.querySelector('.ui-check-list__detail')?.textContent?.trim(),
    ).toBe('bul. 1');
    expect(checked('all')).toBe('false');
  });

  it('shows the head mixed while some are chosen and checked once all are, reporting ids in list order', () => {
    tap('c');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['c']);
    expect(checked('all')).toBe('mixed');
    expect(mark('all')).toBe('MIXED');
    expect(mark('c')).toBe('ON');

    tap('a');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['a', 'c']);

    tap('b');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['a', 'b', 'c']);
    expect(checked('all')).toBe('true');
    expect(mark('all')).toBe('ON');

    tap('a');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['b', 'c']);
    expect(checked('a')).toBe('false');
  });

  it('chooses everything from the head, and clears everything when everything is chosen', () => {
    tap('b');
    tap('all');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['a', 'b', 'c']);

    tap('all');
    expect(fixture.componentInstance.picks.at(-1)).toEqual([]);
    expect(checked('all')).toBe('false');
    expect(['a', 'b', 'c'].map(checked)).toEqual(['false', 'false', 'false']);
  });

  it('ignores a chosen id no option holds', () => {
    fixture.componentInstance.selected.set(['a', 'gone']);
    fixture.detectChanges();
    expect(checked('all')).toBe('mixed');
    tap('b');
    expect(fixture.componentInstance.picks.at(-1)).toEqual(['a', 'b']);
  });

  it('prints a summary on the head, marks itself invalid, and answers nothing while disabled', () => {
    fixture.componentInstance.summary.set('1 of 3');
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    expect(row('all')?.textContent).toContain('1 of 3');
    expect(
      host.querySelector('ui-check-list')?.hasAttribute('data-invalid'),
    ).toBe(true);

    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    tap('a');
    tap('all');
    expect(fixture.componentInstance.picks).toEqual([]);
  });

  /*
   * INVALID IS SAID, NOT ONLY PAINTED (2026-12-01). `data-invalid` on the
   * host is the red rings' hook and means nothing to assistive tech; every
   * box carries `aria-invalid` from the same input, and drops it with it.
   */
  it('says invalid on every box while it is, from the one input, and nothing once it is not', () => {
    const boxes = () =>
      Array.from(host.querySelectorAll('[role="checkbox"]'), (each) =>
        each.getAttribute('aria-invalid'),
      );
    expect(boxes()).toEqual([null, null, null, null]);

    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    expect(
      host.querySelector('ui-check-list')?.hasAttribute('data-invalid'),
    ).toBe(true);
    expect(boxes()).toEqual(['true', 'true', 'true', 'true']);

    fixture.componentInstance.invalid.set(false);
    fixture.detectChanges();
    expect(boxes()).toEqual([null, null, null, null]);
  });
});

/*
 * THE EMPTY RING, READ FROM THE STYLESHEET (2026-12-01). The ring is all
 * there is of an unchecked box, so it owes 3:1 on the card: the tertiary
 * ink it was drawn in reads 2.66:1 (light) and 2.91 (dark) on the grouped
 * fill, the secondary 5.36 and 4.62.
 */
describe('check-list.css', () => {
  let css = '';
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`check-list.css has no «${selector}» rule`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  beforeEach(() => {
    css = readFileSync(resolve(__dirname, 'check-list.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
  });

  it('draws the empty ring in the secondary ink, never the tertiary', () => {
    expect(rule('.ui-check-list__mark')).toContain(
      'box-shadow: inset 0 0 0 1.5px var(--sys-color-secondary-label);',
    );
    expect(css).not.toContain('--sys-color-tertiary-label');
  });
});
