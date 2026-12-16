import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiListGroup } from './list-group';
import { UiListRow } from '../list-row/list-row';

@Component({
  imports: [UiListGroup, UiListRow],
  template: `
    <ui-list-group data-testid="group">
      <a uiListRow href="#one" [uiInteractive]="true">One</a>
      <a uiListRow href="#two" [uiInteractive]="true">Two</a>
    </ui-list-group>
    <ul uiListGroup data-testid="semantic-group">
      <li uiListRow>Alpha</li>
      <li uiListRow>Beta</li>
    </ul>
  `,
})
class HostComponent {}

describe('UiListGroup', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('stamps the host class and projects rows as direct children', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="group"]',
    );
    expect(el.classList.contains('ui-list-group')).toBe(true);
    const rows = el.querySelectorAll(':scope > .ui-list-row');
    expect(rows.length).toBe(2);
  });

  it('attaches to semantic lists via ul[uiListGroup] with li rows', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="semantic-group"]',
    );
    expect(el.tagName).toBe('UL');
    expect(el.classList.contains('ui-list-group')).toBe(true);
    expect(el.querySelectorAll(':scope > li.ui-list-row').length).toBe(2);
  });
});

/*
 * A FOCUSED ROW'S RING IS WHOLE (2026-12-01), READ FROM THE STYLESHEET. The
 * ring (2 wide, 2 off the row) reaches over the 2 px seam into the row after
 * it, which painted over its lower stroke. The focused row steps above its
 * neighbours — inside the run's own stacking context, so it steps above
 * nothing else on the page.
 */
describe('list-group.css', () => {
  let css = '';
  let rowCss = '';
  const ruleIn = (sheet: string, name: string, selector: string): string => {
    const start = sheet.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`${name} has no «${selector}» rule`);
    return sheet.slice(
      sheet.indexOf('{', start) + 1,
      sheet.indexOf('}', start),
    );
  };
  const rule = (selector: string) => ruleIn(css, 'list-group.css', selector);
  const rowRule = (selector: string) =>
    ruleIn(rowCss, 'list-row.css', selector);
  const read = (file: string) =>
    readFileSync(resolve(__dirname, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');

  beforeEach(() => {
    css = read('list-group.css');
    rowCss = read('../list-row/list-row.css');
  });

  it('paints a focused row above the row after it, so the next segment cannot cover its ring', () => {
    // The row steps up where it stands in a list: its own context, no
    // rule of the group's over its children.
    expect(
      rowRule(".ui-list-row[data-ui-context='list']:focus-visible"),
    ).toContain('z-index: 1;');
    // The seam the ring crosses is the half unit this file sets.
    expect(rule('.ui-list-group')).toContain(
      'gap: calc(var(--sys-space-unit) / 2);',
    );
  });

  it('keeps that step inside the run: it is its own stacking context only while a row is focused', () => {
    expect(rule('.ui-list-group:has(.ui-list-row:focus-visible)')).toContain(
      'isolation: isolate;',
    );
    // At rest the run makes no stacking context of its own.
    expect(rule('.ui-list-group')).not.toContain('isolation');
  });

  it('writes the run’s outer corners for its rows, and resets them for a run inside', () => {
    const group = rule('.ui-list-group');
    expect(group).toContain('--ui-list-row-start-radius: initial;');
    expect(group).toContain('--ui-list-row-end-radius: initial;');
    expect(rule('.ui-list-group > :first-child')).toContain(
      '--ui-list-row-start-radius: var(--control-radius-prominent);',
    );
    expect(rule('.ui-list-group > :last-child')).toContain(
      '--ui-list-row-end-radius: var(--control-radius-prominent);',
    );
  });

  it('a selected row on a popover lays the wash over the glass: the segment’s own fill, which the menu’s context block sets', () => {
    const body = rowRule(
      ".ui-list-row[data-selected]:is( [data-row-background='segment'], [data-row-background='glass'] )",
    );
    expect(body).toContain(
      'var(--sys-color-accent) var(--sys-alpha-segment-selected), var(--ui-list-row-fill, var(--sys-color-surface-secondary))',
    );
    // No rule of the group's reaches into a popover's rows any more.
    expect(css).not.toContain('[data-popover-surface] .ui-list');
  });
});
