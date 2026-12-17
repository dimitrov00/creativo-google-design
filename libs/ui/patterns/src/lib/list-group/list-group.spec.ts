import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiContextStage } from '@creativo/ui/environment/testing';
import { UiListGroup, UiSectionFooter } from './list-group';
import {
  UI_POPOVER_SURFACE,
  provideUiPopoverSurface,
} from '../menu/popover-surface';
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
  let headerCss = '';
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
    ruleIn(rowCss, 'list-row.css + list-row.slots.css', selector);
  const read = (file: string) =>
    readFileSync(resolve(__dirname, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');

  beforeEach(() => {
    css = read('list-group.css');
    // The row's two sheets, read whole in its `styleUrls` order
    // (list-row.ts), so a rule moved across their seam moves no spec.
    rowCss = ['../list-row/list-row.css', '../list-row/list-row.slots.css']
      .map(read)
      .join(' ');
    headerCss = read('../section-header/section-header.css');
  });

  it('paints a focused row above the row after it, so the next segment cannot cover its ring', () => {
    // The row steps up where it stands in a list: its own context, no
    // rule of the group's over its children.
    const focused = rowRule(
      ".ui-list-row[data-ui-context='list']:focus-visible",
    );
    expect(focused).toContain('z-index: 1;');
    // A wrapped row is no flex item of the run (its cell is), so the step
    // holds only on a positioned row: a focusable static one (a held
    // shop's checkbox in its `li`) is made so while focused.
    expect(focused).toContain('position: relative;');
    // The seam the ring crosses is the half unit this file sets.
    expect(rule('.ui-list-group')).toContain(
      'gap: calc(var(--sys-space-unit) / 2);',
    );
  });

  it('keeps that step inside the run: it is its own stacking context only while something in it is focused', () => {
    // Whatever shows the ring — a row, or a control a row holds — and the
    // group names none of them.
    expect(rule('.ui-list-group:has(:focus-visible)')).toContain(
      'isolation: isolate;',
    );
    // At rest the run makes no stacking context of its own.
    expect(rule('.ui-list-group')).not.toContain('isolation');
  });

  it('writes the run’s outer corners for its rows, and resets them for a run inside', () => {
    const group = rule('.ui-list-group');
    expect(group).toContain('--ui-list-row-start-radius: initial;');
    expect(group).toContain('--ui-list-row-end-radius: initial;');
    // …and the pressed pair a caller may set on a row, so a run inside
    // that row presses round.
    expect(group).toContain('--ui-list-row-press-start-radius: initial;');
    expect(group).toContain('--ui-list-row-press-end-radius: initial;');
    expect(rule('.ui-list-group > :first-child')).toContain(
      '--ui-list-row-start-radius: var(--control-radius-prominent);',
    );
    expect(rule('.ui-list-group > :last-child')).toContain(
      '--ui-list-row-end-radius: var(--control-radius-prominent);',
    );
  });

  it('starts its own quiet channel: a run nested in a chosen, glass or disabled row never reads the ink made for that row', () => {
    // The channel a row writes for its quiet lines inherits; the run resets
    // it, as it resets the corners, and its own rows write their own.
    const group = rule('.ui-list-group');
    expect(group).toContain('--ui-quiet-ink: initial;');
    expect(group).toContain('--ui-quiet-ink-highlighted: initial;');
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

  /*
   * A WRAPPED ROW IS A CELL (2026-12-16) ≙ a List cell, whatever view the
   * ForEach yields. The group no longer flattens its non-row children to
   * `display: contents`: a wrapper (an `li` holding a menu's trigger, a
   * component's host, a swipe's wrapper) is a block the row inside fills,
   * so a swipe needs no box of its own back, and a word the group holds
   * keeps its padding (a picker's «no results»).
   */
  it('keeps a wrapper a box: no rule flattens it, and no rule names a row, a glyph or a portrait', () => {
    expect(css).not.toContain('display: contents');
    for (const reach of ['.ui-list-row', '.ui-avatar', '.ui-icon']) {
      expect(css).not.toContain(reach);
    }
  });

  it('paints nothing on the surface it stands on: the surface paints its own platter', () => {
    expect(css).not.toContain('[data-popover-surface]');
    expect(css).not.toContain('backdrop-filter');
  });

  /*
   * A SECTION'S FOOTER (≙ `Section { } footer: { Text(…) }`): the footnote
   * role in the secondary ink, no margin of its own — the stack that holds
   * the section spaces it — on its header's inset (review, 2026-12-16: a
   * SwiftUI Section sets its header and footer on one inset; the footer on
   * the rows' words stood 16 in from its flush header).
   */
  it('sets a section’s footer in the footnote role and the secondary ink, on its header’s inset', () => {
    const footer = rule('.ui-list-group__footer');
    expect(footer).toContain('margin: 0;');
    expect(footer).toContain(
      'padding-inline: var( --ui-section-footer-inset, var(--ui-section-header-inset, 0) );',
    );
    expect(footer).toContain('font: var(--sys-font-footnote);');
    expect(footer).toContain('color: var(--sys-color-secondary-label);');
    expect(footer).toContain('text-wrap: pretty;');
    // The header's inset is the same knob, with the same default: flush
    // with the group's outer edge, so the two start on one line.
    expect(
      ruleIn(
        headerCss,
        'section-header.css',
        ".ui-section-header[data-header-prominence='standard']",
      ),
    ).toContain('padding-inline: var(--ui-section-header-inset, 0);');
  });
});

@Component({
  imports: [UiListGroup, UiListRow, UiSectionFooter],
  template: `
    <ui-list-group data-testid="group">
      <li uiListRow>Мястото</li>
    </ui-list-group>
    <p uiSectionFooter data-testid="footer">Мястото се пази 15 минути.</p>
  `,
})
class FooterHost {}

describe('UiSectionFooter', () => {
  it('stamps the footer part on the element the caller writes it on, and leaves its words', async () => {
    await TestBed.configureTestingModule({
      imports: [FooterHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(FooterHost);
    fixture.detectChanges();
    const footer = fixture.nativeElement.querySelector(
      '[data-testid="footer"]',
    ) as HTMLElement;
    expect(footer.tagName).toBe('P');
    expect(footer.classList).toContain('ui-list-group__footer');
    expect(footer.textContent).toBe('Мястото се пази 15 минути.');
  });
});

/*
 * THE PLATTER IS THE SURFACE'S (2026-12-16). A run standing in a menu
 * registers with the floating surface it stands on (`UI_POPOVER_SURFACE`,
 * provided by `ui-menu` and `ui-search-field`), and the surface stamps its
 * own part and paints the platter in its own sheet. Registered while the
 * run lives; a run that does not stand in a menu never registers.
 */
describe('UiListGroup · UI_POPOVER_SURFACE', () => {
  @Component({
    selector: 'ui-test-surface',
    template: '<ng-content />',
    providers: [provideUiPopoverSurface()],
  })
  class TestSurface {
    readonly surface = inject(UI_POPOVER_SURFACE);
  }

  @Component({
    imports: [TestSurface, UiContextStage, UiListGroup],
    template: `
      <ui-test-surface>
        <ui-context-stage [uiContext]="context()">
          @if (shown()) {
            <ui-list-group>
              <li>Ана</li>
            </ui-list-group>
          }
          @if (twice()) {
            <ui-list-group>
              <li>Друго</li>
            </ui-list-group>
          }
        </ui-context-stage>
      </ui-test-surface>
    `,
  })
  class SurfaceHost {
    readonly context = signal<'menu' | 'card'>('menu');
    readonly shown = signal(true);
    readonly twice = signal(false);
  }

  const holds = (fixture: ComponentFixture<SurfaceHost>): number =>
    fixture.debugElement
      .query(By.directive(TestSurface))
      .injector.get(TestSurface)
      .surface.holdsList();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SurfaceHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
  });

  it('counts the runs standing in the menu on it, while they live', () => {
    const fixture = TestBed.createComponent(SurfaceHost);
    fixture.detectChanges();
    expect(holds(fixture)).toBe(1);

    fixture.componentInstance.twice.set(true);
    fixture.detectChanges();
    expect(holds(fixture)).toBe(2);

    fixture.componentInstance.shown.set(false);
    fixture.componentInstance.twice.set(false);
    fixture.detectChanges();
    expect(holds(fixture)).toBe(0);
  });

  it('never registers a run that does not stand in a menu', () => {
    const fixture = TestBed.createComponent(SurfaceHost);
    fixture.componentInstance.context.set('card');
    fixture.detectChanges();
    expect(holds(fixture)).toBe(0);
  });

  it('stands alone without a surface: a run on a page registers nowhere', async () => {
    @Component({
      imports: [UiContextStage, UiListGroup],
      template: `
        <ui-context-stage uiContext="menu">
          <ui-list-group><li>Ана</li></ui-list-group>
        </ui-context-stage>
      `,
    })
    class Bare {}
    const fixture = TestBed.createComponent(Bare);
    expect(() => fixture.detectChanges()).not.toThrow();
  });
});
