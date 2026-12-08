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
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`list-group.css has no «${selector}» rule`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  beforeEach(() => {
    css = readFileSync(resolve(__dirname, 'list-group.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
  });

  it('paints a focused row above the row after it, so the next segment cannot cover its ring', () => {
    expect(rule('.ui-list-group .ui-list-row:focus-visible')).toContain(
      'z-index: 1;',
    );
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

  it('a selected row on a popover lays the wash over the glass, in both forms', () => {
    const wrapped =
      '[data-popover-surface] .ui-list-group > :not(.ui-list-row) > .ui-list-row[data-selected]';
    const body = rule(wrapped);
    expect(body).toContain(
      'var(--sys-color-accent) var(--sys-alpha-segment-selected)',
    );
    expect(body).toContain('var(--sys-color-fill)');
    expect(body).not.toContain('--sys-color-surface-secondary');
    // The bare row shares the rule: its selector comes just before.
    expect(css).toContain(
      `[data-popover-surface] .ui-list-group > .ui-list-row[data-selected], ${wrapped} {`,
    );
  });
});
