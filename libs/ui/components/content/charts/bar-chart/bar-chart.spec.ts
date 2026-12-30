import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiChartPart, type UiChartTick } from '../chart-part';
import {
  fitLabel,
  fitRow,
  UiBarChart,
  type UiBarChartOrientation,
  type UiBarChartStacking,
  type UiChartBar,
} from './bar-chart';

const WEEK: readonly UiChartBar[] = [
  {
    label: 'пн',
    parts: [
      { part: UiChartPart.Worked, value: 300 },
      { part: UiChartPart.NoShow, value: 60 },
      { part: UiChartPart.Unsold, value: 90 },
    ],
  },
  {
    label: 'вт',
    parts: [
      { part: UiChartPart.Worked, value: 420 },
      { part: UiChartPart.NoShow, value: 0 },
      { part: UiChartPart.Unsold, value: 60 },
    ],
  },
  {
    label: 'ср',
    parts: [
      { part: UiChartPart.Worked, value: 120 },
      { part: UiChartPart.NoShow, value: 30 },
      { part: UiChartPart.Unsold, value: 90 },
    ],
  },
];

@Component({
  imports: [UiBarChart],
  template: `
    <ui-bar-chart
      [uiBars]="bars()"
      [uiOrientation]="orientation()"
      [uiStacking]="stacking()"
      [uiRanked]="ranked()"
      [uiHighlightIndex]="highlight()"
      [uiValueText]="valueText()"
      [uiTicks]="ticks()"
      [uiScrubbable]="scrubbable()"
      [uiPickable]="pickable()"
      (uiScrubbed)="scrubbed.push($event)"
      uiLabel="Времето по дни: най-зает вторник"
      (uiBarPicked)="picked.push($event)"
      data-testid="chart"
    >
      <ul uiChartLegend data-testid="legend">
        <li><span class="ui-chart-swatch" data-part="worked"></span> Работа</li>
      </ul>
    </ui-bar-chart>
  `,
})
class Host {
  readonly bars = signal<readonly UiChartBar[]>(WEEK);
  readonly orientation = signal<UiBarChartOrientation>('vertical');
  readonly stacking = signal<UiBarChartStacking>('stacked');
  readonly ranked = signal(false);
  readonly highlight = signal<number | null>(null);
  readonly valueText = signal<readonly string[]>(['8 ч', '8 ч', '4 ч']);
  readonly picked: number[] = [];
  readonly scrubbable = signal(false);
  readonly pickable = signal(false);
  readonly scrubbed: (number | null)[] = [];
  readonly ticks = signal<readonly UiChartTick[]>([]);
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
  const chart = fixture.nativeElement.querySelector(
    '[data-testid="chart"]',
  ) as HTMLElement;
  const bars = () =>
    Array.from(chart.querySelectorAll<SVGGElement>('.ui-bar-chart__bar'));
  const segments = (bar: Element) =>
    Array.from(bar.querySelectorAll<SVGRectElement>('.ui-bar-chart__segment'));
  return { fixture, host: fixture.componentInstance, chart, bars, segments };
}

const length = (rect: SVGRectElement) =>
  parseFloat(rect.style.getPropertyValue('--ui-bar-size'));
const offset = (rect: SVGRectElement) =>
  parseFloat(rect.style.getPropertyValue('--ui-bar-offset'));

describe('UiBarChart', () => {
  it('keeps portraits aligned with ranked person rows and leaves plain labels alone', () => {
    const { chart, bars, fixture, host } = render((instance) => {
      instance.orientation.set('horizontal');
      instance.ranked.set(true);
      instance.bars.set([
        {
          label: 'Иван Колев',
          avatarSrc: null,
          parts: [{ part: UiChartPart.Worked, value: 3 }],
        },
        {
          label: 'Нико Димов',
          avatarSrc: 'niko.jpg',
          parts: [{ part: UiChartPart.Worked, value: 4 }],
        },
        { label: 'Друго', parts: [{ part: UiChartPart.Worked, value: 1 }] },
      ]);
    });
    const faces = chart.querySelectorAll('ui-avatar[aria-hidden="true"]');
    expect(faces).toHaveLength(2);
    expect(faces[0]?.querySelector('img')?.getAttribute('src')).toBe(
      'niko.jpg',
    );
    expect(faces[1]?.textContent?.trim()).toBe('ИК');
    expect(bars()[0]?.getAttribute('aria-label')).toBe('Нико Димов, 8 ч');
    expect(bars()[2]?.querySelector('text')?.getAttribute('x')).toBe('0');
    host.orientation.set('vertical');
    fixture.detectChanges();
    expect(chart.querySelector('ui-avatar')).toBeNull();
  });

  it('is a named group of one image per bar, each named by its word and its figure — a drawing, nothing to press', () => {
    const { chart, bars, host } = render();
    const svg = chart.querySelector('svg');
    // A group, not an image: an image hides its children from a reader,
    // and each bar has a figure of its own to say.
    expect(svg?.getAttribute('role')).toBe('group');
    expect(svg?.getAttribute('aria-label')).toBe(
      'Времето по дни: най-зает вторник',
    );
    expect(svg?.getAttribute('viewBox')).toBe('0 0 320 140');
    expect(bars().map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'пн, 8 ч',
      'вт, 8 ч',
      'ср, 4 ч',
    ]);
    // Nobody listens for a pick: a button per bar would be three dead
    // commands. No tab stop, no hand, and a tap or a key says nothing.
    expect(bars().map((bar) => bar.getAttribute('role'))).toEqual([
      'img',
      'img',
      'img',
    ]);
    expect(bars().some((bar) => bar.hasAttribute('tabindex'))).toBe(false);
    expect(bars().some((bar) => bar.hasAttribute('data-pickable'))).toBe(false);
    expect(chart.querySelector('[tabindex]')).toBeNull();
    const [monday] = bars() as [SVGGElement];
    monday.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    monday.dispatchEvent(enter);
    const right = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    monday.dispatchEvent(right);
    expect(host.picked).toEqual([]);
    expect(enter.defaultPrevented).toBe(false);
    expect(right.defaultPrevented).toBe(false);
    expect(
      Array.from(chart.querySelectorAll('.ui-bar-chart__label')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['пн', 'вт', 'ср']);
  });

  it('makes each bar a button only when the chart can be picked from', () => {
    const { chart, bars } = render((host) => host.pickable.set(true));
    expect(chart.querySelector('svg')?.getAttribute('role')).toBe('group');
    expect(bars().map((bar) => bar.getAttribute('role'))).toEqual([
      'button',
      'button',
      'button',
    ]);
    expect(bars().map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'пн, 8 ч',
      'вт, 8 ч',
      'ср, 4 ч',
    ]);
    expect(bars().every((bar) => bar.hasAttribute('data-pickable'))).toBe(true);
  });

  it('calls a bar by its name before its figure — the whole date, where the word under it is short or blank', () => {
    const { bars, chart } = render((host) => {
      host.bars.set([
        { ...(WEEK[0] as UiChartBar), name: 'понеделник, 3 ноември' },
        { ...(WEEK[1] as UiChartBar), label: '', name: 'вторник, 4 ноември' },
        WEEK[2] as UiChartBar,
      ]);
    });
    expect(bars().map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'понеделник, 3 ноември, 8 ч',
      'вторник, 4 ноември, 8 ч',
      'ср, 4 ч',
    ]);
    // What is drawn under the columns is still the short word.
    expect(
      Array.from(chart.querySelectorAll('.ui-bar-chart__label')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['пн', 'ср']);
  });

  it('says a chart of wordless bars once: one image, its bars hidden — never the sentence again per bar, never a group with nothing inside', () => {
    // The sources stack: one bar with no word and no figure, its parts
    // named by the legend. The chart's sentence is all there is to say.
    const { chart, bars, fixture, host } = render((h) => {
      h.orientation.set('horizontal');
      h.bars.set([
        {
          label: '',
          parts: [
            { part: UiChartPart.Online, value: 34 },
            { part: UiChartPart.Staff, value: 21 },
          ],
        },
      ]);
      h.valueText.set([]);
    });
    const svg = chart.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe(
      'Времето по дни: най-зает вторник',
    );
    const [bar] = bars() as [SVGGElement];
    expect(bar.hasAttribute('role')).toBe(false);
    expect(bar.hasAttribute('aria-label')).toBe(false);
    expect(bar.getAttribute('aria-hidden')).toBe('true');

    // Pickable, the same bar is a button, and a button always has a name:
    // the chart's.
    host.pickable.set(true);
    fixture.detectChanges();
    expect(svg?.getAttribute('role')).toBe('group');
    expect(bar.getAttribute('role')).toBe('button');
    expect(bar.getAttribute('aria-label')).toBe(
      'Времето по дни: най-зает вторник',
    );
    expect(bar.hasAttribute('aria-hidden')).toBe(false);
  });

  it('hides only the bar with nothing to say among bars that have words', () => {
    const { chart, bars } = render((host) => {
      host.bars.set([
        WEEK[0] as UiChartBar,
        { label: '', parts: [{ part: UiChartPart.Worked, value: 1 }] },
      ]);
      host.valueText.set(['8 ч', '']);
    });
    expect(chart.querySelector('svg')?.getAttribute('role')).toBe('group');
    expect(bars().map((bar) => bar.getAttribute('role'))).toEqual([
      'img',
      null,
    ]);
    expect(bars().map((bar) => bar.getAttribute('aria-hidden'))).toEqual([
      null,
      'true',
    ]);
  });

  it('stacks every part from the baseline with the hook that colours it, 2 px of surface between parts', () => {
    const { bars, segments } = render();
    const [monday] = bars();
    const parts = segments(monday as Element);
    expect(parts.map((p) => p.getAttribute('data-part'))).toEqual([
      'worked',
      'no-show',
      'unsold',
    ]);
    // The tallest bar (480) fills the 120 px plot: 0.25 px per minute.
    expect(offset(parts[0] as SVGRectElement)).toBe(0);
    expect(length(parts[0] as SVGRectElement)).toBe(74); // 75 − 1
    expect(offset(parts[1] as SVGRectElement)).toBe(76); // 75 + 1
    expect(length(parts[1] as SVGRectElement)).toBe(13); // 15 − 2
    expect(offset(parts[2] as SVGRectElement)).toBe(91); // 90 + 1
    expect(length(parts[2] as SVGRectElement)).toBe(21.5); // 112.5 − 91
    // Three bands of 320 / 3, each column 62 % of its band, centred in it
    // (Apple Health's air between columns).
    expect(parts[0]?.getAttribute('width')).toBe('66.13');
    expect(parts[0]?.getAttribute('x')).toBe('20.27');
  });

  it('draws the total as one mark on the first part when single', () => {
    const { bars, segments } = render((host) => host.stacking.set('single'));
    const parts = segments(bars()[0] as Element);
    expect(parts).toHaveLength(1);
    expect(parts[0]?.getAttribute('data-part')).toBe('worked');
    expect(length(parts[0] as SVGRectElement)).toBe(112.5); // 450 of 480
  });

  it('paints a member bar in its identity tone on every part; an unknown or absent tone paints by part', () => {
    const { bars, segments } = render((host) =>
      host.bars.set([
        { label: 'Център', parts: [{ part: 'worked', value: 2 }], tone: 0 },
        { label: 'Младост', parts: [{ part: 'worked', value: 1 }], tone: 1 },
        { label: 'Стар', parts: [{ part: 'worked', value: 1 }], tone: 7 },
        { label: 'Без', parts: [{ part: 'worked', value: 1 }] },
      ]),
    );
    expect(
      bars().map((bar) =>
        segments(bar).map((rect) => rect.getAttribute('data-tone')),
      ),
    ).toEqual([['0'], ['1'], [null], [null]]);
    // The part hook stays: the tone says WHOSE, the part still says WHAT.
    expect(segments(bars()[0] as Element)[0]?.getAttribute('data-part')).toBe(
      'worked',
    );
  });

  it('lays horizontal bars in rows, largest first when ranked, the figure at the row’s end, the index kept', () => {
    const { chart, bars, segments } = render((host) => {
      host.orientation.set('horizontal');
      host.ranked.set(true);
    });
    expect(chart.getAttribute('data-orientation')).toBe('horizontal');
    // Three rows of 18 words + 8 bar, 12 apart.
    expect(chart.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 320 102',
    );
    expect(bars().map((bar) => bar.getAttribute('data-index'))).toEqual([
      '1',
      '0',
      '2',
    ]);
    expect(
      Array.from(chart.querySelectorAll('.ui-bar-chart__value')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['8 ч', '8 ч', '4 ч']);
    const [first] = segments(bars()[0] as Element);
    expect(first?.getAttribute('y')).toBe('18');
    expect(first?.getAttribute('height')).toBe('8');
    expect(length(first as SVGRectElement)).toBe(279); // 420 / 480 × 320 − 1
  });

  it('keeps a row that only draws at its own 38 pitch, its target the words and the bar', () => {
    const { chart, bars } = render((host) =>
      host.orientation.set('horizontal'),
    );
    expect(chart.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 320 102',
    );
    const hits = bars().map((bar) => bar.querySelector('.ui-bar-chart__hit'));
    expect(hits.map((hit) => hit?.getAttribute('y'))).toEqual([
      '0',
      '38',
      '76',
    ]);
    expect(hits.map((hit) => hit?.getAttribute('height'))).toEqual([
      '26',
      '26',
      '26',
    ]);
  });

  it('opens a pickable row to the 44 pt target: its whole pitch, the rows meeting edge to edge', () => {
    const { chart, bars, segments } = render((host) => {
      host.orientation.set('horizontal');
      host.pickable.set(true);
    });
    // Three rows at a 44 pitch — 18 words, 8 bar, an 18 gap — less the
    // last gap: 3 × 44 − 18.
    expect(chart.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 320 114',
    );
    const hits = bars().map((bar) => bar.querySelector('.ui-bar-chart__hit'));
    // Half the gap above each row and half below: no dead strip between.
    expect(hits.map((hit) => hit?.getAttribute('y'))).toEqual([
      '-9',
      '35',
      '79',
    ]);
    expect(hits.map((hit) => hit?.getAttribute('height'))).toEqual([
      '44',
      '44',
      '44',
    ]);
    expect(hits.map((hit) => hit?.getAttribute('width'))).toEqual([
      '320',
      '320',
      '320',
    ]);
    // The words and the bar keep their places inside the row.
    expect(bars().map((bar) => segments(bar)[0]?.getAttribute('y'))).toEqual([
      '18',
      '62',
      '106',
    ]);
  });

  it('draws a row’s detail whole after its word, in its own tspan, and cuts only the word', () => {
    const name = 'Класическо подстригване с измиване';
    const { chart, bars } = render((host) => {
      host.orientation.set('horizontal');
      host.bars.set([
        {
          label: name,
          detail: '52,67 € на час',
          parts: [{ part: UiChartPart.Worked, value: 1 }],
        },
      ]);
      host.valueText.set(['22 пъти']);
    });
    const label = chart.querySelector('.ui-bar-chart__label');
    const detail = label?.querySelector('tspan.ui-bar-chart__detail');
    expect(detail?.textContent).toBe('52,67 € на час');
    const word = label?.firstChild?.textContent?.trim() ?? '';
    expect(word.endsWith('…')).toBe(true);
    expect(word).toBe(fitLabel(name, '22 пъти', 320, '52,67 € на час'));
    // The name says the word whole, then the detail, then the figure.
    expect(bars()[0]?.getAttribute('aria-label')).toBe(
      `${name}, 52,67 € на час, 22 пъти`,
    );
  });

  it('draws no detail on a row whose word it would cut under twelve glyphs, and still names it', () => {
    // A 320px card: beside «52,67 € на час» the word would keep «Класичес…».
    const name = 'Класическо подстригване с измиване';
    const { chart, bars } = render((host) => {
      host.orientation.set('horizontal');
      host.bars.set([
        {
          label: name,
          detail: '52,67 € на час',
          parts: [{ part: UiChartPart.Worked, value: 1 }],
        },
      ]);
      host.valueText.set(['1234,00 € · 22 пъти']);
    });
    const label = chart.querySelector('.ui-bar-chart__label');
    expect(label?.querySelector('tspan.ui-bar-chart__detail')).toBeNull();
    expect(label?.firstChild?.textContent?.trim()).toBe(
      fitLabel(name, '1234,00 € · 22 пъти', 320),
    );
    expect(bars()[0]?.getAttribute('aria-label')).toBe(
      `${name}, 52,67 € на час, 1234,00 € · 22 пъти`,
    );
  });

  it('ignores a detail on a vertical chart', () => {
    const { chart, bars } = render((host) =>
      host.bars.set(WEEK.map((bar) => ({ ...bar, detail: 'нещо' }))),
    );
    expect(chart.querySelector('.ui-bar-chart__detail')).toBeNull();
    expect(bars()[0]?.getAttribute('aria-label')).toBe('пн, 8 ч');
  });

  it('gives a horizontal bar with no word and no figure no words line — the bar starts at the top', () => {
    const { chart, bars, segments } = render((host) => {
      host.orientation.set('horizontal');
      host.bars.set([
        {
          label: '',
          parts: [
            { part: UiChartPart.Worked, value: 1 },
            { part: UiChartPart.Unsold, value: 1 },
          ],
        },
      ]);
      host.valueText.set([]);
    });
    expect(chart.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 320 8',
    );
    const [first] = segments(bars()[0] as Element);
    expect(first?.getAttribute('y')).toBe('0');
  });

  it('stands columns on the value grid: a rule per tick, its words at the right, the top tick the plot’s top', () => {
    const { chart, bars, segments, fixture, host } = render();
    // No ticks: the baseline and the named columns' guides, no grid.
    expect(chart.querySelectorAll('.ui-bar-chart__grid')).toHaveLength(0);
    expect(chart.querySelectorAll('.ui-bar-chart__baseline')).toHaveLength(1);
    expect(
      Array.from(chart.querySelectorAll('.ui-bar-chart__guide')).map((g) =>
        g.getAttribute('x1'),
      ),
    ).toEqual(['0', '106.67', '213.33']);
    // Words at their guide's start, not centred.
    expect(chart.querySelector('.ui-bar-chart__label')?.getAttribute('x')).toBe(
      '3',
    );

    host.ticks.set([
      { value: 300, text: '5 ч' },
      { value: 600, text: '10 ч' },
    ]);
    fixture.detectChanges();
    const rules = Array.from(chart.querySelectorAll('.ui-bar-chart__grid'));
    // 600 is the plot's top (y 0); 300 its middle (y 60).
    expect(rules.map((r) => r.getAttribute('y1'))).toEqual(['60', '0']);
    expect(
      Array.from(chart.querySelectorAll('.ui-bar-chart__tick-label')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['5 ч', '10 ч']);
    // The words' column: 4 glyphs × 7 + 6 → the 36 px floor; the plot keeps 284.
    expect(rules[0]?.getAttribute('x2')).toBe('284');
    // Monday's worked 300 under a 600 top: half the 120 px plot, the gap's 1 px off.
    const [worked] = segments(bars()[0] as Element);
    expect(length(worked as SVGRectElement)).toBe(59);
  });

  it('marks the highlighted bar and the host while a highlight is set', () => {
    const { chart, bars, host, fixture } = render((h) => h.highlight.set(2));
    expect(chart.hasAttribute('data-highlighting')).toBe(true);
    expect(bars().map((bar) => bar.hasAttribute('data-highlight'))).toEqual([
      false,
      false,
      true,
    ]);
    host.highlight.set(null);
    fixture.detectChanges();
    expect(chart.hasAttribute('data-highlighting')).toBe(false);
  });

  it('emits a pickable bar’s index on tap, Enter and Space; the arrows walk one tab stop', () => {
    const { bars, host } = render((h) => h.pickable.set(true));
    const [monday, tuesday, wednesday] = bars() as [
      SVGGElement,
      SVGGElement,
      SVGGElement,
    ];
    expect(
      [monday, tuesday, wednesday].map((b) => b.getAttribute('tabindex')),
    ).toEqual(['0', '-1', '-1']);
    tuesday.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    monday.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    wednesday.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
    );
    expect(host.picked).toEqual([1, 0, 2]);

    const right = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    monday.dispatchEvent(right);
    expect(right.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(tuesday);
  });

  it('projects the legend under the drawing', () => {
    const { chart } = render();
    const legend = chart.querySelector(
      '.ui-bar-chart__legend [data-testid="legend"]',
    );
    expect(legend).not.toBeNull();
    expect(
      legend?.querySelector('.ui-chart-swatch')?.getAttribute('data-part'),
    ).toBe('worked');
  });

  it('reads the bar under a finger when scrubbable: it keeps its paint, the others step back, the index goes out; lifting ends it', () => {
    const { fixture, chart, bars } = render((host) =>
      host.scrubbable.set(true),
    );
    const svg = chart.querySelector('svg') as SVGSVGElement;
    // jsdom lays nothing out: give the drawing a 300 px box.
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 140 }) as DOMRect;
    const pointer = (type: string, clientX: number) =>
      svg.dispatchEvent(
        Object.assign(new Event(type, { bubbles: true }), {
          clientX,
          clientY: 50,
          pointerId: 1,
          pointerType: 'touch',
        }),
      );
    // Three bars, 100 px a band: x 150 is the second.
    pointer('pointerdown', 150);
    fixture.detectChanges();
    expect(chart.hasAttribute('data-scrubbing')).toBe(true);
    expect(bars().map((bar) => bar.hasAttribute('data-scrubbed'))).toEqual([
      false,
      true,
      false,
    ]);
    pointer('pointermove', 290);
    fixture.detectChanges();
    pointer('pointerup', 290);
    fixture.detectChanges();
    expect(fixture.componentInstance.scrubbed).toEqual([1, 2, null]);
    expect(chart.hasAttribute('data-scrubbing')).toBe(false);
  });

  it('reads nothing unless scrubbable', () => {
    const { fixture, chart } = render();
    const svg = chart.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 140 }) as DOMRect;
    svg.dispatchEvent(
      Object.assign(new Event('pointerdown', { bubbles: true }), {
        clientX: 150,
        clientY: 50,
        pointerId: 1,
        pointerType: 'touch',
      }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.scrubbed).toEqual([]);
    expect(chart.hasAttribute('data-scrubbing')).toBe(false);
  });

  it('draws nothing for no bars', () => {
    const { bars, chart } = render((host) => host.bars.set([]));
    expect(bars()).toEqual([]);
    expect(chart.querySelector('#ui-chart-hatch')).not.toBeNull();
  });
});

describe('fitLabel — a row’s word beside its figure', () => {
  it('keeps a word that fits, and ellipsizes one that would run into the figure', () => {
    expect(fitLabel('Фейд', '618,00 € · 36 пъти', 358)).toBe('Фейд');
    const long = 'Класическа подстрижка · 21,98 € на час';
    const fitted = fitLabel(long, '237,00 € · 22 пъти', 358);
    expect(fitted.endsWith('…')).toBe(true);
    expect(fitted.length).toBeLessThan(long.length);
    expect(fitLabel(long, '', 358)).toBe(long);
  });

  it('keeps the detail whole and gives the word only the room it leaves', () => {
    const long = 'Класическа подстрижка';
    expect(fitLabel(long, '237,00 €', 358, '21,98 € на час')).toBe(long);
    const fitted = fitLabel(long, '237,00 € · 22 пъти', 260, '21,98 € на час');
    expect(fitted.endsWith('…')).toBe(true);
    // The detail and its space take their room before the word does.
    expect(fitted.length).toBeLessThan(
      fitLabel(long, '237,00 € · 22 пъти', 260).length,
    );
  });

  it('lets the detail step aside when the word beside it would keep fewer than twelve glyphs', () => {
    const measured = (text: string) => text.length * 5.8;
    const name = 'Класическо подстригване';
    // A 320px card's row: beside «55,70 € на час» the word kept «Класичес…».
    const narrow = fitRow(
      name,
      '835,49 € · 30 пъти',
      256,
      '55,70 € на час',
      measured,
    );
    expect(narrow.detail).toBe('');
    expect(narrow.label.length - 1).toBeGreaterThanOrEqual(12);
    // Where the word keeps twelve glyphs or more, the detail stays whole.
    expect(
      fitRow(name, '835,49 € · 30 пъти', 330, '55,70 € на час', measured),
    ).toEqual({
      label: fitLabel(
        name,
        '835,49 € · 30 пъти',
        330,
        '55,70 € на час',
        measured,
      ),
      detail: '55,70 € на час',
    });
    // A short word that fits whole keeps its detail.
    expect(
      fitRow('Фейд', '800,00 € · 25 пъти', 256, '42,67 € на час', measured),
    ).toEqual({ label: 'Фейд', detail: '42,67 € на час' });
  });

  it('leaves at least the ellipsis on a row too narrow for any word', () => {
    expect(fitLabel('Фейд', '618,00 € · 36 пъти', 100)).toBe('…');
  });

  it('cuts the word exactly where a measured line needs the room, not where the estimate would', () => {
    // The caption face draws about 5.8 px a glyph; the estimate says 7.
    const measured = (text: string) => text.length * 5.8;
    const name = 'Оформяне на брада';
    // 17 + 1 + 14 glyphs beside a 19-glyph figure: 185.6 of the 203.8 px the
    // figure leaves a 326 px row. The estimate (224 of 181) cut it.
    expect(fitLabel(name, '1234,00 € · 22 пъти', 326, '52,67 € на час')).toBe(
      'Оформяне…',
    );
    expect(
      fitLabel(name, '1234,00 € · 22 пъти', 326, '52,67 € на час', measured),
    ).toBe(name);
    // Where it does not fit, the longest start that does, with its ellipsis:
    // 157.8 px of room holds «Оформяне на…» and its detail (156.6), and not
    // «Оформяне на б…» (168.2).
    const room = 280 - (19 * 5.8 + 12);
    expect(
      fitLabel(name, '1234,00 € · 22 пъти', 280, '52,67 € на час', measured),
    ).toBe('Оформяне на…');
    expect(measured('Оформяне на… 52,67 € на час')).toBeLessThanOrEqual(room);
    expect(measured('Оформяне на б… 52,67 € на час')).toBeGreaterThan(room);
  });
});

/*
 * THE ROW MEASURES ITS OWN WORDS. jsdom lays nothing out, so the drawing's
 * `getComputedTextLength` is stood in for: 5.8 px a glyph, the caption
 * face's own pitch. Once the drawing is on screen a row's word is fitted on
 * that, not on the estimate.
 */
describe('UiBarChart · a row measures its words where they are drawn', () => {
  it('fits a horizontal row’s word on the drawing’s measurement', async () => {
    const proto = SVGElement.prototype as SVGElement & {
      getComputedTextLength?: () => number;
    };
    proto.getComputedTextLength = function (this: SVGElement) {
      return (this.textContent ?? '').length * 5.8;
    };
    try {
      const name = 'Оформяне на брада';
      const { chart, fixture } = render((host) => {
        host.orientation.set('horizontal');
        host.bars.set([
          {
            label: name,
            detail: '52,67 € на час',
            parts: [{ part: UiChartPart.Worked, value: 1 }],
          },
        ]);
        host.valueText.set(['1234,00 € · 22 пъти']);
      });
      const word = () =>
        chart
          .querySelector('.ui-bar-chart__label')
          ?.firstChild?.textContent?.trim();
      await fixture.whenStable();
      fixture.detectChanges();
      // On screen, the measured line fits whole in the 320 px the drawing
      // has here, where the estimate cut it.
      expect(fitLabel(name, '1234,00 € · 22 пъти', 320, '52,67 € на час')).toBe(
        'Оформяне…',
      );
      expect(word()).toBe(name);
      // The probe is never painted and never read.
      const probe = chart.querySelector('.ui-bar-chart__probe');
      expect(probe?.getAttribute('aria-hidden')).toBe('true');
    } finally {
      delete proto.getComputedTextLength;
    }
  });

  it('draws no probe on a vertical chart', () => {
    const { chart } = render();
    expect(chart.querySelector('.ui-bar-chart__probe')).toBeNull();
  });

  /** One horizontal row whose word fits whole at 5.8 px a glyph and not at the estimate's 7. */
  function oneRow() {
    // Whole beside its detail at 5.8 px a glyph; cut at 7 and 7.5, yet
    // keeping more than `WORD_FLOOR` glyphs, so the detail stays.
    const name = 'Оформяне на брада с машинка';
    const rendered = render((host) => {
      host.orientation.set('horizontal');
      host.bars.set([
        {
          label: name,
          detail: '52,67 € на час',
          parts: [{ part: UiChartPart.Worked, value: 1 }],
        },
      ]);
      host.valueText.set(['22 пъти']);
    });
    const word = () =>
      rendered.chart
        .querySelector('.ui-bar-chart__label')
        ?.firstChild?.textContent?.trim();
    return { ...rendered, name, word };
  }

  /** Stands in for the drawing's measurement: `pitch()` px a glyph. */
  function measuring(pitch: () => number): () => void {
    const proto = SVGElement.prototype as SVGElement & {
      getComputedTextLength?: () => number;
    };
    proto.getComputedTextLength = function (this: SVGElement) {
      return (this.textContent ?? '').length * pitch();
    };
    return () => delete proto.getComputedTextLength;
  }

  it('takes a 0 px line for "cannot measure", never for "fits", and keeps nothing', async () => {
    // Under a `display: none` ancestor the drawing is on screen but laid
    // out nowhere, and every line measures 0: kept, every word would then
    // fit whole and run into its figure once the chart is shown.
    let pitch = 0;
    const restore = measuring(() => pitch);
    try {
      const { fixture, word, name } = oneRow();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(word()).toBe(fitLabel(name, '22 пъти', 320, '52,67 € на час'));
      expect(word()).toMatch(/…$/);
      // Shown, the next fit measures again: nothing 0 px long was kept.
      pitch = 5.8;
      fixture.componentInstance.valueText.set(['22 пъти']);
      fixture.componentInstance.bars.set([
        {
          label: name,
          detail: '52,67 € на час',
          parts: [{ part: UiChartPart.Worked, value: 2 }],
        },
      ]);
      fixture.detectChanges();
      expect(word()).toBe(name);
    } finally {
      restore();
    }
  });

  it('fits the words again in the face the page’s fonts finish loading', async () => {
    // The first frame may draw the words in a fallback face; the loaded
    // face is wider here (7.5 px a glyph), and the row is fitted again on it.
    const fonts = new EventTarget() as EventTarget & {
      ready: Promise<unknown>;
    };
    fonts.ready = new Promise(() => undefined);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fonts,
    });
    let pitch = 5.8;
    const restore = measuring(() => pitch);
    try {
      const { fixture, word, name } = oneRow();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(word()).toBe(name);
      pitch = 7.5;
      fonts.dispatchEvent(new Event('loadingdone'));
      fixture.detectChanges();
      expect(word()).toMatch(/…$/);
      expect(word()).not.toBe(name);
    } finally {
      restore();
      delete (document as { fonts?: unknown }).fonts;
    }
  });
});

/*
 * THE INKS AND THE PRESS, READ FROM THE STYLESHEET. jsdom lays nothing out
 * and resolves no token, so they are held where they are written.
 */
describe('bar-chart.css', () => {
  const css = readFileSync(resolve(__dirname, 'bar-chart.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  /** The declarations of the rule whose selector is EXACTLY `selector`. */
  function rule(selector: string): string {
    const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      ([, candidate]) => candidate?.trim() === selector,
    );
    if (found.length !== 1) {
      throw new Error(`bar-chart.css has ${found.length} "${selector}" rules`);
    }
    return found[0]?.[2] ?? '';
  }

  it('inks a row’s detail in the secondary ink, apart from its word', () => {
    expect(rule('.ui-bar-chart__detail')).toContain(
      'fill: var(--sys-color-secondary-label);',
    );
  });

  it('sets the ticks’ amounts in the secondary ink — the tertiary is 2.85:1 at 11 px', () => {
    expect(rule('.ui-bar-chart__tick-label')).toContain(
      'fill: var(--sys-color-secondary-label);',
    );
    expect(css).not.toContain('--sys-color-tertiary-label');
  });

  it('promises a press only on a bar that can be picked: the hand, hover behind the pointer’s gate, the press ungated', () => {
    expect(rule('.ui-bar-chart__bar')).not.toContain('cursor');
    expect(rule('.ui-bar-chart__bar[data-pickable]')).toContain(
      'cursor: pointer;',
    );
    // At rest the target paints nothing.
    expect(rule('.ui-bar-chart__hit')).toContain('fill: transparent;');
    const hover = '.ui-bar-chart__bar[data-pickable]:hover .ui-bar-chart__hit';
    expect(rule(hover)).toContain('fill: var(--sys-state-layer-hover);');
    // The hover rule lives inside the pointer's media gate…
    expect(css).toMatch(
      /@media \(hover: hover\) \{ \.ui-bar-chart__bar\[data-pickable\]:hover/,
    );
    // …and the press outside it, so a thumb sees its tap land.
    expect(
      rule('.ui-bar-chart__bar[data-pickable]:active .ui-bar-chart__hit'),
    ).toContain('fill: var(--sys-state-layer-press);');
    expect(css).not.toMatch(/@media \(hover: hover\) \{ [^{}]*:active/);
  });
});
