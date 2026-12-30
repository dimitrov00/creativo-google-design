import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, Directive, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UI_SHEET_DOCK, UI_SHEET_STACKED_ATTRIBUTE } from '../sheet/sheet';
import { UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiSheetHeader } from '../sheet-header/sheet-header';
import { UiModalSheet } from './modal-sheet';

/** A bar in the body that docks while it is up, as `ui-sheet-action-bar`
 *  anchored to the scroll does. */
@Directive({ selector: '[uiTestDocks]' })
class DocksDirective {
  private readonly dock = inject(UI_SHEET_DOCK);
  private release: (() => void) | null = null;
  constructor() {
    this.release = this.dock.dockBar();
  }
  undock(): void {
    this.release?.();
    this.release = null;
  }
}

@Component({
  imports: [UiModalSheet, DocksDirective],
  template: `<ui-modal-sheet
    sheetId="dock-sheet"
    labelledBy="dock-title"
    closeLabel="Close"
    [open]="true"
  >
    @if (docked()) {
      <div class="body"><div uiTestDocks></div></div>
    }
  </ui-modal-sheet>`,
})
class DockingBodyHost {
  readonly docked = signal(true);
}

@Component({
  imports: [UiModalSheet, UiToolbar],
  template: `<ui-modal-sheet
      sheetId="page-sheet"
      labelledBy="page-title"
      closeLabel="Close"
      [open]="true"
    >
      <div class="body"></div>
      <ui-toolbar uiPlacement="bottom" />
    </ui-modal-sheet>
    <ui-modal-sheet
      sheetId="nested-sheet"
      labelledBy="nested-title"
      closeLabel="Close"
      [open]="true"
    >
      <ui-toolbar />
      <ui-toolbar uiPlacement="bottom" uiToolbarBackground="solid" />
      <div class="body"><ui-toolbar uiPlacement="bottom" /></div>
    </ui-modal-sheet>`,
})
class PageBarHost {}

/** The title of a button's `ui-label` — the text that names the button. */
const titleOf = (button: Element): Element | null =>
  button.querySelector('.ui-label__title');

/** The button whose label title reads `name`, or null when there is none. */
const buttonNamed = (host: HTMLElement, name: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (button) => titleOf(button)?.textContent?.trim() === name,
  ) ?? null;

describe('UiModalSheet', () => {
  it('takes Escape before initial focus and releases the temporary listener once focused', async () => {
    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'early-escape');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    let dismissals = 0;
    fixture.componentInstance.dismissed.subscribe(() => dismissals++);
    fixture.detectChanges();
    const escape = () =>
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
    const consumed = escape();
    consumed.preventDefault();
    document.body.dispatchEvent(consumed);
    expect(dismissals).toBe(0);
    document.body.dispatchEvent(escape());
    expect(dismissals).toBe(1);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    document.body.dispatchEvent(escape());
    expect(dismissals).toBe(1);
    document.activeElement?.dispatchEvent(escape());
    expect(dismissals).toBe(2);
  });

  it('provides one accessible shell contract for projected sheet content', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close details');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('#test-sheet[role="dialog"]')).not.toBeNull();
    expect(host.querySelector('[aria-labelledby="test-title"]')).not.toBeNull();
    expect(host.querySelector('.ui-sheet__surface')).not.toBeNull();
    expect(host.querySelector('.modal-sheet__scroll')).not.toBeNull();
    const close = buttonNamed(host, 'Close details');
    expect(close).not.toBeNull();
    // Its title names it for a reader even while only the glyph shows.
    expect(close && titleOf(close)?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('drops the bar’s ✕ on request and keeps the bar', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close details');
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('closeControl', false);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(buttonNamed(host, 'Close details')).toBeNull();
    expect(
      host.querySelector('.modal-sheet__toolbar [uititle]'),
    ).not.toBeNull();
  });

  it('presents full screen on request: the sheet says so, and its bar does not drag it', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('fullScreen', true);
    fixture.componentRef.setInput('bareHeader', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const sheet = host.querySelector<HTMLElement>('#test-sheet');
    const surface = host.querySelector<HTMLElement>('.ui-sheet__surface');

    expect(sheet?.hasAttribute('data-full-screen')).toBe(true);
    host
      .querySelector('.modal-sheet__toolbar')
      ?.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientY: 10 }),
      );
    host
      .querySelector('.modal-sheet__toolbar')
      ?.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientY: 200 }),
      );
    fixture.detectChanges();
    expect(sheet?.hasAttribute('data-dragging')).toBe(false);
    expect(surface?.style.getPropertyValue('--ui-sheet-drag-y')).toBe('');
  });

  it('writes its bar’s modifiers on the header instead of styling the header’s parts', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const bar = host.querySelector<HTMLElement>('.modal-sheet__toolbar');
    expect(bar?.hasAttribute('data-title-display-mode')).toBe(false);
    expect(bar?.hasAttribute('data-toolbar-visibility')).toBe(false);

    // ≙ `.navigationBarTitleDisplayMode(.inline)` and `.toolbarVisibility(
    // .hidden, for: .navigationBar)`, from the shell's own inputs.
    fixture.componentRef.setInput('titleAlwaysVisible', true);
    fixture.componentRef.setInput('bareHeader', true);
    fixture.detectChanges();
    expect(bar?.getAttribute('data-title-display-mode')).toBe('inline');
    expect(bar?.getAttribute('data-toolbar-visibility')).toBe('hidden');
  });

  it('mirrors its bar’s landing onto its own chrome, and tells the body through the scroller', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('titleCollapsed', false);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const chrome = host.querySelector<HTMLElement>('.modal-sheet__chrome');
    const scroller = host.querySelector<HTMLElement>('.modal-sheet__scroll');
    expect(chrome?.hasAttribute('data-collapsed')).toBe(false);
    // 0, not unset: a sheet nested in another's body resets it.
    expect(scroller?.style.getPropertyValue('--ui-sheet-bar-landed')).toBe('0');

    fixture.componentRef.setInput('titleCollapsed', true);
    fixture.detectChanges();
    expect(chrome?.hasAttribute('data-collapsed')).toBe(true);
    expect(scroller?.style.getPropertyValue('--ui-sheet-bar-landed')).toBe('1');
  });

  it('writes its one-offs on its own header: no landed background, and no grabber when full screen', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const header = fixture.debugElement.query(By.directive(UiSheetHeader))
      .componentInstance as UiSheetHeader;
    // ≙ .toolbarBackgroundVisibility(.hidden): the shell's fade is its ground.
    expect(header.uiBackgroundVisibility()).toBe('hidden');
    expect(header.uiDragIndicator()).toBe('hidden');

    // ≙ .presentationDragIndicator(.hidden) on a full-screen cover.
    fixture.componentRef.setInput('fullScreen', true);
    fixture.detectChanges();
    expect(header.uiDragIndicator()).toBe('hidden');
  });

  it('becomes a column while a bar in its body docks, and only then', async () => {
    await TestBed.configureTestingModule({
      imports: [DockingBodyHost],
    }).compileComponents();

    const fixture = TestBed.createComponent(DockingBodyHost);
    fixture.detectChanges();
    const scroller = (fixture.nativeElement as HTMLElement).querySelector(
      '.modal-sheet__scroll',
    );
    expect(scroller?.hasAttribute('data-docks-bar')).toBe(true);

    const bar = fixture.debugElement
      .query(By.directive(DocksDirective))
      .injector.get(DocksDirective);
    bar.undock();
    // A second release of the same bar counts nothing.
    bar.undock();
    fixture.detectChanges();
    expect(scroller?.hasAttribute('data-docks-bar')).toBe(false);
  });

  it('docks only a directly projected floating toolbar', async () => {
    await TestBed.configureTestingModule({
      imports: [PageBarHost],
    }).compileComponents();

    const fixture = TestBed.createComponent(PageBarHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const scrollerOf = (id: string) =>
      root.querySelector(`#${id} .modal-sheet__scroll`);
    expect(scrollerOf('page-sheet')?.hasAttribute('data-docks-bar')).toBe(true);
    expect(scrollerOf('nested-sheet')?.hasAttribute('data-docks-bar')).toBe(
      false,
    );
  });

  it('keys the dock on its own attribute, and no child of the column shrinks', () => {
    const css = readFileSync(resolve(__dirname, 'modal-sheet.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.modal-sheet__scroll[data-docks-bar] { display: flex; flex-direction: column; }',
    );
    expect(css).toContain(
      '.modal-sheet__scroll[data-docks-bar] > * { flex-shrink: 0; }',
    );
    expect(css).not.toMatch(/action-bar/);
  });

  it('names no part of the sheet it shells: the surface, the header and the bars style themselves', () => {
    const css = readFileSync(resolve(__dirname, 'modal-sheet.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).not.toContain('.ui-sheet__surface');
    expect(css).not.toContain('.ui-sheet-header');
    expect(css).not.toMatch(/ui-sheet\.modal-sheet/);
    expect(css).not.toContain('data-closing');
    expect(css).not.toContain('data-dragging');
    // The shell's gutter is the sheet's one inline gutter, on its own class.
    expect(css).toMatch(
      /\.modal-sheet \{[^}]*--ui-sheet-inset: var\(--modal-sheet-safe\);/,
    );
  });

  it('stamps its own state on its own parts: the gutter rung on the host, fitted and full screen on the scroller', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const scroller = host.querySelector('.modal-sheet__scroll');

    expect(host.getAttribute('data-presentation-sizing')).toBe('automatic');
    expect(scroller?.hasAttribute('data-fitted')).toBe(false);
    expect(scroller?.hasAttribute('data-full-screen')).toBe(false);

    fixture.componentRef.setInput('uiPresentationSizing', 'page');
    fixture.componentRef.setInput('fitted', true);
    fixture.componentRef.setInput('fullScreen', true);
    fixture.detectChanges();
    expect(host.getAttribute('data-presentation-sizing')).toBe('page');
    expect(scroller?.hasAttribute('data-fitted')).toBe(true);
    expect(scroller?.hasAttribute('data-full-screen')).toBe(true);
  });

  it('steps its scroller back while a sheet stacked on it is up', async () => {
    await TestBed.configureTestingModule({
      imports: [UiModalSheet],
    }).compileComponents();

    const fixture = TestBed.createComponent(UiModalSheet);
    fixture.componentRef.setInput('sheetId', 'test-sheet');
    fixture.componentRef.setInput('labelledBy', 'test-title');
    fixture.componentRef.setInput('closeLabel', 'Close');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const surface = host.querySelector('.ui-sheet__surface') as HTMLElement;
    const scroller = host.querySelector('.modal-sheet__scroll');
    expect(scroller?.hasAttribute('data-covered')).toBe(false);

    // What a sheet stacked on this one writes on the surface it sits in.
    surface.setAttribute(UI_SHEET_STACKED_ATTRIBUTE, '');
    await Promise.resolve();
    fixture.detectChanges();
    expect(scroller?.hasAttribute('data-covered')).toBe(true);

    surface.removeAttribute(UI_SHEET_STACKED_ATTRIBUTE);
    await Promise.resolve();
    fixture.detectChanges();
    expect(scroller?.hasAttribute('data-covered')).toBe(false);
  });

  describe('the close completes once, even when no fade ends', () => {
    /** The next frame, after the one the close began in. */
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    async function closing(getAnimations?: () => Animation[]) {
      await TestBed.configureTestingModule({
        imports: [UiModalSheet],
      }).compileComponents();
      const fixture = TestBed.createComponent(UiModalSheet);
      fixture.componentRef.setInput('sheetId', 'test-sheet');
      fixture.componentRef.setInput('labelledBy', 'test-title');
      fixture.componentRef.setInput('closeLabel', 'Close');
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const sheet = fixture.nativeElement.querySelector(
        '#test-sheet',
      ) as HTMLElement;
      if (getAnimations !== undefined) {
        Object.assign(sheet, { getAnimations });
      }
      const finished: unknown[] = [];
      fixture.componentInstance.closeFinished.subscribe(() =>
        finished.push(true),
      );
      fixture.componentRef.setInput('open', false);
      fixture.componentRef.setInput('closing', true);
      fixture.detectChanges();
      const fadeEnds = () => {
        const end = new Event('transitionend');
        Object.assign(end, { propertyName: 'opacity' });
        sheet.dispatchEvent(end);
      };
      return { finished, fadeEnds };
    }

    it('with no fade running, the frame after the close begins', async () => {
      const { finished } = await closing(() => []);
      expect(finished).toHaveLength(0);
      await frame();
      expect(finished).toHaveLength(1);
    });

    it('with a fade running, when it settles — and its end event tells nothing twice', async () => {
      let settle: () => void = () => undefined;
      const fade = {
        transitionProperty: 'opacity',
        finished: new Promise<void>((resolve) => (settle = resolve)),
      } as unknown as Animation;
      let running = [fade];
      const { finished, fadeEnds } = await closing(() => running);
      await frame();
      expect(finished).toHaveLength(0);

      running = [];
      settle();
      fadeEnds();
      await frame();
      await frame();
      expect(finished).toHaveLength(1);
    });

    it('a transform still running is no fade: the close does not wait on it', async () => {
      const slide = {
        transitionProperty: 'transform',
        finished: new Promise<void>(() => undefined),
      } as unknown as Animation;
      const { finished } = await closing(() => [slide]);
      await frame();
      expect(finished).toHaveLength(1);
    });

    it('where the engine has no animations to ask, the fade’s end event completes it', async () => {
      const { finished, fadeEnds } = await closing();
      await frame();
      expect(finished).toHaveLength(0);
      fadeEnds();
      expect(finished).toHaveLength(1);
    });
  });

  it('leaves a fresh scroller alone, resets a reused sheet and respects opt-out', async () => {
    const fixture = TestBed.createComponent(DockingBodyHost);
    fixture.detectChanges();
    const shell = fixture.debugElement.query(By.directive(UiModalSheet));
    const scroller: HTMLElement = shell.nativeElement.querySelector(
      '.modal-sheet__scroll',
    );
    const writes = vi.spyOn(scroller, 'scrollTop', 'set');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(writes).not.toHaveBeenCalled();
    fixture.destroy();

    const sheet = TestBed.createComponent(UiModalSheet);
    sheet.componentRef.setInput('sheetId', 'repeat');
    sheet.componentRef.setInput('labelledBy', 'repeat-title');
    sheet.componentRef.setInput('closeLabel', 'Close');
    const show = (value: boolean) => {
      sheet.componentRef.setInput('open', value);
      sheet.detectChanges();
    };
    show(true);
    const box: HTMLElement = sheet.nativeElement.querySelector(
      '.modal-sheet__scroll',
    );
    show(false);
    box.scrollTop = 48;
    show(true);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(box.scrollTop).toBe(0);
    show(false);
    box.scrollTop = 42;
    sheet.componentRef.setInput('resetScrollOnOpen', false);
    show(true);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(box.scrollTop).toBe(42);
    sheet.destroy();
  });

  describe('the chrome height the collapse timeline is inset by', () => {
    /** jsdom has no ResizeObserver; the shell only needs to be told once. */
    class FakeResizeObserver implements ResizeObserver {
      constructor(readonly callback: ResizeObserverCallback) {}
      observe(): void {
        this.callback([], this);
      }
      unobserve(): void {
        return;
      }
      disconnect(): void {
        return;
      }
    }

    beforeEach(() => {
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('publishes --modal-sheet-chrome-height on the scroller', async () => {
      await TestBed.configureTestingModule({
        imports: [UiModalSheet],
      }).compileComponents();
      const fixture = TestBed.createComponent(UiModalSheet);
      fixture.componentRef.setInput('sheetId', 'test-sheet');
      fixture.componentRef.setInput('labelledBy', 'test-title');
      fixture.componentRef.setInput('closeLabel', 'Close details');
      fixture.componentRef.setInput('open', true);
      fixture.detectChanges();
      await fixture.whenStable();

      const scroller: HTMLElement = fixture.nativeElement.querySelector(
        '.modal-sheet__scroll',
      );
      await new Promise((resolve) => requestAnimationFrame(resolve));
      // jsdom boxes have no layout: the figure is 0, the contract is its name.
      expect(
        scroller.style.getPropertyValue('--modal-sheet-chrome-height'),
      ).toBe('0px');
    });
  });
});

/*
 * THE TOP FADE RIDES THE TITLE'S TIMELINE (2026-09-28). jsdom runs no
 * scroll-driven animation, so the contract is held where it is written — in
 * this shell's stylesheet and in the header's, whose ranges it must meet:
 * the fade is full exactly when the compact title is.
 */
describe('modal-sheet.css · the top fade', () => {
  /** A stylesheet as the cascade reads it: comments out, whitespace folded. */
  function stylesheet(path: string): string {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the DS's own stylesheets.
    return readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
  }

  /** The body of the first block whose prelude is exactly `prelude`. */
  function block(source: string, prelude: string): string {
    const escaped = prelude.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    const head = new RegExp(`(?:^|[{};])\\s*${escaped}\\s*\\{`).exec(source);
    if (!head) throw new Error(`no block «${prelude}»`);
    const open = head.index + head[0].length;
    let depth = 1;
    for (let at = open; at < source.length; at += 1) {
      if (source.charAt(at) === '{') depth += 1;
      if (source.charAt(at) === '}' && (depth -= 1) === 0) {
        return source.slice(open, at);
      }
    }
    throw new Error(`unclosed block «${prelude}»`);
  }

  /** A leaf block's declarations, by property. */
  function declarations(body: string): Map<string, string> {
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

  /** The scroll-linked branch: supporting engines, motion allowed. */
  const scrollLinked = (source: string): string =>
    block(
      block(source, '@supports (animation-timeline: view())'),
      '@media (prefers-reduced-motion: no-preference)',
    );

  const css = stylesheet(resolve(__dirname, 'modal-sheet.css'));
  const header = stylesheet(
    resolve(__dirname, '../sheet-header/sheet-header.css'),
  );
  const headline = stylesheet(
    resolve(__dirname, '../sheet-headline/sheet-headline.css'),
  );

  /** The declarations of the plain `.modal-sheet__scroll` block that sets `name`. */
  const scrollerPublishing = (name: string): Map<string, string> | undefined =>
    [...css.matchAll(/(?<=^|[{};])\s*\.modal-sheet__scroll\s*\{([^{}]*)\}/g)]
      .map((match) => declarations(match[1] as string))
      .find((found) => found.has(name));

  it('ramps the fade on the headline timeline across the whole exit', () => {
    const fade = declarations(
      block(scrollLinked(css), '.modal-sheet__chrome::before'),
    );
    expect(fade.get('animation')).toBe(
      'ui-modal-sheet-chrome-fade linear both',
    );
    expect(fade.get('animation-timeline')).toBe('--ui-sheet-headline');
    expect(fade.get('animation-range')).toBe('exit 0% exit 100%');

    const keyframes = block(css, '@keyframes ui-modal-sheet-chrome-fade');
    expect(declarations(block(keyframes, 'from')).get('opacity')).toBe('0');
    expect(declarations(block(keyframes, 'to')).get('opacity')).toBe('1');
  });

  it('is full the moment the compact title is, and the large title is gone before it arrives', () => {
    const fadeRange = declarations(
      block(scrollLinked(css), '.modal-sheet__chrome::before'),
    ).get('animation-range');
    const headerBody = scrollLinked(block(header, '@layer sys-components'));
    const compactRange = declarations(
      block(headerBody, '.ui-sheet-header > [uititle]'),
    ).get('animation-range');
    const largeRange = declarations(
      block(headerBody, '[uisheetlargetitle]'),
    ).get('animation-range');
    // The headline's face leaves with its title, in its own sheet.
    const mediaRange = declarations(
      block(
        scrollLinked(block(headline, '@layer sys-components')),
        '.ui-sheet-headline[data-media] .ui-sheet-headline__media',
      ),
    ).get('animation-range');

    const [, fadeEnd] = fadeRange?.split(/ (?=exit)/) ?? [];
    const [compactStart, compactEnd] = compactRange?.split(/ (?=exit)/) ?? [];
    const [, largeEnd] = largeRange?.split(/ (?=exit)/) ?? [];
    const [, mediaEnd] = mediaRange?.split(/ (?=exit)/) ?? [];
    expect(compactEnd).toBe(fadeEnd);
    expect(largeEnd).toBe(compactStart);
    expect(mediaEnd).toBe(compactStart);
  });

  it('keeps the binary flips for engines without the timeline, off at rest', () => {
    expect(
      declarations(block(css, '.modal-sheet__chrome::before')).get('opacity'),
    ).toBe('0');
    // Keyed on the shell's own chrome, which mirrors its header's state.
    expect(
      declarations(
        block(css, '.modal-sheet__chrome[data-collapsed]::before'),
      ).get('opacity'),
    ).toBe('1');
    expect(css).not.toContain('.ui-sheet-header');
  });

  // Wave D r5 (2026-09-28): forced on for an always-titled bar, the fade
  // veiled the photo viewer's picture at rest — its 3rem overhang over the
  // hero's top 30 pt, with nothing scrolled. The title shows from rest; the
  // fade waits for the header's any-scroll collapse, as on every page.
  it('never lays the fade over an always-titled page at rest: the title shows, the fade waits for a scroll', () => {
    // The title shows from rest through the header's own modifier
    // (≙ `.navigationBarTitleDisplayMode(.inline)`); the shell names no
    // header part and keys its fade on nothing but the landed flag.
    expect(css).not.toContain('data-title-always');
    expect(css).not.toContain('[uititle]');
    expect(
      declarations(
        block(
          block(header, '@layer sys-components'),
          ".ui-sheet-header[data-title-display-mode='inline'] > [uititle]",
        ),
      ).get('opacity'),
    ).toBe('1');
  });

  /** A `linear-gradient(...)`'s colour stops, the direction dropped. */
  function gradientStops(value: string): string[] {
    const inner = /^linear-gradient\((.*)\)$/.exec(value)?.[1] ?? '';
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let at = 0; at < inner.length; at += 1) {
      const char = inner.charAt(at);
      if (char === '(') depth += 1;
      else if (char === ')') depth -= 1;
      else if (char === ',' && depth === 0) {
        parts.push(inner.slice(start, at).trim());
        start = at + 1;
      }
    }
    parts.push(inner.slice(start).trim());
    return parts.slice(1);
  }

  // Owner critique #1 (2026-09-28): spread over the bar AND the overhang,
  // the ramp was ≈40% at the bar's bottom edge, so at full fade a subline,
  // a capsule or a history row read through the ‹ ✕ chips and into the
  // compact title. The chrome's own box is the surface; the ramp starts at
  // its bottom edge.
  it('is the surface, solid, under the whole chrome — the ramp runs in the overhang only', () => {
    const fade = declarations(block(css, '.modal-sheet__chrome::before'));
    // The two lengths are the scroller's (the clear top reads them too);
    // the ::before inherits them and never redeclares them.
    expect(fade.has('--modal-sheet-fade-overhang')).toBe(false);
    expect(fade.has('--modal-sheet-fade-ramp')).toBe(false);
    const scroller = scrollerPublishing('--modal-sheet-fade-overhang');
    expect(scroller?.get('--modal-sheet-fade-overhang')).toBe('3rem');
    expect(scroller?.get('--modal-sheet-fade-ramp')).toBe('3rem');
    expect(fade.get('inset')).toBe(
      '0 0 calc(-1 * var(--modal-sheet-fade-overhang))',
    );
    const stops = gradientStops(fade.get('background') ?? '');
    expect(stops).toHaveLength(9);
    expect(stops[0]).toBe(
      'var(--sys-color-surface) calc(100% - var(--modal-sheet-fade-ramp))',
    );
    expect(stops.at(-1)).toBe('transparent 100%');
    // Every stop between sits INSIDE the ramp, none above the chrome's edge.
    for (const stop of stops.slice(1, -1)) {
      expect(stop).toMatch(
        /^color-mix\(in srgb, var\(--sys-color-surface\) \d+%, transparent\) calc\(100% - var\(--modal-sheet-fade-ramp\) \* 0\.\d+\)$/,
      );
    }
  });

  /**
   * The tight fade's rule: ONE rule, reached by a pinned section head and
   * by a body that asks for it. Its selectors, and its declarations.
   */
  function tightFade(): {
    readonly selectors: readonly string[];
    readonly variant: Map<string, string>;
  } {
    const found =
      /(?:^|[{};])\s*([^{};]*\[data-sheet-fade='tight'\][^{};]*)\{([^{}]*)\}/.exec(
        css,
      );
    if (!found) throw new Error('no rule names the tight fade');
    return {
      selectors: (found[1] as string).split(',').map((part) => part.trim()),
      variant: declarations(found[2] as string),
    };
  }

  it('keeps a pinned section head crisp: no overhang over it, the ramp inside the bar', () => {
    // On the scroller, so the clear top below it follows: nothing washes
    // under the chrome's edge there, so that edge IS the clear top. The
    // list whose heads pin asks for it (≙ `.scrollEdgeEffectStyle(.hard,
    // for: .top)`); the shell detects no section head.
    const { selectors, variant } = tightFade();
    expect(selectors).toEqual([
      ".modal-sheet__scroll:has([data-sheet-fade='tight'])",
    ]);
    expect(css).not.toContain('.ui-section-header');
    expect(variant.get('--modal-sheet-fade-overhang')).toBe('0px');
    expect(variant.get('--modal-sheet-fade-ramp')).toBe(
      'var(--sys-space-compact)',
    );
  });

  // Revision 3 (F32): the wallet's bar has no large title, so it collapses
  // on the first pixel of scroll, and the 3rem overhang switched on over
  // the orange pass at once. A body whose first object is a coloured
  // surface asks for the pinned head's fade: `data-sheet-fade="tight"`.
  it('gives a body that asks for it the same tight fade: the one hook', () => {
    const { selectors, variant } = tightFade();
    expect(selectors).toEqual([
      ".modal-sheet__scroll:has([data-sheet-fade='tight'])",
    ]);
    // One rule, so the two can never drift apart; and nothing else in the
    // shell names the hook.
    expect(css.match(/data-sheet-fade/g)).toHaveLength(1);
    expect([...variant.keys()]).toEqual([
      '--modal-sheet-fade-overhang',
      '--modal-sheet-fade-ramp',
    ]);
    // On the scroller, where the fade's ::before inherits the two lengths
    // and the clear top reads them: an anchor on such a page lands at the
    // chrome's own edge.
    expect(
      scrollerPublishing('--modal-sheet-clear-top')?.get(
        '--modal-sheet-clear-top',
      ),
    ).toContain('var(--modal-sheet-fade-overhang)');
  });

  it('lets a pinned search band ride the chrome’s own layer, over the fade', () => {
    const search = stylesheet(
      resolve(
        __dirname,
        '../../../navigation-and-search/search-fields/search-field.css',
      ),
    );
    const pinned = declarations(
      block(
        block(search, '@layer sys-components'),
        '.ui-search-field[data-pinned]',
      ),
    );
    expect(pinned.get('z-index')).toBe('var(--sys-layer-header)');
    expect(
      declarations(block(css, '.modal-sheet__chrome')).get('z-index'),
    ).toBe('var(--sys-layer-header)');
  });

  // Wave D r2 (2026-09-28): the «Лоялност» page's anchored heading was
  // scrolled flush to the chrome's bottom edge — inside the fade's 3rem
  // overhang — and arrived ghosted, with the focus on it. Wave D r5: a
  // scroll offset is whole pixels, so a heading at a .625 offset rounded
  // up and landed 0.375 px inside the fade — one pixel of slack, once.
  it('publishes the clear top: the chrome’s measured height plus its fade’s overhang, and a pixel for the scroll’s rounding', () => {
    const scroller = scrollerPublishing('--modal-sheet-clear-top');
    expect(scroller?.get('--modal-sheet-clear-top')).toBe(
      'calc(var(--modal-sheet-chrome-height, var(--control-size-large)) + var(--modal-sheet-fade-overhang) + 1px)',
    );
  });

  it('publishes one origin clearance for every control a page is pushed from', () => {
    // The clear top above (the chrome and its fade), a docked bar below:
    // the value seven feature stylesheets had copied by hand.
    const scroller = scrollerPublishing('--modal-sheet-origin-margin');
    expect(scroller?.get('--modal-sheet-origin-margin')).toBe(
      'var(--modal-sheet-clear-top) calc(var(--control-size-large) + var(--sys-space-regular) * 2)',
    );
  });

  it('gives a form dialog the comfortable gutter at regular widths, the set-piece keeps the fluid one', () => {
    // On the shell's own host, which every part inherits from.
    const regular = block(css, '@media (min-width: 761px)');
    expect(
      declarations(
        block(regular, "ui-modal-sheet[data-presentation-sizing='automatic']"),
      ).get('--modal-sheet-safe'),
    ).toBe('var(--sys-space-comfortable)');
    expect(
      declarations(block(css, 'ui-modal-sheet')).get('--modal-sheet-safe'),
    ).toBe('clamp(1.25rem, 4vw, 4rem)');
    expect(
      declarations(
        block(block(css, '@media (max-width: 760px)'), 'ui-modal-sheet'),
      ).get('--modal-sheet-safe'),
    ).toBe('1.1rem');
  });

  it('scopes the headline’s timeline on its own scroller, the common ancestor of the chrome and the headline', () => {
    expect(scrollerPublishing('timeline-scope')?.get('timeline-scope')).toBe(
      '--ui-sheet-headline',
    );
  });

  it('keys the receding scroller, fitted and full screen on its own part', () => {
    const stacked = block(css, '@supports selector(:popover-open)');
    expect(
      declarations(block(stacked, '.modal-sheet__scroll[data-covered]')).get(
        'transform',
      ),
    ).toBe('scale(0.96)');
    expect(
      declarations(block(css, '.modal-sheet__scroll[data-fitted]')).get(
        'block-size',
      ),
    ).toBe('auto');
    const full = declarations(
      block(css, '.modal-sheet__scroll[data-full-screen]'),
    );
    expect(full.get('block-size')).toBe('100%');
    // After the fitted rules, so it wins them at the same weight.
    expect(css.lastIndexOf('.modal-sheet__scroll[data-fitted]')).toBeLessThan(
      css.indexOf('.modal-sheet__scroll[data-full-screen]'),
    );
    expect(css).not.toContain('data-ui-sheet-stacked');
  });
});
