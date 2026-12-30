import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  UiSheetHeader,
  type UiSheetHeaderTitleDisplayMode,
  type UiSheetHeaderVisibility,
} from './sheet-header';

/**
 * Minimal IntersectionObserver double — jsdom has none, and the collapse
 * behavior only needs `observe` + the constructor-captured callback.
 */
class FakeIntersectionObserver implements IntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly scrollMargin: string = '0px';
  readonly thresholds: readonly number[] = [0];
  readonly observed: Element[] = [];

  constructor(
    readonly callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? '0px';
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }
  disconnect(): void {
    this.observed.length = 0;
  }
  unobserve(target: Element): void {
    this.observed.splice(this.observed.indexOf(target), 1);
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  emit(entry: Partial<IntersectionObserverEntry>): void {
    this.callback([entry as IntersectionObserverEntry], this);
  }
}

@Component({
  imports: [UiSheetHeader],
  // Inline overflow style so jsdom's getComputedStyle reports a scroll
  // container — the header's scroller discovery walks computed overflow-y.
  template: `<div data-testid="scroller" style="overflow-y: auto">
    <ui-sheet-header data-testid="header" [uiCollapsed]="collapsed()">
      <div uiTitle>Compact title</div>
      <button uiTrailing type="button">Close</button>
    </ui-sheet-header>
    @if (showSentinel()) {
      <h2 uiSheetLargeTitle>Large title</h2>
    }
  </div>`,
})
class HostComponent {
  readonly collapsed = signal<boolean | undefined>(undefined);
  readonly showSentinel = signal(true);
}

/**
 * The shell's real nesting: the bar inside a sticky chrome wrapper, the
 * scroller inside a surface that clips, inside a page that scrolls too.
 * The bar must find the NEAREST scroller: past the wrapper and the clip,
 * never as far as the page.
 */
@Component({
  imports: [UiSheetHeader],
  template: `<div data-testid="page" style="overflow-y: scroll">
    <div data-testid="surface" style="overflow-y: hidden">
      <div data-testid="scroller" style="overflow-y: auto">
        <div data-testid="chrome" style="overflow-y: clip">
          <ui-sheet-header data-testid="header">
            <div uiTitle>Compact title</div>
          </ui-sheet-header>
        </div>
        <h2 uiSheetLargeTitle>Large title</h2>
      </div>
    </div>
  </div>`,
})
class NestedHostComponent {}

/**
 * A PAGE the document scrolls (the analytics card screen): no ancestor
 * scrolls, the header heads its parent, the large title sits beside it.
 */
@Component({
  imports: [UiSheetHeader],
  template: `<main data-testid="page">
    <ui-sheet-header data-testid="header">
      <div uiTitle>Compact title</div>
    </ui-sheet-header>
    <h2 uiSheetLargeTitle>Large title</h2>
  </main>`,
})
class PageHostComponent {}

/** The same page, declared one — `uiPage`, no detection to wait for. */
@Component({
  imports: [UiSheetHeader],
  template: `<main>
    <ui-sheet-header uiPage data-testid="header">
      <div uiTitle>Compact title</div>
    </ui-sheet-header>
    <h2 uiSheetLargeTitle>Large title</h2>
  </main>`,
})
class DeclaredPageHostComponent {}

/**
 * The bar's own modifiers, written by its owner (the modal sheet writes all
 * three): ≙ `.navigationBarTitleDisplayMode`, `.toolbarBackgroundVisibility`
 * and `.presentationDragIndicator`.
 */
@Component({
  imports: [UiSheetHeader],
  template: `<ui-sheet-header
    data-testid="header"
    [uiTitleDisplayMode]="titleDisplayMode()"
    [uiBackgroundVisibility]="backgroundVisibility()"
    [uiDragIndicator]="dragIndicator()"
    [uiToolbarVisibility]="toolbarVisibility()"
    [uiCollapsed]="collapsed()"
  >
    <div uiTitle>Compact title</div>
  </ui-sheet-header>`,
})
class ModifiedHostComponent {
  readonly titleDisplayMode =
    signal<UiSheetHeaderTitleDisplayMode>('automatic');
  readonly backgroundVisibility = signal<UiSheetHeaderVisibility>('automatic');
  readonly dragIndicator = signal<UiSheetHeaderVisibility>('automatic');
  readonly toolbarVisibility = signal<UiSheetHeaderVisibility>('automatic');
  readonly collapsed = signal<boolean | undefined>(undefined);
}

/** One animation frame: the header starts observing after the first. */
const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

describe('UiSheetHeader', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    FakeIntersectionObserver.instances = [];
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const header = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="header"]');

  it('stamps the host class and renders the grabber as hidden decoration', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const el = header();
    expect(el.classList.contains('ui-sheet-header')).toBe(true);
    const grabber = el.querySelector('.ui-sheet-header__grabber');
    expect(grabber).not.toBeNull();
    expect(grabber?.getAttribute('aria-hidden')).toBe('true');
  });

  it('projects the [uiTitle] and [uiTrailing] slots as direct children', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const el = header();
    const title = el.querySelector(':scope > [uiTitle]');
    const trailing = el.querySelector(':scope > [uiTrailing]');
    expect(title?.textContent).toBe('Compact title');
    expect(trailing?.textContent).toBe('Close');
  });

  it('rests uncollapsed without IntersectionObserver support (jsdom guard)', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    expect(header().hasAttribute('data-collapsed')).toBe(false);
  });

  it('reports each landing and each rest through uiLandedChange, never the resting first state', async () => {
    const landings: boolean[] = [];
    const bar = fixture.debugElement.query(
      (node) => node.componentInstance instanceof UiSheetHeader,
    ).componentInstance as UiSheetHeader;
    bar.uiLandedChange.subscribe((landed) => landings.push(landed));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(landings).toEqual([]);

    fixture.componentInstance.collapsed.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(landings).toEqual([true]);

    // The same state again says nothing.
    fixture.componentInstance.collapsed.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(landings).toEqual([true]);

    fixture.componentInstance.collapsed.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(landings).toEqual([true, false]);
  });

  it('lets the uiCollapsed input drive data-collapsed outright', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.collapsed.set(true);
    fixture.detectChanges();
    expect(header().hasAttribute('data-collapsed')).toBe(true);

    fixture.componentInstance.collapsed.set(false);
    fixture.detectChanges();
    expect(header().hasAttribute('data-collapsed')).toBe(false);
  });

  describe('the bar’s own modifiers', () => {
    it('stamps nothing for the automatic defaults, so every bar draws as it did', () => {
      const modified = TestBed.createComponent(ModifiedHostComponent);
      modified.detectChanges();
      const bar: HTMLElement = modified.nativeElement.querySelector(
        '[data-testid="header"]',
      );
      expect(bar.hasAttribute('data-title-display-mode')).toBe(false);
      expect(bar.hasAttribute('data-background-visibility')).toBe(false);
      expect(bar.hasAttribute('data-drag-indicator')).toBe(false);
      expect(bar.hasAttribute('data-toolbar-visibility')).toBe(false);
    });

    it('stamps a hidden bar on its own host when the owner hides the toolbar', () => {
      const modified = TestBed.createComponent(ModifiedHostComponent);
      modified.componentInstance.toolbarVisibility.set('hidden');
      modified.detectChanges();
      const bar: HTMLElement = modified.nativeElement.querySelector(
        '[data-testid="header"]',
      );
      expect(bar.getAttribute('data-toolbar-visibility')).toBe('hidden');
    });

    it('stamps inline, a hidden background and a hidden grabber on its own host when the owner writes them', () => {
      const modified = TestBed.createComponent(ModifiedHostComponent);
      modified.componentInstance.titleDisplayMode.set('inline');
      modified.componentInstance.backgroundVisibility.set('hidden');
      modified.componentInstance.dragIndicator.set('hidden');
      modified.detectChanges();
      const bar: HTMLElement = modified.nativeElement.querySelector(
        '[data-testid="header"]',
      );
      expect(bar.getAttribute('data-title-display-mode')).toBe('inline');
      expect(bar.getAttribute('data-background-visibility')).toBe('hidden');
      expect(bar.getAttribute('data-drag-indicator')).toBe('hidden');
    });

    it('lets an owner read whether the bar has landed, from the same signal it stamps', () => {
      const modified = TestBed.createComponent(ModifiedHostComponent);
      modified.detectChanges();
      const bar = modified.debugElement.children[0]
        ?.componentInstance as UiSheetHeader;
      expect(bar.collapsed()).toBe(false);
      modified.componentInstance.collapsed.set(true);
      modified.detectChanges();
      expect(bar.collapsed()).toBe(true);
      expect(
        (modified.nativeElement as HTMLElement)
          .querySelector('[data-testid="header"]')
          ?.hasAttribute('data-collapsed'),
      ).toBe(true);
    });
  });

  describe('sentinel observation', () => {
    beforeEach(() => {
      vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    });

    it('observes the uiSheetLargeTitle sentinel inside the nearest scroller, minus the bar height', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      // The header observes a frame after its first render.
      await nextFrame();

      const observer = FakeIntersectionObserver.instances.at(-1);
      expect(observer).toBeDefined();
      expect(observer?.observed).toEqual([
        fixture.nativeElement.querySelector('[uiSheetLargeTitle]'),
      ]);
      expect(observer?.root).toBe(
        fixture.nativeElement.querySelector('[data-testid="scroller"]'),
      );
      // Top rootMargin subtracts the sticky bar so the crossing means
      // "slid under the bar" (0px here — jsdom boxes have no layout).
      expect(observer?.rootMargin).toMatch(/^-\d+px 0px 0px 0px$/);
    });

    it('heads a page when no ancestor scrolls: marks itself data-page and watches its large title against the viewport', async () => {
      fixture.destroy();
      const page = TestBed.createComponent(PageHostComponent);
      page.detectChanges();
      await page.whenStable();
      await nextFrame();
      page.detectChanges();
      const bar = page.nativeElement.querySelector(
        '[data-testid="header"]',
      ) as HTMLElement;
      expect(bar.hasAttribute('data-page')).toBe(true);
      const observer = FakeIntersectionObserver.instances.at(-1);
      expect(observer?.observed).toEqual([
        page.nativeElement.querySelector('[uiSheetLargeTitle]'),
      ]);
      // The viewport is the root.
      expect(observer?.root).toBeNull();
      observer?.emit({
        isIntersecting: false,
        boundingClientRect: { bottom: 0 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      page.detectChanges();
      expect(bar.hasAttribute('data-collapsed')).toBe(true);
      // A sheet's header is no page.
      const sheet = TestBed.createComponent(HostComponent);
      sheet.detectChanges();
      await sheet.whenStable();
      await nextFrame();
      sheet.detectChanges();
      expect(
        sheet.nativeElement
          .querySelector('[data-testid="header"]')
          ?.hasAttribute('data-page'),
      ).toBe(false);
    });

    it('collapses when the large title exits above the bar and expands when it returns', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      // The header observes a frame after its first render.
      await nextFrame();
      const observer = FakeIntersectionObserver.instances.at(-1);

      observer?.emit({
        isIntersecting: false,
        boundingClientRect: { bottom: 0 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(true);

      observer?.emit({
        isIntersecting: true,
        boundingClientRect: { bottom: 300 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(false);
    });

    it('ignores exits below the bar (scrolled past the end, not under the chrome)', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      const observer = FakeIntersectionObserver.instances.at(-1);

      observer?.emit({
        isIntersecting: false,
        boundingClientRect: { bottom: 900 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(false);
    });

    it('gives an explicit uiCollapsed input priority over observation', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      const observer = FakeIntersectionObserver.instances.at(-1);

      observer?.emit({
        isIntersecting: false,
        boundingClientRect: { bottom: 0 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      fixture.componentInstance.collapsed.set(false);
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(false);
    });

    // The walk is `nearestScroller` (ui/layout), the one the visits browser
    // shares; it moved up from this component, and answers as it did.
    it('finds its scroller with the shared walk: past a wrapper and a clip, never as far as the page', async () => {
      const nested = TestBed.createComponent(NestedHostComponent);
      nested.detectChanges();
      await nested.whenStable();
      // The header observes a frame after its first render.
      await nextFrame();
      const root: HTMLElement = nested.nativeElement;

      const observer = FakeIntersectionObserver.instances.at(-1);
      expect(observer?.root).toBe(
        root.querySelector('[data-testid="scroller"]'),
      );
      expect(observer?.observed).toEqual([
        root.querySelector('[uiSheetLargeTitle]'),
      ]);

      // Collapse follows that scroller's sentinel, as on the flat host.
      observer?.emit({
        isIntersecting: false,
        boundingClientRect: { bottom: 0 } as DOMRectReadOnly,
        rootBounds: { top: 52 } as DOMRectReadOnly,
      });
      nested.detectChanges();
      expect(
        root
          .querySelector('[data-testid="header"]')
          ?.hasAttribute('data-collapsed'),
      ).toBe(true);
    });

    it('where nothing above it scrolls, heads the page against the viewport — and the owner can still drive the bar', async () => {
      const scroller: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="scroller"]',
      );
      scroller.style.overflowY = 'visible';
      fixture.detectChanges();
      await fixture.whenStable();
      // The header observes a frame after its first render.
      await nextFrame();
      fixture.detectChanges();
      expect(header().hasAttribute('data-page')).toBe(true);
      expect(FakeIntersectionObserver.instances.at(-1)?.root).toBeNull();
      expect(header().hasAttribute('data-collapsed')).toBe(false);
      // The owner's flag still wins outright.
      fixture.componentInstance.collapsed.set(true);
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(true);
    });

    it('a declared page (`uiPage`) wears the page chrome on its first render, before any frame', () => {
      const page = TestBed.createComponent(DeclaredPageHostComponent);
      page.detectChanges();
      const bar: HTMLElement = page.nativeElement.querySelector(
        '[data-testid="header"]',
      );
      // No frame has run, so detection has not either: the input alone.
      expect(bar.hasAttribute('data-page')).toBe(true);
      expect(bar.hasAttribute('data-collapsed')).toBe(false);
    });

    it('falls back to scroll-position collapse when no sentinel is labelled', async () => {
      fixture.componentInstance.showSentinel.set(false);
      fixture.detectChanges();
      await fixture.whenStable();
      // The header observes a frame after its first render.
      await nextFrame();
      // The MutationObserver re-sync is async — flush it.
      await new Promise((resolve) => setTimeout(resolve));

      const scroller: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="scroller"]',
      );
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        value: 120,
      });
      scroller.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(true);

      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        value: 0,
      });
      scroller.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(header().hasAttribute('data-collapsed')).toBe(false);
    });
  });
});

/*
 * THE COLLAPSE, ONE TIMELINE (2026-09-28). jsdom runs no scroll-driven
 * animation, so the cross-fade is held where it is written: the timeline's
 * inset, the three ranges on it, and the keyframes they name. Playwright
 * measures the pixels (the wave-D sweep); these keep the numbers from
 * drifting apart again — the fade flipping at the bar's bottom while the
 * compact title followed the scroller's top is how the big name came to
 * ghost behind the chips.
 */
describe('sheet-header.css · the collapse', () => {
  const css = readFileSync(resolve(__dirname, 'sheet-header.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** The body of the first block whose prelude is exactly `prelude`. */
  function block(source: string, prelude: string): string {
    const escaped = prelude.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    const head = new RegExp(`(?:^|[{};])\\s*${escaped}\\s*\\{`).exec(source);
    if (!head) throw new Error(`no block «${prelude}» in sheet-header.css`);
    const open = head.index + head[0].length;
    let depth = 1;
    for (let at = open; at < source.length; at += 1) {
      if (source.charAt(at) === '{') depth += 1;
      if (source.charAt(at) === '}' && (depth -= 1) === 0) {
        return source.slice(open, at);
      }
    }
    throw new Error(`unclosed block «${prelude}» in sheet-header.css`);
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

  const layer = block(css, '@layer sys-components');
  const scrollLinked = block(
    block(layer, '@supports (animation-timeline: view())'),
    '@media (prefers-reduced-motion: no-preference)',
  );
  const scrollLinkedRule = (selector: string) =>
    declarations(block(scrollLinked, selector));

  it('names the timeline on the large title and insets it to the bar’s bottom edge', () => {
    const title = declarations(block(layer, '[uisheetlargetitle]'));
    expect(title.get('view-timeline-name')).toBe('--ui-sheet-headline');
    expect(title.get('view-timeline-inset')).toBe(
      'var(--modal-sheet-chrome-height, var(--control-size-large)) auto',
    );
  });

  it('wraps every large title in balanced lines and never cuts it (wave D r5: «Минали сезони и» / «събития»)', () => {
    const title = declarations(block(layer, '[uisheetlargetitle]'));
    expect(title.get('text-wrap')).toBe('balance');
    // A long word must also fit its parent grid at 200% text.
    expect(title.get('overflow-wrap')).toBe('anywhere');
  });

  it('fades the large title out over the first half of the exit (the headline’s face fades in its own sheet)', () => {
    const out = scrollLinkedRule('[uisheetlargetitle]');
    expect(out.get('animation')).toBe('ui-sheet-headline-out linear both');
    expect(out.get('animation-timeline')).toBe('--ui-sheet-headline');
    expect(out.get('animation-range')).toBe('exit 0% exit 50%');
    expect(layer).not.toContain('ui-sheet-headline__media');
  });

  it('brings the compact title in over the second half, so two names never show at once', () => {
    const compact = scrollLinkedRule('.ui-sheet-header > [uititle]');
    expect(compact.get('animation')).toBe(
      'ui-sheet-header-title-in linear both',
    );
    expect(compact.get('animation-timeline')).toBe('--ui-sheet-headline');
    expect(compact.get('animation-range')).toBe('exit 50% exit 100%');
  });

  it('lands the non-modal bar across the whole exit', () => {
    const bar = scrollLinkedRule('.ui-sheet-header');
    expect(bar.get('animation')).toBe('ui-sheet-header-chrome-in linear both');
    expect(bar.get('animation-timeline')).toBe('--ui-sheet-headline');
    expect(bar.get('animation-range')).toBe('exit 0% exit 100%');
    // Where the owner hid the bar's background (the modal shell, whose
    // fade owns the separation) its own chrome stays off, landed or not.
    const hidden = declarations(
      block(
        layer,
        ".ui-sheet-header[data-background-visibility='hidden'], .ui-sheet-header[data-background-visibility='hidden'][data-collapsed]",
      ),
    );
    expect(hidden.get('animation')).toBe('none');
    expect(hidden.get('background-color')).toBe('transparent');
    expect(hidden.get('border-block-end-color')).toBe('transparent');
  });

  it('keys every look on its own host: no shell’s part, no surface around it', () => {
    expect(layer).not.toContain('modal-sheet__');
    expect(layer).not.toContain('ui-sheet__surface');
    // The timeline's scope is the owner's to declare on its own element.
    expect(layer).not.toContain('timeline-scope');
    // The legacy owner-stamped title flip has no stamper left.
    expect(layer).not.toContain('[data-visible]');
  });

  it('shows the compact title from rest in inline mode, and hides the grabber where the owner says so', () => {
    const inline = declarations(
      block(
        layer,
        ".ui-sheet-header[data-title-display-mode='inline'] > [uititle]",
      ),
    );
    expect(inline.get('opacity')).toBe('1');
    expect(inline.get('transform')).toBe('translateY(0)');
    expect(
      declarations(
        block(
          layer,
          ".ui-sheet-header[data-page] > .ui-sheet-header__grabber, .ui-sheet-header[data-drag-indicator='hidden'] > .ui-sheet-header__grabber",
        ),
      ).get('display'),
    ).toBe('none');
  });

  it('takes the row away and keeps the grabber’s band where the owner hides the toolbar, in the drag media', () => {
    const hidden = declarations(
      block(
        block(layer, '@media (max-width: 760px)'),
        ".ui-sheet-header[data-toolbar-visibility='hidden']",
      ),
    );
    expect(hidden.get('min-block-size')).toBe(
      'calc(var(--sys-space-unit) * 4)',
    );
    expect(hidden.get('padding-block')).toBe('0');
  });

  it('takes the whole bar away where no grabber shows: wider than the drag media, on a page, with the drag indicator hidden', () => {
    // ≙ `.toolbarVisibility(.hidden, for: .navigationBar)`, which hides the
    // bar at every size class: a centred dialog keeps no empty 52 row.
    const wide = declarations(
      block(
        block(layer, '@media (min-width: 761px)'),
        ".ui-sheet-header[data-toolbar-visibility='hidden']",
      ),
    );
    expect(wide.get('display')).toBe('none');
    const noGrabber = declarations(
      block(
        layer,
        ".ui-sheet-header[data-toolbar-visibility='hidden']:is([data-page], [data-drag-indicator='hidden'])",
      ),
    );
    expect(noGrabber.get('display')).toBe('none');
  });

  it('draws none of the bar’s slots where the owner hides the toolbar, at any width', () => {
    const slots = declarations(
      block(
        layer,
        ".ui-sheet-header[data-toolbar-visibility='hidden'] > :is([uileading], [uititle], [uitrailing])",
      ),
    );
    expect(slots.get('display')).toBe('none');
  });

  it('publishes the room under a page’s bar on :root: its standing height and the fade’s 3rem', () => {
    expect(
      declarations(block(layer, ':root')).get('--ui-sheet-header-clearance'),
    ).toBe(
      'calc(var(--control-size-regular) + 2 * var(--sys-space-compact) + 3rem)',
    );
    // The fade the clearance keeps room for hangs exactly 3rem below the bar.
    expect(
      declarations(block(layer, '.ui-sheet-header[data-page]::before')).get(
        'inset',
      ),
    ).toBe('0 0 -3rem');
  });

  it('centres a shown page title — landed, or inline from rest — between equal, zero-floored sides (≙ UINavigationBar)', () => {
    expect(
      declarations(
        block(
          layer,
          ".ui-sheet-header[data-page]:is([data-collapsed], [data-title-display-mode='inline'])",
        ),
      ).get('grid-template-columns'),
    ).toBe('minmax(0, 1fr) auto minmax(0, 1fr)');
    // At rest the sides keep their content's floor: an item keeps its room.
    expect(
      declarations(block(layer, '.ui-sheet-header')).get(
        'grid-template-columns',
      ),
    ).toBe('1fr auto 1fr');
  });

  it('defines every keyframe the ranges name, the exit fading 1 → 0', () => {
    const out = block(layer, '@keyframes ui-sheet-headline-out');
    expect(declarations(block(out, 'from')).get('opacity')).toBe('1');
    expect(declarations(block(out, 'to')).get('opacity')).toBe('0');
    const titleIn = block(layer, '@keyframes ui-sheet-header-title-in');
    expect(declarations(block(titleIn, 'from')).get('opacity')).toBe('0');
    expect(declarations(block(titleIn, 'to')).get('opacity')).toBe('1');
    expect(block(layer, '@keyframes ui-sheet-header-chrome-in')).toContain(
      'background-color: var(--sys-color-surface)',
    );
  });
});
