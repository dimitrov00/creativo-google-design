import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiSheet,
  type UiSheetPresentationBackground,
  type UiSheetPresentationSizing,
} from './sheet';
import { UiSheetBehavior } from './sheet-behavior';
import { UiSheetPresentations } from './sheet-presentations';

@Component({
  imports: [UiSheet],
  template: `<ui-sheet
    [uiIsPresented]="open()"
    [uiClosing]="closing()"
    [uiPlacement]="'end'"
    [uiPresentationSizing]="sizing()"
    [uiPresentationBackground]="background()"
    [uiFullScreen]="fullScreen()"
    data-testid="sheet"
    >content</ui-sheet
  >`,
})
class HostComponent {
  open = signal(false);
  closing = signal(false);
  sizing = signal<UiSheetPresentationSizing>('automatic');
  background = signal<UiSheetPresentationBackground>('automatic');
  fullScreen = signal(false);
}

/** A sheet at its default, bottom placement. */
@Component({
  imports: [UiSheet],
  template: `<ui-sheet [uiIsPresented]="open()">content</ui-sheet>`,
})
class BottomHostComponent {
  open = signal(false);
}

describe('UiSheet', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('writes placement as a data-* attribute and role="dialog", omitting data-presented/aria-modal by default', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.classList.contains('ui-sheet')).toBe(true);
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.getAttribute('data-placement')).toBe('end');
    expect(el.getAttribute('data-presented')).toBeNull();
    expect(el.getAttribute('aria-modal')).toBeNull();
  });

  it('writes data-presented and aria-modal="true" when uiIsPresented is true', () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.getAttribute('data-presented')).toBe('');
    expect(el.getAttribute('aria-modal')).toBe('true');
  });

  it('tells the app’s record it is up only while presented at the bottom placement, so what floats over it never reads its stamps', () => {
    const record = TestBed.inject(UiSheetPresentations);
    // The host presents at `end`, the trailing drawer: no bottom card.
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(record.bottomSheetUp()).toBe(false);

    const bottom = TestBed.createComponent(BottomHostComponent);
    bottom.detectChanges();
    expect(record.bottomSheetUp()).toBe(false);
    bottom.componentInstance.open.set(true);
    bottom.detectChanges();
    expect(record.bottomSheetUp()).toBe(true);
    bottom.componentInstance.open.set(false);
    bottom.detectChanges();
    expect(record.bottomSheetUp()).toBe(false);
    // Gone while up, it takes its word back.
    bottom.componentInstance.open.set(true);
    bottom.detectChanges();
    bottom.destroy();
    expect(record.bottomSheetUp()).toBe(false);
  });

  it('writes the default sizing as data-presentation-sizing="automatic"', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.getAttribute('data-presentation-sizing')).toBe('automatic');
  });

  it('writes data-presentation-sizing="page" for the wide set-piece', () => {
    fixture.componentInstance.sizing.set('page');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.getAttribute('data-presentation-sizing')).toBe('page');
  });

  it('writes data-presentation-sizing="fitted" for a surface that hugs its content (≙ .presentationSizing(.fitted))', () => {
    fixture.componentInstance.sizing.set('fitted');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.getAttribute('data-presentation-sizing')).toBe('fitted');
  });

  it('writes data-presentation-background="clear" only for a clear presentation (≙ .presentationBackground(.clear))', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.hasAttribute('data-presentation-background')).toBe(false);
    fixture.componentInstance.background.set('clear');
    fixture.detectChanges();
    expect(el.getAttribute('data-presentation-background')).toBe('clear');
  });

  it('stamps data-dragging on its own host while its behavior drags the surface, and drops it when the drag ends', () => {
    // The drag is gated to the bottom sheet's media; jsdom has no
    // matchMedia, so the window the behavior asks answers yes.
    const view = document.defaultView as Window;
    const matchMedia = view.matchMedia;
    view.matchMedia = () => ({ matches: true }) as MediaQueryList;
    try {
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="sheet"]',
      );
      const behavior = fixture.debugElement
        .query(By.css('[data-testid="sheet"]'))
        .injector.get(UiSheetBehavior);
      const handle = {
        setPointerCapture: () => undefined,
        hasPointerCapture: () => false,
        releasePointerCapture: () => undefined,
      };
      const surface = el.querySelector('.ui-sheet__surface');
      expect(el.hasAttribute('data-dragging')).toBe(false);

      behavior.onDragStart({
        button: 0,
        pointerId: 1,
        clientY: 0,
        target: surface,
        currentTarget: handle,
      } as unknown as PointerEvent);
      fixture.detectChanges();
      expect(el.hasAttribute('data-dragging')).toBe(true);

      let dismissals = 0;
      behavior.uiSheetDismissed.subscribe(() => dismissals++);
      const pointer = { pointerId: 1, currentTarget: handle, target: surface };
      const move = {
        ...pointer,
        clientY: 165,
        preventDefault: () => undefined,
      } as unknown as PointerEvent;
      behavior.onDragMove(move);
      behavior.onDragEnd({
        ...pointer,
        type: 'pointercancel',
      } as unknown as PointerEvent);
      fixture.detectChanges();
      expect(el.hasAttribute('data-dragging')).toBe(false);
      expect(dismissals).toBe(0);

      behavior.onDragStart({
        ...pointer,
        button: 0,
        clientY: 0,
      } as unknown as PointerEvent);
      behavior.onDragMove(move);
      behavior.onDragEnd({
        ...pointer,
        type: 'pointerup',
      } as unknown as PointerEvent);
      expect(dismissals).toBe(1);
    } finally {
      view.matchMedia = matchMedia;
    }
  });

  it('gives the first focus to its own surface on open when the content marks no field', async () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector(
        '[data-testid="sheet"] > .ui-sheet__surface',
      ),
    );
  });

  it('writes data-full-screen only for a full-screen cover', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="sheet"]',
    );
    expect(el.hasAttribute('data-full-screen')).toBe(false);
    fixture.componentInstance.fullScreen.set(true);
    fixture.detectChanges();
    expect(el.hasAttribute('data-full-screen')).toBe(true);
  });

  it('restores the original scroll and gutter after overlapping sheets exit out of order', () => {
    const next = TestBed.createComponent(BottomHostComponent);
    const { overflow, paddingRight } = document.body.style;
    try {
      document.body.style.overflow = 'auto';
      document.body.style.paddingRight = '3px';
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      next.componentInstance.open.set(true);
      next.detectChanges();
      fixture.destroy();
      expect(document.body.style.overflow).toBe('hidden');
      next.destroy();
      expect(document.body.style.overflow).toBe('auto');
      expect(document.body.style.paddingRight).toBe('3px');
    } finally {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    }
  });

  it('keeps the modal environment active while uiClosing is true', () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('hidden');

    // Owner starts its exit transition: open flips off, closing flips on —
    // the behavior's environment (body scroll lock) must stay active.
    fixture.componentInstance.open.set(false);
    fixture.componentInstance.closing.set(true);
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe('hidden');

    // Exit transition done — environment releases.
    fixture.componentInstance.closing.set(false);
    fixture.detectChanges();
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('gives the first focus to a field the content marks data-sheet-autofocus', async () => {
    @Component({
      imports: [UiSheet],
      template: `<ui-sheet [uiIsPresented]="open()"
        ><input data-testid="plain" /><input
          data-testid="marked"
          data-sheet-autofocus
      /></ui-sheet>`,
    })
    class MarkedHost {
      open = signal(false);
    }
    const marked = TestBed.createComponent(MarkedHost);
    marked.detectChanges();

    marked.componentInstance.open.set(true);
    marked.detectChanges();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(document.activeElement).toBe(
      marked.nativeElement.querySelector('[data-testid="marked"]'),
    );
    marked.destroy();
  });

  it('focuses a composite field directly and ignores an interrupted open', async () => {
    @Component({
      imports: [UiSheet],
      template: `<ui-sheet [uiIsPresented]="open()">
        <div data-sheet-autofocus>
          <input disabled /><input type="hidden" /><input type="search" />
        </div>
      </ui-sheet>`,
    })
    class SearchHost {
      open = signal(false);
    }
    const search = TestBed.createComponent(SearchHost);
    search.detectChanges();
    const host: HTMLElement = search.nativeElement;
    const field = host.querySelector<HTMLInputElement>('input[type=search]')!;
    const surface = host.querySelector<HTMLElement>('.ui-sheet__surface')!;
    const focused = vi.spyOn(surface, 'focus');
    const edit = vi.spyOn(field, 'focus');
    const open = (value: boolean) => {
      search.componentInstance.open.set(value);
      search.detectChanges();
    };
    open(true);
    open(false);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(edit).not.toHaveBeenCalled();
    open(true);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(field);
    expect(edit).toHaveBeenCalledTimes(1);
    expect(focused).not.toHaveBeenCalled();
    search.destroy();
  });

  it('projects content inside a .ui-sheet__surface wrapper', () => {
    fixture.detectChanges();
    const surface: HTMLElement =
      fixture.nativeElement.querySelector('.ui-sheet__surface');
    expect(surface).toBeTruthy();
    expect(surface.textContent?.trim()).toBe('content');
  });

  describe('stacked on another sheet', () => {
    @Component({
      imports: [UiSheet],
      template: `<ui-sheet [uiIsPresented]="true" data-testid="outer">
        <ui-sheet [uiIsPresented]="inner()" data-testid="inner">card</ui-sheet>
      </ui-sheet>`,
    })
    class StackedHost {
      inner = signal(false);
    }

    it('covers the sheet it stands in once however often it says so, and a sheet that never rose uncovers nothing', async () => {
      @Component({
        imports: [UiSheet],
        template: `<ui-sheet [uiIsPresented]="true" data-testid="outer">
          <ui-sheet
            [uiIsPresented]="first()"
            [uiClosing]="firstClosing()"
            data-testid="first"
            >card</ui-sheet
          >
          @if (second()) {
            <ui-sheet [uiIsPresented]="false" data-testid="second"
              >never up</ui-sheet
            >
          }
        </ui-sheet>`,
      })
      class CoverHost {
        first = signal(false);
        firstClosing = signal(false);
        second = signal(true);
      }
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [CoverHost],
      }).compileComponents();
      const host = TestBed.createComponent(CoverHost);
      host.detectChanges();
      const outer = host.debugElement.query(By.css('[data-testid="outer"]'))
        .componentInstance as UiSheet;
      const surface = (host.nativeElement as HTMLElement).querySelector(
        '[data-testid="outer"] > .ui-sheet__surface',
      );
      expect(outer.covered()).toBe(false);

      // Up, then re-presented in the middle of its own exit: two raises,
      // one sheet.
      host.componentInstance.first.set(true);
      host.detectChanges();
      host.componentInstance.first.set(false);
      host.componentInstance.firstClosing.set(true);
      host.detectChanges();
      host.componentInstance.first.set(true);
      host.componentInstance.firstClosing.set(false);
      host.detectChanges();
      expect(outer.covered()).toBe(true);
      expect(surface?.hasAttribute('data-ui-sheet-stacked')).toBe(true);

      // A stacked sheet that never rose goes: the cover stays.
      host.componentInstance.second.set(false);
      host.detectChanges();
      expect(outer.covered()).toBe(true);

      // Down once: uncovered.
      host.componentInstance.first.set(false);
      host.detectChanges();
      expect(outer.covered()).toBe(false);
      expect(surface?.hasAttribute('data-ui-sheet-stacked')).toBe(false);
      host.destroy();
    });

    it('rises into the top layer when it opens on its first render, a popover before it asks', async () => {
      @Component({
        imports: [UiSheet],
        template: `<ui-sheet [uiIsPresented]="true" data-testid="outer">
          @if (inner()) {
            <ui-sheet [uiIsPresented]="true" data-testid="inner">card</ui-sheet>
          }
        </ui-sheet>`,
      })
      class FirstRenderHost {
        inner = signal(false);
      }
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [FirstRenderHost],
      }).compileComponents();
      // jsdom has no top layer: the browser's own check stands in — only
      // an element that is a popover may rise, and it is up after.
      const asked: (string | null)[] = [];
      const up = new Set<Element>();
      const proto = HTMLElement.prototype as {
        showPopover?: () => void;
        matches: (selector: string) => boolean;
      };
      const matches = Object.getOwnPropertyDescriptor(
        Element.prototype,
        'matches',
      );
      Object.defineProperty(HTMLElement.prototype, 'showPopover', {
        configurable: true,
        value(this: HTMLElement) {
          const popover = this.getAttribute('popover');
          asked.push(popover);
          if (popover === null) {
            throw new DOMException('not a popover', 'NotSupportedError');
          }
          up.add(this);
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'matches', {
        configurable: true,
        value(this: HTMLElement, selector: string) {
          return selector === ':popover-open'
            ? up.has(this)
            : (matches?.value as (s: string) => boolean).call(this, selector);
        },
      });
      try {
        const stacked = TestBed.createComponent(FirstRenderHost);
        stacked.detectChanges();
        stacked.componentInstance.inner.set(true);
        stacked.detectChanges();
        await stacked.whenStable();
        expect(asked).toEqual(['manual']);
        const inner = (stacked.nativeElement as HTMLElement).querySelector(
          '[data-testid="inner"]',
        );
        expect(inner !== null && up.has(inner)).toBe(true);
        stacked.destroy();
      } finally {
        delete proto.showPopover;
        delete (proto as { matches?: unknown }).matches;
      }
    });

    it('marks the surface it is declared in while it is up, presents as a manual popover, and keeps its Escape to itself', async () => {
      // The outer `beforeEach` already built a module around the plain
      // host; this host needs its own.
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [StackedHost],
      }).compileComponents();
      const stacked = TestBed.createComponent(StackedHost);
      stacked.detectChanges();
      const host: HTMLElement = stacked.nativeElement;
      const outerSurface = host.querySelector(
        '[data-testid="outer"] > .ui-sheet__surface',
      );
      const inner = host.querySelector('[data-testid="inner"]');
      // Found once the tree is built: the inner is projected into the
      // outer's surface after its own constructor ran.
      expect(inner?.getAttribute('data-stacked')).toBe('');
      expect(inner?.getAttribute('popover')).toBe('manual');
      expect(outerSurface?.hasAttribute('data-ui-sheet-stacked')).toBe(false);

      stacked.componentInstance.inner.set(true);
      stacked.detectChanges();
      expect(outerSurface?.hasAttribute('data-ui-sheet-stacked')).toBe(true);

      // Escape on the inner surface asks the inner alone; the outer never
      // hears the key.
      let outerHeard = 0;
      host
        .querySelector('[data-testid="outer"]')
        ?.addEventListener('keydown', () => (outerHeard += 1));
      inner
        ?.querySelector('.ui-sheet__surface')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
      expect(outerHeard).toBe(0);

      stacked.componentInstance.inner.set(false);
      stacked.detectChanges();
      expect(outerSurface?.hasAttribute('data-ui-sheet-stacked')).toBe(false);
    });
  });
});

/*
 * The sheet's own parts, held where they are written: jsdom runs neither
 * the cascade's layers nor transitions, so these pin the rules (the
 * browser sweep measures the pixels).
 */
describe('sheet.css', () => {
  const css = readFileSync(resolve(__dirname, 'sheet.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  /** The body of the first block whose prelude is exactly `prelude`. */
  function block(source: string, prelude: string): string {
    const escaped = prelude.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    const head = new RegExp(`(?:^|[{};])\\s*${escaped}\\s*\\{`).exec(source);
    if (!head) throw new Error(`no block «${prelude}» in sheet.css`);
    const open = head.index + head[0].length;
    let depth = 1;
    for (let at = open; at < source.length; at += 1) {
      if (source.charAt(at) === '{') depth += 1;
      if (source.charAt(at) === '}' && (depth -= 1) === 0) {
        return source.slice(open, at);
      }
    }
    throw new Error(`unclosed block «${prelude}» in sheet.css`);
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
  const rule = (selector: string) => declarations(block(layer, selector));

  it('hides a closed sheet once its fade is over, and shows an opening one at once', () => {
    const closed = rule('.ui-sheet');
    expect(closed.get('visibility')).toBe('hidden');
    // The switch waits out the scrim's fade on the way down…
    expect(closed.get('transition')).toBe(
      'opacity var(--sys-motion-duration-regular) var(--sys-motion-ease-standard), visibility var(--sys-motion-duration-regular)',
    );
    // …and is instant on the way up (the opening rule transitions opacity
    // alone), so focus lands on the next frame.
    const open = rule('.ui-sheet[data-presented]');
    expect(open.get('visibility')).toBe('visible');
    expect(open.get('transition')).toBe(
      'opacity var(--sys-motion-duration-regular) var(--sys-motion-ease-standard)',
    );
    // A full-screen cover is instant both ways.
    expect(rule('.ui-sheet[data-full-screen]').get('transition')).toBe('none');
  });

  it('declares the one inline gutter on its host, where an owner composing it sets its own', () => {
    expect(rule('.ui-sheet').get('--ui-sheet-inset')).toBe(
      'var(--sys-space-comfortable)',
    );
    const surface = rule('.ui-sheet__surface');
    expect(surface.has('--ui-sheet-inset')).toBe(false);
    expect(surface.get('padding')).toBe(
      'var(--sys-space-comfortable) var(--ui-sheet-inset)',
    );
  });

  it('publishes the ground a bottom bar fades into and whether it is covered, on its own surface', () => {
    const surface = rule('.ui-sheet__surface');
    expect(surface.get('--ui-action-bar-scrim')).toBe(
      'var(--sys-color-surface)',
    );
    expect(surface.get('--ui-sheet-covered')).toBe('0');
    expect(
      rule('.ui-sheet__surface[data-ui-sheet-stacked]').get(
        '--ui-sheet-covered',
      ),
    ).toBe('1');
  });

  it('follows the finger while presented, and drops the transition while a drag is stamped', () => {
    expect(
      rule('.ui-sheet[data-presented] .ui-sheet__surface').get('transform'),
    ).toBe('translateY(var(--ui-sheet-drag-y, 0px))');
    expect(
      rule('.ui-sheet[data-dragging] > .ui-sheet__surface').get('transition'),
    ).toBe('none');
    // Each sheet starts from its own offset: one stacked inside never
    // inherits the drag the behavior writes on the outer surface.
    expect(rule('.ui-sheet').get('--ui-sheet-drag-y')).toBe('0px');
  });

  it('keeps its own presentation modifiers to itself: a sheet stacked inside its surface keeps its own (≙ a modifier on one presentation)', () => {
    // The surface is the host's own child; a descendant combinator would
    // also reach the surface of every sheet declared inside this one.
    for (const attribute of [
      'data-dragging',
      "data-presentation-sizing='fitted'",
      "data-presentation-background='clear'",
    ]) {
      expect(layer).not.toContain(`[${attribute}] .ui-sheet__surface`);
      expect(layer).toContain(`[${attribute}]`);
    }
  });

  it('centres the bottom card at every width, not only past the regular breakpoint', () => {
    expect(
      rule(".ui-sheet[data-placement='bottom']").get('justify-content'),
    ).toBe('center');
    const regular = block(layer, '@media (min-width: 761px)');
    expect(
      declarations(block(regular, ".ui-sheet[data-placement='bottom']")).has(
        'justify-content',
      ),
    ).toBe(false);
  });

  it('hugs its content when fitted, and draws no surface when clear', () => {
    const fittedEverywhere =
      ".ui-sheet[data-presentation-sizing='fitted']:where([data-placement='center'], [data-placement='end']) > .ui-sheet__surface";
    const fitted = rule(fittedEverywhere);
    expect(fitted.get('inline-size')).toBe('fit-content');
    expect(fitted.get('max-inline-size')).toBe('none');
    const clearSelector =
      ".ui-sheet[data-presentation-background='clear'] > .ui-sheet__surface";
    const clear = rule(clearSelector);
    expect(clear.get('background')).toBe('none');
    expect(clear.get('box-shadow')).toBe('none');
    expect(clear.get('padding')).toBe('0');
    // Both after the placement rules they outrank at equal weight; full
    // screen still last of all.
    const at = (selector: string) => layer.indexOf(`${selector} {`);
    const center = at(".ui-sheet[data-placement='center'] .ui-sheet__surface");
    expect(at(fittedEverywhere)).toBeGreaterThan(center);
    expect(at(clearSelector)).toBeGreaterThan(center);
    expect(
      at('.ui-sheet[data-full-screen] .ui-sheet__surface'),
    ).toBeGreaterThan(at(clearSelector));
  });

  it('fits the bottom card only at regular width: at compact width it spans the screen, as an iPhone sheet does', () => {
    // The rule that holds at every width names the centred dialog and the
    // trailing drawer, never the bottom card…
    const compact = layer.indexOf(
      ".ui-sheet[data-presentation-sizing='fitted']:where(",
    );
    expect(compact).toBeGreaterThan(-1);
    const prelude = layer.slice(compact, layer.indexOf('{', compact));
    expect(prelude).not.toContain("'bottom'");
    // …and past the regular breakpoint every placement hugs, after the
    // placement rules and before full screen.
    const regular = layer.indexOf(
      ".ui-sheet[data-presentation-sizing='fitted'] > .ui-sheet__surface {",
    );
    const media = layer.lastIndexOf('@media (min-width: 761px) {', regular);
    expect(media).toBeGreaterThan(compact);
    const fitted = declarations(
      block(
        layer.slice(media),
        ".ui-sheet[data-presentation-sizing='fitted'] > .ui-sheet__surface",
      ),
    );
    expect(fitted.get('inline-size')).toBe('fit-content');
    expect(fitted.get('max-inline-size')).toBe('none');
    expect(
      layer.indexOf('.ui-sheet[data-full-screen] .ui-sheet__surface'),
    ).toBeGreaterThan(regular);
  });
});
