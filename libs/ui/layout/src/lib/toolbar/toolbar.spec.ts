import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UI_CONTROL_BACKDROP_FROSTED } from '@creativo/ui/environment';
import {
  UiToolbar,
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
});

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
    expect(bodyOf(ramp)).toBe('inset-block-start: 100%; block-size: 3rem;');
    expect(indexOf(ramp)).toBeGreaterThan(indexOf(`${SHARED}::before`));
  });

  it('never makes a sticky pinned header transparent: only the scrim’s sticky rule clears the fill', () => {
    const sticky = `${SHARED}[data-sticky]`;
    expect(bodyOf(sticky)).not.toContain('background');
    expect(
      bodyOf(".ui-toolbar[data-toolbar-background='scrim'][data-sticky]"),
    ).toBe('background: transparent;');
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
