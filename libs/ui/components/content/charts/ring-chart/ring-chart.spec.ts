import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiChartPart } from '../chart-part';
import { UiRingChart, shareAt, type UiChartRingSegment } from './ring-chart';

const SPEND: readonly UiChartRingSegment[] = [
  {
    value: 50,
    part: null,
    tone: null,
    label: 'Подстригване',
    valueText: '500 €',
  },
  {
    value: 30,
    part: UiChartPart.Unsold,
    tone: null,
    label: 'Брада',
    valueText: '300 €',
  },
  {
    value: 20,
    part: UiChartPart.Other,
    tone: 3,
    label: 'Детско',
    valueText: '200 €',
  },
];

@Component({
  imports: [UiRingChart],
  template: `
    <ui-ring-chart
      [uiSegments]="segments()"
      [uiThickness]="thickness()"
      [uiScrubbable]="scrubbable()"
      (uiScrubbed)="scrubbed.push($event)"
      uiLabel="Оборот по услуги: половината от подстригване"
      data-testid="ring"
    >
      <div uiRingCenter data-testid="centre">
        <span>Оборот</span>
        <strong>1 000 €</strong>
      </div>
      <p data-testid="stray">не се проектира</p>
    </ui-ring-chart>
  `,
})
class Host {
  readonly segments = signal<readonly UiChartRingSegment[]>(SPEND);
  readonly thickness = signal(14);
  readonly scrubbable = signal(false);
  readonly scrubbed: (number | null)[] = [];
}

function render(setup?: (host: Host) => void) {
  TestBed.configureTestingModule({
    imports: [Host],
    errorOnUnknownElements: true,
    errorOnUnknownProperties: true,
  });
  const fixture = TestBed.createComponent(Host);
  setup?.(fixture.componentInstance);
  fixture.detectChanges();
  const ring = fixture.nativeElement.querySelector(
    '[data-testid="ring"]',
  ) as HTMLElement;
  const one = (selector: string) => ring.querySelector(selector);
  const all = (selector: string) => Array.from(ring.querySelectorAll(selector));
  const arcs = () =>
    all('.ui-ring-chart__segments:not([data-leave]) .ui-ring-chart__segment');
  return { fixture, host: fixture.componentInstance, ring, one, all, arcs };
}

// The arcs' literals were computed apart from this code (degrees from north
// through the ordinary maths angle): a 240 box, the ring at radius 113 about
// (120, 120), 4 px of air + 14 of caps between segments (4.56° each side).
describe('UiRingChart', () => {
  it('is a named square image, with a hidden table of every segment', () => {
    const { one, all } = render();
    const svg = one('svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe(
      'Оборот по услуги: половината от подстригване',
    );
    expect(svg?.getAttribute('viewBox')).toBe('0 0 240 240');
    const table = one('table');
    // The recipe sits on a wrapper: a table would stretch past its 1px.
    expect(table?.hasAttribute('data-visually-hidden')).toBe(false);
    expect(table?.parentElement?.hasAttribute('data-visually-hidden')).toBe(
      true,
    );
    expect(table?.querySelector('caption')?.textContent?.trim()).toBe(
      'Оборот по услуги: половината от подстригване',
    );
    expect(all('tbody th').map((th) => th.textContent)).toEqual([
      'Подстригване',
      'Брада',
      'Детско',
    ]);
    expect(all('tbody td').map((td) => td.textContent)).toEqual([
      '500 €',
      '300 €',
      '200 €',
    ]);
  });

  it('draws each share clockwise from 12 o’clock with a gap between the caps', () => {
    const { arcs, one } = render();
    expect(arcs().map((arc) => arc.getAttribute('d'))).toEqual([
      'M128.99 7.36 A113 113 0 0 1 128.99 232.64',
      'M111.01 232.64 A113 113 0 0 1 10.09 93.74',
      'M15.65 76.64 A113 113 0 0 1 111.01 7.36',
    ]);
    // Something to share: no track.
    expect(one('.ui-ring-chart__track')).toBeNull();
  });

  it('paints a segment by its tone first, else its part, else the accent', () => {
    const { arcs } = render();
    expect(
      arcs().map((arc) => [
        arc.getAttribute('data-tone'),
        arc.getAttribute('data-part'),
      ]),
    ).toEqual([
      [null, null],
      [null, 'unsold'],
      ['3', null],
    ]);
  });

  it('draws one share as the whole ring with no gap', () => {
    const { arcs } = render((h) =>
      h.segments.set([
        { ...(SPEND[0] as UiChartRingSegment) },
        { ...(SPEND[1] as UiChartRingSegment), value: 0 },
      ]),
    );
    expect(arcs().map((arc) => arc.getAttribute('d'))).toEqual([
      'M120 7 A113 113 0 1 1 120 233 A113 113 0 1 1 120 7 Z',
    ]);
  });

  it('draws the track alone, a full quiet ring, for a zero total', () => {
    const { arcs, one } = render((h) =>
      h.segments.set(SPEND.map((segment) => ({ ...segment, value: 0 }))),
    );
    expect(arcs()).toEqual([]);
    const track = one('.ui-ring-chart__track');
    expect(['cx', 'cy', 'r'].map((name) => track?.getAttribute(name))).toEqual([
      '120',
      '120',
      '113',
    ]);
  });

  it('insets the ring by half its thickness and hands the thickness to the stylesheet', () => {
    const { ring, one, host, fixture } = render();
    expect(ring.style.getPropertyValue('--ui-ring-chart-thickness')).toBe(
      '14px',
    );
    host.thickness.set(20);
    host.segments.set([]);
    fixture.detectChanges();
    expect(ring.style.getPropertyValue('--ui-ring-chart-thickness')).toBe(
      '20px',
    );
    expect(one('.ui-ring-chart__track')?.getAttribute('r')).toBe('110');
  });

  it('projects only [uiRingCenter] over the drawing', () => {
    const { one } = render();
    const centre = one('.ui-ring-chart__center');
    expect(
      centre?.querySelector('[data-testid="centre"]')?.textContent,
    ).toContain('1 000 €');
    expect(one('[data-testid="stray"]')).toBeNull();
  });

  it('cross-fades new shares after the first frame and drops the old ring when its fade ends', async () => {
    const { all, host, fixture, ring } = render();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(ring.hasAttribute('data-settled')).toBe(true);
    host.segments.set(SPEND.map((segment) => ({ ...segment, value: 10 })));
    fixture.detectChanges();
    const groups = all('.ui-ring-chart__segments');
    expect(groups).toHaveLength(2);
    expect(groups[0]?.hasAttribute('data-leave')).toBe(true);
    expect(groups[1]?.hasAttribute('data-enter')).toBe(true);
    groups[0]?.dispatchEvent(new Event('animationend', { bubbles: true }));
    fixture.detectChanges();
    expect(all('.ui-ring-chart__segments')).toHaveLength(1);
    // A new thickness alone redraws in place.
    host.thickness.set(10);
    fixture.detectChanges();
    expect(all('.ui-ring-chart__segments')).toHaveLength(1);
  });

  it('draws nothing but the track and no table for no segments', () => {
    const { arcs, one } = render((h) => h.segments.set([]));
    expect(arcs()).toEqual([]);
    expect(one('.ui-ring-chart__track')).not.toBeNull();
    expect(one('table')).toBeNull();
  });
});

describe('UiRingChart — the keyboard reads a share', () => {
  const key = (svg: Element, name: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
    });
    svg.dispatchEvent(event);
    return event;
  };
  const scrubbable = (setup?: (host: Host) => void) => {
    const view = render((h) => {
      h.scrubbable.set(true);
      setup?.(h);
    });
    const svg = view.one('svg') as SVGSVGElement;
    const readout = () =>
      view.one('.ui-ring-chart__readout')?.textContent?.trim();
    return { ...view, svg, readout };
  };

  it('is no tab stop and says nothing unless it can be scrubbed', () => {
    const { one, host } = render();
    const svg = one('svg') as SVGSVGElement;
    expect(svg.hasAttribute('tabindex')).toBe(false);
    expect(one('.ui-ring-chart__readout')).toBeNull();
    expect(key(svg, 'ArrowRight').defaultPrevented).toBe(false);
    expect(host.scrubbed).toEqual([]);
  });

  it('is one tab stop when scrubbable, with a polite live line standing empty from the start', () => {
    const { svg, one, readout } = scrubbable();
    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.getAttribute('role')).toBe('img');
    const live = one('.ui-ring-chart__readout');
    expect(live?.getAttribute('aria-live')).toBe('polite');
    expect(live?.hasAttribute('data-visually-hidden')).toBe(true);
    expect(readout()).toBe('');
  });

  it('walks the shares clockwise with Right, back with Left, jumps with Home and End, and says each in its row’s words', () => {
    const { svg, fixture, host, arcs, ring, readout } = scrubbable();
    expect(key(svg, 'ArrowRight').defaultPrevented).toBe(true);
    fixture.detectChanges();
    expect(readout()).toBe('Подстригване, 500 €');
    expect(ring.hasAttribute('data-scrubbing')).toBe(true);
    expect(arcs().map((arc) => arc.hasAttribute('data-scrubbed'))).toEqual([
      true,
      false,
      false,
    ]);
    key(svg, 'ArrowRight');
    key(svg, 'End');
    key(svg, 'ArrowRight');
    key(svg, 'ArrowLeft');
    key(svg, 'Home');
    key(svg, 'ArrowLeft');
    expect(host.scrubbed).toEqual([0, 1, 2, 1, 0]);
    fixture.detectChanges();
    expect(readout()).toBe('Подстригване, 500 €');
    // Any other key is the page's.
    expect(key(svg, 'ArrowDown').defaultPrevented).toBe(false);
  });

  it('starts from the last share when Left is the first key', () => {
    const { svg, host } = scrubbable();
    key(svg, 'ArrowLeft');
    expect(host.scrubbed).toEqual([2]);
  });

  it('lands only on shares that are drawn: a share of nothing is stepped over', () => {
    const { svg, host, fixture, readout } = scrubbable((h) =>
      h.segments.set([
        SPEND[0] as UiChartRingSegment,
        { ...(SPEND[1] as UiChartRingSegment), value: 0 },
        SPEND[2] as UiChartRingSegment,
      ]),
    );
    key(svg, 'Home');
    key(svg, 'ArrowRight');
    fixture.detectChanges();
    expect(host.scrubbed).toEqual([0, 2]);
    expect(readout()).toBe('Детско, 200 €');
  });

  it('reads nothing on a ring with nothing to share', () => {
    const { svg, host } = scrubbable((h) =>
      h.segments.set(SPEND.map((segment) => ({ ...segment, value: 0 }))),
    );
    expect(key(svg, 'ArrowRight').defaultPrevented).toBe(false);
    expect(host.scrubbed).toEqual([]);
  });

  it('swaps the arrows in a right-to-left page: a ring has no left or right, so they follow the reading order', () => {
    const { svg, host, ring } = scrubbable();
    ring.style.direction = 'rtl';
    key(svg, 'ArrowLeft');
    key(svg, 'ArrowLeft');
    key(svg, 'ArrowRight');
    expect(host.scrubbed).toEqual([0, 1, 0]);
  });

  it('lets go of the share when focus leaves', () => {
    const { svg, fixture, host, ring, readout } = scrubbable();
    key(svg, 'End');
    fixture.detectChanges();
    expect(readout()).toBe('Детско, 200 €');
    svg.dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(host.scrubbed).toEqual([2, null]);
    expect(readout()).toBe('');
    expect(ring.hasAttribute('data-scrubbing')).toBe(false);
  });

  it('rings a scrubbable ring in the system’s ring ink on keyboard focus only', () => {
    const css = readFileSync(resolve(__dirname, 'ring-chart.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const selector = '.ui-ring-chart__drawing[data-scrubbable]:focus-visible';
    const at = css.indexOf(`${selector} {`);
    expect(at).toBeGreaterThanOrEqual(0);
    const ringRule = css.slice(at, css.indexOf('}', at));
    expect(ringRule).toContain(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring);',
    );
    expect(ringRule).toContain('outline-offset: var(--sys-focus-ring-offset);');
    // Never a bare `:focus`: a pointer's press draws no ring.
    expect(css).not.toMatch(/:focus(?!-visible)/);
  });
});

describe('shareAt — the ring’s share under an angle', () => {
  const ring = (...values: number[]): UiChartRingSegment[] =>
    values.map((value, i) => ({
      value,
      part: null,
      tone: null,
      label: `${i}`,
      valueText: `${value}`,
    }));
  const turn = 2 * Math.PI;

  it('walks the turn clockwise from twelve o’clock, a share each in order', () => {
    // A half, a quarter, a quarter.
    const segments = ring(2, 1, 1);
    expect(shareAt(segments, 0.1)).toBe(0);
    expect(shareAt(segments, turn * 0.49)).toBe(0);
    expect(shareAt(segments, turn * 0.6)).toBe(1);
    expect(shareAt(segments, turn * 0.9)).toBe(2);
    // atan2 answers −π … π: the left half arrives negative.
    expect(shareAt(segments, -turn * 0.1)).toBe(2);
  });

  it('skips the shares of nothing, and has none for a ring of nothing', () => {
    expect(shareAt(ring(1, 0, 1), turn * 0.75)).toBe(2);
    expect(shareAt(ring(0, 0), 1)).toBeNull();
  });
});
