import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UI_CHOICE_TILE_MIN_SCALE,
  UiChoiceTiles,
  choiceTileScale,
  type UiChoiceTile,
} from './choice-tiles';

@Component({
  imports: [UiChoiceTiles],
  template: `
    <ui-choice-tiles
      [uiTiles]="tiles"
      [uiSelectedId]="selected()"
      uiLabel="Бакшиш"
      (uiPicked)="picked.push($event); selected.set($event)"
    />
  `,
})
class Host {
  tiles: readonly UiChoiceTile[] = [
    { id: 'none', label: 'Без', testId: 'tile-none' },
    { id: '200', label: '2,00 €', detail: '14 %', testId: 'tile-200' },
    { id: 'off', label: '9,00 €', disabled: true, testId: 'tile-off' },
    {
      id: 'up',
      label: 'до 15,00 €',
      detail: '+0,50 €',
      size: 'large',
      testId: 'tile-up',
    },
    { id: 'other', label: 'Друга сума', size: 'wide', testId: 'tile-other' },
  ];
  readonly selected = signal<string | null>('none');
  picked: string[] = [];
}

async function render() {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const q = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return { fixture, host, q };
}

describe('UiChoiceTiles', () => {
  it('is a radio group of tiles: one checked, the detail beneath the label, a pick reported', async () => {
    const { fixture, host, q } = await render();
    const group = host.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Бакшиш');
    expect(q('tile-none')?.getAttribute('role')).toBe('radio');
    expect(q('tile-none')?.getAttribute('aria-checked')).toBe('true');
    expect(q('tile-none')?.hasAttribute('data-selected')).toBe(true);
    expect(q('tile-200')?.getAttribute('aria-checked')).toBe('false');
    expect(
      q('tile-200')
        ?.querySelector('.ui-choice-tile__label')
        ?.textContent?.trim(),
    ).toBe('2,00 €');
    expect(
      q('tile-200')
        ?.querySelector('.ui-choice-tile__detail')
        ?.textContent?.trim(),
    ).toBe('14 %');
    expect(q('tile-none')?.querySelector('.ui-choice-tile__detail')).toBeNull();
    // Every tile carries the house interactive grammar, so hover and press
    // read like the rows and cards around it.
    expect(q('tile-200')?.hasAttribute('data-interactive')).toBe(true);

    q('tile-200')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['200']);
    expect(q('tile-200')?.getAttribute('aria-checked')).toBe('true');
    expect(q('tile-none')?.getAttribute('aria-checked')).toBe('false');

    // A disabled tile is shown, not removed, and picks nothing.
    expect((q('tile-off') as HTMLButtonElement).disabled).toBe(true);
    q('tile-off')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['200']);
  });

  it('stamps each tile with its size for the bento, and the grid with its columns', async () => {
    const { host, q } = await render();
    expect(q('tile-200')?.getAttribute('data-size')).toBe('regular');
    expect(q('tile-up')?.getAttribute('data-size')).toBe('large');
    expect(q('tile-other')?.getAttribute('data-size')).toBe('wide');
    const grid = host.querySelector<HTMLElement>('[role="radiogroup"]');
    expect(grid?.style.getPropertyValue('--ui-choice-tiles-columns')).toBe('3');
  });

  it('draws a glyph tile as the glyph alone, its word kept as its name and hover tip, and a tile without one as before', async () => {
    const { fixture, q } = await render();
    fixture.componentInstance.tiles = [
      { id: 'none', label: 'Без икона', size: 'wide', testId: 'tile-none' },
      {
        id: 'cut',
        label: 'Ножица',
        icon: 'service.placeholder',
        testId: 'tile-cut',
      },
    ];
    fixture.componentInstance.selected.set('cut');
    fixture.detectChanges();
    const cut = q('tile-cut');
    expect(cut?.hasAttribute('data-glyphed')).toBe(true);
    const glyph = cut?.querySelector('.ui-choice-tile__glyph');
    expect(glyph?.getAttribute('data-name')).toBe('service.placeholder');
    // The figure's step.
    expect(glyph?.getAttribute('data-scale')).toBe('large');
    // The glyph is all that shows: the word stays in the tree, out of
    // sight, and names the tile; a pointer's hover shows it.
    expect(cut?.firstElementChild).toBe(glyph);
    const word = cut?.querySelector('.ui-choice-tile__label');
    expect(word?.hasAttribute('data-visually-hidden')).toBe(true);
    expect(cut?.textContent?.trim()).toBe('Ножица');
    expect(cut?.getAttribute('title')).toBe('Ножица');
    expect(cut?.getAttribute('aria-checked')).toBe('true');
    // A worded tile shows its word, and needs no tip.
    const none = q('tile-none');
    expect(none?.hasAttribute('data-glyphed')).toBe(false);
    expect(none?.querySelector('.ui-choice-tile__glyph')).toBeNull();
    expect(
      none
        ?.querySelector('.ui-choice-tile__label')
        ?.hasAttribute('data-visually-hidden'),
    ).toBe(false);
    expect(none?.hasAttribute('title')).toBe(false);
  });

  it('rows one TILE rung tall, on the regular corner and the control fill: the tile face, read from its token', () => {
    const css = readFileSync(resolve(__dirname, 'choice-tiles.css'), 'utf8');
    const grid = /\.ui-choice-tiles__grid\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(grid).toContain('grid-auto-rows: var(--control-size-tile)');
    const tile = /\.ui-choice-tile\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(tile).toContain('border-radius: var(--control-radius-regular)');
    expect(tile).toContain('background: var(--sys-color-fill)');
  });

  it('never breaks a figure from its unit: a label breaks where its words do, and a piece too wide is drawn smaller', () => {
    const css = readFileSync(resolve(__dirname, 'choice-tiles.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const label =
      /[{}] \.ui-choice-tile__label \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(label).not.toContain('overflow-wrap');
    expect(label).toContain('max-inline-size: 100%');
    const tile = /[{}] \.ui-choice-tile \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(tile).toContain(
      'padding: var(--sys-space-compact) var(--sys-space-tight)',
    );
    // «10,00 €» is 62 px at its own size: whole in 67, smaller in 49,
    // and never under the floor however short the tile.
    expect(choiceTileScale(67, 62)).toBe(1);
    expect(choiceTileScale(49, 62)).toBeCloseTo(49 / 62);
    expect(choiceTileScale(20, 62)).toBe(UI_CHOICE_TILE_MIN_SCALE);
    // A tile not laid out (0 px) is not a tile too short.
    expect(choiceTileScale(0, 62)).toBe(1);
  });

  describe('the fit, as a browser lays it out (jsdom lays nothing out: the box, the words and the size are stood in)', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
    });

    /**
     * Every label 51.7 px wide at 15 px, its words 52.2 px. `transition`
     * records what each label's inline transition was when its words were
     * measured.
     */
    function layOut(): { transitions: string[] } {
      const transitions: string[] = [];
      let measuring: HTMLElement | null = null;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe(): void {
            /* one fit is enough: asked by the tiles' render */
          }
          disconnect(): void {
            /* nothing held */
          }
        },
      );
      vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
        run(0);
        return 1;
      });
      vi.spyOn(Range.prototype, 'selectNodeContents').mockImplementation(
        function (this: Range, node: Node) {
          measuring = node as HTMLElement;
        },
      );
      // jsdom's Range has no box at all: one is given for the case.
      Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
        configurable: true,
        value: () => {
          transitions.push(measuring?.style.transition ?? '');
          return { width: 52.2 } as DOMRect;
        },
      });
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 51.7,
      } as DOMRect);
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
        const style = computed(element);
        return (element as HTMLElement).classList?.contains(
          'ui-choice-tile__label',
        )
          ? ({ ...style, fontSize: '15px' } as CSSStyleDeclaration)
          : style;
      });
      return { transitions };
    }

    it('measures the words to the fraction: 52.2 in a 51.7 box is not a fit, and the size is floored to a tenth', async () => {
      layOut();
      const { q } = await render();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const label = q('tile-200')?.querySelector<HTMLElement>(
        '.ui-choice-tile__label',
      );
      // 15 × 51.7 / 52.2 = 14.856…, floored to a tenth: inside the box.
      expect(label?.style.fontSize).toBe('14.8px');
    });

    it('holds transitions off while it measures and writes, then gives them back', async () => {
      // Under reduced motion every property eases for 1 ms: a reset size
      // read back at once would still be the old one.
      const { transitions } = layOut();
      const { q } = await render();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(transitions.length).toBeGreaterThan(0);
      expect(new Set(transitions)).toEqual(new Set(['none']));
      const label = q('tile-200')?.querySelector<HTMLElement>(
        '.ui-choice-tile__label',
      );
      expect(label?.style.transition).toBe('');
    });
  });

  it('moves the check with the arrow keys, like native radios, skipping what is disabled', async () => {
    const { fixture, q } = await render();
    q('tile-none')?.focus();
    q('tile-none')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['200']);
    expect(document.activeElement).toBe(q('tile-200'));
    // Right again skips the disabled tile and lands on the large one.
    q('tile-200')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['200', 'up']);
    expect(document.activeElement).toBe(q('tile-up'));
  });

  it('jumps to the ends on Home and End and wraps past them, as the segmented control does', async () => {
    const { fixture, q } = await render();
    const press = (key: string, id: string) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      });
      q(id)?.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    expect(press('End', 'tile-none').defaultPrevented).toBe(true);
    expect(fixture.componentInstance.selected()).toBe('other');
    expect(document.activeElement).toBe(q('tile-other'));
    press('ArrowRight', 'tile-other');
    expect(fixture.componentInstance.selected()).toBe('none');
    press('ArrowLeft', 'tile-none');
    expect(fixture.componentInstance.selected()).toBe('other');
    press('Home', 'tile-other');
    expect(fixture.componentInstance.selected()).toBe('none');
    expect(document.activeElement).toBe(q('tile-none'));
    // A key the group does not own is left to the page.
    expect(press('Enter', 'tile-none').defaultPrevented).toBe(false);
    expect(fixture.componentInstance.selected()).toBe('none');
  });

  it('is one tab stop: the chosen tile, else the first that can be chosen', async () => {
    const { fixture, host } = await render();
    const stops = () =>
      Array.from(host.querySelectorAll<HTMLElement>('[role="radio"]')).map(
        (tile) => tile.getAttribute('tabindex'),
      );
    expect(stops()).toEqual(['0', '-1', '-1', '-1', '-1']);
    fixture.componentInstance.selected.set('up');
    fixture.detectChanges();
    expect(stops()).toEqual(['-1', '-1', '-1', '0', '-1']);
    // Nothing chosen, and a chosen tile that is disabled, both hand the stop
    // to the first tile that can take focus.
    fixture.componentInstance.selected.set(null);
    fixture.detectChanges();
    expect(stops()).toEqual(['0', '-1', '-1', '-1', '-1']);
    fixture.componentInstance.selected.set('off');
    fixture.detectChanges();
    expect(stops()).toEqual(['0', '-1', '-1', '-1', '-1']);
  });
});
