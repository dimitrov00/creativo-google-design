import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon } from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { UI_SHEET_DOCK, type UiSheetDock } from '../sheet/sheet';
import { UiSheetActionBar } from './sheet-action-bar';

@Component({
  imports: [UiSheetActionBar],
  template: `<ui-sheet-action-bar
    data-testid="bar"
    [uiVisible]="visible()"
    [uiAnchor]="anchor()"
  >
    <button type="button" data-testid="secondary">Call</button>
    <button type="button" data-testid="primary" data-primary-action>
      Book now
    </button>
  </ui-sheet-action-bar>`,
})
class HostComponent {
  visible = signal(false);
  anchor = signal<'overlay' | 'scroll'>('overlay');
}

/**
 * A sheet that offers its body a dock (as ui-modal-sheet does), counting
 * the bars docked in it.
 */
@Component({
  imports: [UiSheetActionBar],
  providers: [{ provide: UI_SHEET_DOCK, useExisting: DockHostComponent }],
  template: `@if (present()) {
    <ui-sheet-action-bar [uiVisible]="true" [uiAnchor]="anchor()">
      <button type="button" uiPrimaryAction>Save</button>
    </ui-sheet-action-bar>
  }`,
})
class DockHostComponent implements UiSheetDock {
  readonly anchor = signal<'overlay' | 'scroll'>('overlay');
  readonly present = signal(true);
  docked = 0;
  readonly dockBar = (): (() => void) => {
    this.docked += 1;
    return () => {
      this.docked -= 1;
    };
  };
}

/**
 * A sheet whose dock reads its own state while it registers a bar, as a
 * dock that counts its bars in a signal does.
 */
@Component({
  imports: [UiSheetActionBar],
  providers: [
    { provide: UI_SHEET_DOCK, useExisting: ReadingDockHostComponent },
  ],
  template: `<ui-sheet-action-bar [uiVisible]="true" uiAnchor="scroll">
    <button type="button" uiPrimaryAction>Save</button>
  </ui-sheet-action-bar>`,
})
class ReadingDockHostComponent implements UiSheetDock {
  readonly floor = signal(0);
  /** Every registration, never taken back: a second one is the defect. */
  registrations = 0;
  readonly dockBar = (): (() => void) => {
    this.floor();
    this.registrations += 1;
    return () => undefined;
  };
}

describe('UiSheetActionBar', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('stamps the scroll anchor only when asked, so the overlay default draws unchanged', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-anchor')).toBeNull();
    fixture.componentRef.instance.anchor.set('scroll');
    fixture.detectChanges();
    expect(el.getAttribute('data-anchor')).toBe('scroll');
  });

  /*
   * HIDDEN MEANS INERT (2026-12-01). The stylesheet only fades a hidden bar
   * and takes its pointer events; with `aria-hidden` alone its projected
   * buttons stayed in the tab order, so focus could land on a control
   * nobody could see. `inert` takes the subtree out of the tab order and
   * out of a reader's path at once — and `aria-hidden` is not kept beside
   * it.
   */
  it('is inert and unstamped while not visible, with no aria-hidden of its own', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.classList.contains('ui-sheet-action-bar')).toBe(true);
    expect(el.getAttribute('data-visible')).toBeNull();
    expect(el.hasAttribute('inert')).toBe(true);
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    // The projected controls are still there to come back to.
    expect(el.querySelectorAll('button')).toHaveLength(2);
  });

  it('is chromeless — no material stamp; projected controls carry surfaces', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-material')).toBeNull();
  });

  it('stamps data-visible and drops inert when revealed, projecting controls — and takes it back when hidden again', () => {
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-visible')).toBe('');
    expect(el.hasAttribute('inert')).toBe(false);
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    expect(el.querySelector('button')?.textContent).toBe('Call');

    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(el.hasAttribute('inert')).toBe(true);
  });

  it('projects controls in order — CSS docks the marked primary trailing', () => {
    // Leading/trailing composition is a CSS contract (margin-inline-start:
    // auto on the primary selector); the DOM keeps projection order so the
    // spec pins the contract's INPUT: order + the primary marker attribute.
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    const buttons = el.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('data-testid')).toBe('secondary');
    expect(buttons[1]?.hasAttribute('data-primary-action')).toBe(true);
  });

  it('docks the primary by its marker alone, never by how it looks', () => {
    const css = readFileSync(resolve(__dirname, 'sheet-action-bar.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.ui-sheet-action-bar > :is([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).toContain(
      '.ui-sheet-action-bar > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).not.toMatch(/data-button-style/);
  });

  it('says it docks in a sheet’s body while it is a scroll-anchored bar, and takes it back (≙ a bottom-bar toolbar item’s preference)', () => {
    const docked = TestBed.createComponent(DockHostComponent);
    const dock = docked.componentInstance;
    docked.detectChanges();
    // An overlay bar rides the sheet's own slot and asks for nothing.
    expect(dock.docked).toBe(0);

    dock.anchor.set('scroll');
    docked.detectChanges();
    expect(dock.docked).toBe(1);

    dock.anchor.set('overlay');
    docked.detectChanges();
    expect(dock.docked).toBe(0);

    dock.anchor.set('scroll');
    docked.detectChanges();
    expect(dock.docked).toBe(1);

    // Gone from the body: undocked.
    dock.present.set(false);
    docked.detectChanges();
    expect(dock.docked).toBe(0);
  });

  it('docks once however the dock’s own signals change while it registers the bar', () => {
    const docked = TestBed.createComponent(ReadingDockHostComponent);
    const dock = docked.componentInstance;
    docked.detectChanges();
    expect(dock.registrations).toBe(1);

    dock.floor.set(1);
    docked.detectChanges();
    expect(dock.registrations).toBe(1);
  });

  it('asks nothing where no sheet offers a dock', () => {
    fixture.componentInstance.anchor.set('scroll');
    expect(() => fixture.detectChanges()).not.toThrow();
  });
});

/*
 * What the bar reads from the sheet it stands in, held where it is written:
 * jsdom runs no cascade, so the rules are pinned as text.
 */
describe('sheet-action-bar.css · the sheet it stands in', () => {
  const css = readFileSync(resolve(__dirname, 'sheet-action-bar.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** A leaf block's declarations, by property, found by its exact prelude. */
  function rule(prelude: string): Map<string, string> {
    const at = css.indexOf(`${prelude} {`);
    if (at < 0) throw new Error(`no block «${prelude}»`);
    const open = at + prelude.length + 2;
    const body = css.slice(open, css.indexOf('}', open));
    const found = new Map<string, string>();
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 0) continue;
      found.set(
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      );
    }
    return found;
  }

  it('sinks out of a stacked sheet’s way by the covered knob the surface publishes, and comes back without it', () => {
    const shown = rule('.ui-sheet-action-bar[data-visible]');
    expect(shown.get('opacity')).toBe('calc(1 - var(--ui-sheet-covered, 0))');
    expect(shown.get('transform')).toBe(
      'translateY(calc(100% * var(--ui-sheet-covered, 0)))',
    );
    // The sink at the deliberate tier, the return on the reveal's slow one.
    expect(shown.get('transition-duration')).toBe(
      'var(--sys-motion-duration-regular), calc(var(--sys-motion-duration-deliberate) * var(--ui-sheet-covered, 0) + var(--sys-motion-duration-slow) * (1 - var(--ui-sheet-covered, 0)))',
    );
    // Read by inheritance: the bar never names the surface around it.
    expect(css).not.toContain('ui-sheet__surface');
    expect(css).not.toContain('data-ui-sheet-stacked');
  });

  it('sinks on the standard curve, read off the covered knob as a style query, and comes back on the reveal’s emphasized one', () => {
    const query = '@container style(--ui-sheet-covered: 1) {';
    const at = css.indexOf(query);
    expect(at).toBeGreaterThan(-1);
    const inside = css.slice(at + query.length).trim();
    expect(inside.startsWith('.ui-sheet-action-bar[data-visible] {')).toBe(
      true,
    );
    expect(inside.slice(inside.indexOf('{') + 1, inside.indexOf('}'))).toBe(
      ' transition-timing-function: var(--sys-motion-ease-standard), var(--sys-motion-ease-standard); ',
    );
    // Without the knob the base transition holds: the reveal's curves.
    expect(rule('.ui-sheet-action-bar').get('transition')).toBe(
      'opacity var(--sys-motion-duration-regular) var(--sys-motion-ease-standard), transform var(--sys-motion-duration-slow) var(--sys-motion-ease-emphasized)',
    );
  });

  it('dissolves into the ground the sheet publishes, unless its owner names another surface', () => {
    expect(
      rule('.ui-sheet-action-bar::before').get('--ui-sheet-action-bar-fade'),
    ).toBe(
      'var(--ui-sheet-action-bar-surface, var(--ui-action-bar-scrim, var(--sys-color-surface)))',
    );
  });

  it('keeps a secondary from shrinking but leaves its grow its own, so a spacer takes the room (≙ Spacer())', () => {
    const secondary = rule(
      '.ui-sheet-action-bar > :not([uiprimaryaction], [data-primary-action])',
    );
    expect(secondary.get('flex-shrink')).toBe('0');
    expect(secondary.has('flex')).toBe(false);
    expect(secondary.has('flex-grow')).toBe(false);
  });

  /*
   * THE CUT NEEDS A BOX (A.11, review 2026-12-16): an ellipsis reaches only
   * words in a box of their own. A primary whose words are written straight
   * in the button keeps its words' floor and wraps, as before the cut; only
   * a primary holding a child a reader reads (a `ui-label`, a `span`) is
   * let shrink and cut — never an icon-only one, which shows no words to
   * cut (its label keeps them for a reader only).
   */
  const TAKEN =
    '.ui-sheet-action-bar > :is([uiprimaryaction], [data-primary-action]):not([data-icon-only]):has(> :not([aria-hidden]))';
  /** An icon-only primary holds its square (A.11). */
  const SQUARE =
    '.ui-sheet-action-bar > :is([uiprimaryaction], [data-primary-action])[data-icon-only]';

  it('lets a primary whose words have a box give way and cut them at the tail on one line, never clipping a lifted badge (≙ a Text’s tail truncation)', () => {
    const primary = rule(
      '.ui-sheet-action-bar > :is([uiprimaryaction], [data-primary-action])',
    );
    expect(primary.get('margin-inline-start')).toBe('auto');
    // No floor dropped for every primary: bare words would spill out.
    expect(primary.has('min-inline-size')).toBe(false);
    const taken = rule(TAKEN);
    expect(taken.get('min-inline-size')).toBe('0');
    // Never an overflow on the button: a corner count or dot hangs outside.
    expect(primary.has('overflow')).toBe(false);
    expect(taken.has('overflow')).toBe(false);
    // One line at zero specificity, so a uiMultiline primary still wraps.
    expect(rule(`:where(${TAKEN})`).get('white-space')).toBe('nowrap');
    // Every box inside may shrink, and a box of words cuts them with «…».
    expect(rule(`:where(${TAKEN} *)`).get('min-inline-size')).toBe('0');
    const words = rule(`:where(${TAKEN} :not(:has(*)))`);
    expect(words.get('overflow')).toBe('hidden');
    expect(words.get('text-overflow')).toBe('ellipsis');
    // Beside a fill the primary keeps its label whole: the fill gives way.
    expect(
      rule(
        '.ui-sheet-action-bar:has(> :is([uifill], [data-fill])) > :is([uiprimaryaction], [data-primary-action])',
      ).get('flex-shrink'),
    ).toBe('0');
  });

  it('leaves an icon-only primary its square: it has no words to cut, and it never squeezes beside a neighbour that gives way', () => {
    // Out of every give-way rule, and holding its box as a secondary does.
    expect(css).not.toContain(
      ':is([uiprimaryaction], [data-primary-action]):has(> :not([aria-hidden]))',
    );
    const square = rule(SQUARE);
    expect(square.get('flex-shrink')).toBe('0');
    expect(square.has('min-inline-size')).toBe(false);
  });

  it('takes, of real primaries, only those whose words stand in a box of their own', async () => {
    await TestBed.configureTestingModule({
      imports: [PrimariesHostComponent],
    }).compileComponents();
    const host = TestBed.createComponent(PrimariesHostComponent);
    host.detectChanges();
    await host.whenStable();
    const root: HTMLElement = host.nativeElement;
    const taken = new Set(
      Array.from(root.querySelectorAll(TAKEN), (el) =>
        el.getAttribute('data-testid'),
      ),
    );
    // Words in a label or a span: cut at the tail.
    expect(taken.has('label')).toBe(true);
    expect(taken.has('span')).toBe(true);
    // Words straight in the button — with a glyph, a count or the busy
    // ring beside them, all hidden from a reader — keep their floor.
    expect(taken.has('bare')).toBe(false);
    expect(taken.has('bare-glyph')).toBe(false);
    expect(taken.has('bare-count')).toBe(false);
    expect(taken.has('bare-busy')).toBe(false);
    // A glyph alone (≙ `.labelStyle(.iconOnly)`): no words on show to cut,
    // so it is never taken, and it holds its square instead.
    expect(taken.has('icon-only')).toBe(false);
    expect(
      Array.from(root.querySelectorAll(SQUARE), (el) =>
        el.getAttribute('data-testid'),
      ),
    ).toEqual(['icon-only']);
    // The box cut is the words' own, never the badge's holder.
    const cut = Array.from(
      root.querySelectorAll(`${TAKEN} :not(:has(*))`),
      (el) => el.textContent?.trim(),
    );
    expect(cut).toContain('Book an appointment');
    expect(cut).toContain('Cancel appointment');
  });
});

/** Primaries as the product writes them, in a bar. */
@Component({
  imports: [UiButton, UiIcon, UiLabel, UiSheetActionBar],
  template: `
    <ui-sheet-action-bar [uiVisible]="true">
      <button type="button" uiButton uiPrimaryAction data-testid="bare">
        Save
      </button>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <button type="button" uiButton uiPrimaryAction data-testid="bare-glyph">
        <ui-icon uiName="calendar.today" />
        Save
      </button>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <button
        type="button"
        uiButton
        uiPrimaryAction
        [uiBadgeCount]="2"
        data-testid="bare-count"
      >
        Save
      </button>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <button
        type="button"
        uiButton
        uiPrimaryAction
        [uiLoading]="true"
        data-testid="bare-busy"
      >
        Save
      </button>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <button
        type="button"
        uiButton
        uiPrimaryAction
        [uiBadgeCount]="2"
        data-testid="label"
      >
        <ui-label uiIcon="calendar.today">Book an appointment</ui-label>
      </button>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <a href="/" uiButton uiPrimaryAction data-testid="span">
        <span>Cancel appointment</span>
        <ui-icon uiName="calendar.today" />
      </a>
    </ui-sheet-action-bar>
    <ui-sheet-action-bar [uiVisible]="true">
      <button type="button" uiButton uiPrimaryAction data-testid="icon-only">
        <ui-label uiIcon="checklist.done" uiLabelStyle="iconOnly"
          >Done</ui-label
        >
      </button>
    </ui-sheet-action-bar>
  `,
})
class PrimariesHostComponent {}
