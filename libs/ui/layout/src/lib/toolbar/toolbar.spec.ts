import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UI_CONTROL_BACKDROP_FROSTED } from '@creativo/ui/environment';
import {
  UiToolbar,
  UiToolbarItemGroup,
  UiToolbarPrincipal,
  type UiToolbarBackground,
} from './toolbar';

@Component({
  imports: [UiToolbar, UiToolbarPrincipal],
  template: `<ui-toolbar
    [uiSticky]="sticky()"
    [uiToolbarBackground]="background()"
    data-testid="toolbar"
    ><span>Назад</span
    ><span uiToolbarPrincipal data-testid="principal">Изглед</span
    ><span>Добави</span></ui-toolbar
  >`,
})
class HostComponent {
  sticky = signal(false);
  background = signal<UiToolbarBackground>('automatic');
}

describe('UiToolbar', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  const toolbar = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="toolbar"]');

  it('writes the ui-toolbar identity class and omits data-sticky by default', () => {
    fixture.detectChanges();
    expect(toolbar().classList.contains('ui-toolbar')).toBe(true);
    expect(toolbar().getAttribute('data-sticky')).toBeNull();
  });

  it('writes data-sticky as an empty-string attribute when uiSticky is true', () => {
    fixture.componentInstance.sticky.set(true);
    fixture.detectChanges();
    expect(toolbar().getAttribute('data-sticky')).toBe('');
  });

  it('stamps a pinned header bar as its own background', () => {
    fixture.componentInstance.background.set('pinnedHeader');
    fixture.detectChanges();
    expect(toolbar().dataset['toolbarBackground']).toBe('pinnedHeader');
  });

  it('frosts its controls only as a sticky scrim bar, the one content scrolls under', () => {
    const backdrop = (
      background: UiToolbarBackground,
      sticky: boolean,
    ): string => {
      fixture.componentInstance.background.set(background);
      fixture.componentInstance.sticky.set(sticky);
      fixture.detectChanges();
      return toolbar().style.getPropertyValue('--ui-control-backdrop');
    };
    expect(backdrop('scrim', true)).toBe(UI_CONTROL_BACKDROP_FROSTED);
    // Opaque where its controls stand, or still behind them: nothing.
    expect(backdrop('scrim', false)).toBe('');
    expect(backdrop('automatic', true)).toBe('');
    expect(backdrop('hidden', true)).toBe('');
    expect(backdrop('pinnedHeader', true)).toBe('');
  });

  it('marks its principal item with its own part class', () => {
    fixture.detectChanges();
    const principal: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="principal"]',
    );
    expect(principal.classList.contains('ui-toolbar__principal')).toBe(true);
  });

  it('marks an item group with its own part class, and nothing on the items it holds', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [GroupHostComponent],
    }).compileComponents();
    const grouped = TestBed.createComponent(GroupHostComponent);
    grouped.detectChanges();
    const group: HTMLElement = grouped.nativeElement.querySelector(
      '[data-testid="group"]',
    );
    expect(group.classList.contains('ui-toolbar__group')).toBe(true);
    // The shape reaches the items through the button's knob, never a class.
    for (const item of Array.from(group.children)) {
      expect(item.className).toBe('');
    }
  });
});

@Component({
  imports: [UiToolbar, UiToolbarItemGroup],
  template: `<ui-toolbar
    ><div uiToolbarItemGroup data-testid="group">
      <button type="button">Изглед</button><button type="button">Търси</button
      ><button type="button">Филтър</button>
    </div></ui-toolbar
  >`,
})
class GroupHostComponent {}

/*
 * THE SHEET, AS WRITTEN: jsdom lays nothing out and cascades nothing, so
 * what the bar draws is held where it is written.
 */
describe('toolbar.css', () => {
  const css = readFileSync(resolve(__dirname, 'toolbar.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').trim().replace(/\( /g, '(').replace(/ \)/g, ')'),
    body: (match[2] ?? '').trim(),
  }));
  const indexOf = (selector: string): number => {
    const found = rules.findIndex((rule) => rule.selector === selector);
    if (found < 0) throw new Error(`toolbar.css has no "${selector}" rule`);
    return found;
  };
  const bodyOf = (selector: string): string =>
    rules[indexOf(selector)]?.body ?? '';

  const SHARED =
    ".ui-toolbar:is([data-toolbar-background='scrim'], [data-toolbar-background='pinnedHeader'])";

  it('gives a pinned header the scrim structure, then its own solid ground after it', () => {
    expect(bodyOf(SHARED)).toContain('background: transparent;');
    const fill = ".ui-toolbar[data-toolbar-background='pinnedHeader']";
    expect(bodyOf(fill)).toBe('background: var(--ui-toolbar-scrim);');
    // Same specificity, so it must come after the shared transparent rule.
    expect(indexOf(fill)).toBeGreaterThan(indexOf(SHARED));
  });

  it('hangs a pinned header’s ramp off its bottom edge, after the shared ramp', () => {
    const ramp = ".ui-toolbar[data-toolbar-background='pinnedHeader']::before";
    expect(bodyOf(ramp)).toBe(
      'inset-block-start: 100%; block-size: var(--ui-toolbar-fade-clearance);',
    );
    expect(indexOf(ramp)).toBeGreaterThan(indexOf(`${SHARED}::before`));
  });

  it('publishes the depth of its fade on :root, and draws both ramps from it', () => {
    expect(bodyOf(':root')).toBe('--ui-toolbar-fade-clearance: 3rem;');
    // The scrim's ramp crests over the bar and hangs the same depth past it.
    expect(bodyOf(`${SHARED}::before`)).toContain(
      'block-size: calc(100% + var(--ui-toolbar-fade-clearance));',
    );
    // No ramp keeps a depth of its own.
    expect(css).not.toMatch(/block-size:[^;]*\b3rem/);
  });

  it('never makes a sticky pinned header transparent: only the scrim’s sticky rule clears the fill', () => {
    const sticky = `${SHARED}[data-sticky]`;
    expect(bodyOf(sticky)).not.toContain('background');
    expect(
      bodyOf(".ui-toolbar[data-toolbar-background='scrim'][data-sticky]"),
    ).toBe('background: transparent;');
  });

  /*
   * THE ITEM GROUP (≙ ToolbarItemGroup): one capsule cut into segments,
   * said through the button's own corner knob, never a rule on the button.
   */
  it('runs the group’s items half a unit apart, the subtle squircle inside and the round end outside', () => {
    expect(bodyOf('.ui-toolbar__group')).toBe(
      '--ui-toolbar-group-end: calc(var(--control-size-regular) / 2); display: inline-flex; align-items: center; gap: calc(var(--sys-space-unit) / 2);',
    );
    const SUB = 'var(--control-radius-subtle)';
    const END = 'var(--ui-toolbar-group-end)';
    // The seams are rounded rectangles: the house squircle (the corner law).
    const SQ = 'var(--sys-corner-shape)';
    expect(bodyOf('.ui-toolbar__group > *')).toBe(
      `--ui-button-radius: ${SUB}; --ui-button-corner-shape: ${SQ};`,
    );
    // Physical corners, top-left first: the leading end, then the trailing.
    expect(bodyOf('.ui-toolbar__group > :first-child')).toBe(
      `--ui-button-radius: ${END} ${SUB} ${SUB} ${END}; --ui-button-corner-shape: round ${SQ} ${SQ} round;`,
    );
    expect(bodyOf('.ui-toolbar__group > :last-child')).toBe(
      `--ui-button-radius: ${SUB} ${END} ${END} ${SUB}; --ui-button-corner-shape: ${SQ} round round ${SQ};`,
    );
    // Mirrored right to left.
    expect(bodyOf('.ui-toolbar__group:dir(rtl) > :first-child')).toBe(
      `--ui-button-radius: ${SUB} ${END} ${END} ${SUB}; --ui-button-corner-shape: ${SQ} round round ${SQ};`,
    );
    expect(bodyOf('.ui-toolbar__group:dir(rtl) > :last-child')).toBe(
      `--ui-button-radius: ${END} ${SUB} ${SUB} ${END}; --ui-button-corner-shape: round ${SQ} ${SQ} round;`,
    );
    // One item is the whole capsule, after the ends it would otherwise take.
    expect(bodyOf('.ui-toolbar__group > :first-child:last-child')).toBe(
      `--ui-button-radius: ${END}; --ui-button-corner-shape: round;`,
    );
    expect(
      indexOf('.ui-toolbar__group > :first-child:last-child'),
    ).toBeGreaterThan(indexOf('.ui-toolbar__group:dir(rtl) > :last-child'));
  });

  it('rounds a pressed item whole, never for a choice made in its open menu, and leaves what opens from an item its own corners', () => {
    const press = '.ui-toolbar__group > :active:not(:has(:popover-open))';
    expect(bodyOf(press)).toBe(
      '--ui-button-radius: var(--ui-toolbar-group-end); --ui-button-corner-shape: round;',
    );
    // Same specificity as the ends: written after them, so the press wins.
    expect(indexOf(press)).toBeGreaterThan(
      indexOf('.ui-toolbar__group > :first-child:last-child'),
    );
    expect(bodyOf('.ui-toolbar__group [popover]')).toBe(
      '--ui-button-radius: initial; --ui-button-corner-shape: initial;',
    );
    // The bar's sheet names no other element: the knobs are the way in.
    expect(css).not.toMatch(/\.ui-button\b/);
  });

  it('centres the principal item on the bar, in either writing direction', () => {
    expect(bodyOf('.ui-toolbar__principal')).toBe(
      'position: absolute; inset-inline: 0; margin-inline: auto; inline-size: fit-content; max-inline-size: 100%;',
    );
    expect(bodyOf(':where(.ui-toolbar:has(.ui-toolbar__principal))')).toBe(
      'position: relative;',
    );
  });
});
