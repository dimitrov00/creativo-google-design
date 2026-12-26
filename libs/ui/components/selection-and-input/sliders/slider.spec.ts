import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTintDirective, type UiButtonTint } from '@creativo/ui/foundations';
import { UiContextStage } from '@creativo/ui/foundations/testing';
import { UiSlider } from './slider';

@Component({
  imports: [UiSlider],
  template: `<ui-slider
    uiId="pct"
    uiTestId="pct"
    uiLabel="Percent"
    [uiValue]="value()"
    [uiMin]="0"
    [uiMax]="100"
    [uiStep]="5"
    [uiTickEvery]="ticks()"
    [uiMajorEvery]="25"
    [uiMarks]="[
      { value: 0, label: '0%' },
      { value: 50, label: '50%' },
      { value: 100, label: '100%' },
    ]"
    [uiValueText]="'−' + value() + '%'"
    (uiValueChange)="value.set($event); moves.push($event)"
  />`,
})
class HostComponent {
  value = signal(15);
  ticks = signal<number | null>(5);
  moves: number[] = [];
}

describe('UiSlider', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  const host = () =>
    fixture.nativeElement.querySelector('ui-slider') as HTMLElement;
  const native = () =>
    fixture.nativeElement.querySelector(
      '[data-testid="pct"]',
    ) as HTMLInputElement;

  it('is a native range underneath — the role, the bounds, the step and the words a reader hears', () => {
    expect(native().type).toBe('range');
    expect(native().id).toBe('pct');
    expect(native().min).toBe('0');
    expect(native().max).toBe('100');
    expect(native().step).toBe('5');
    expect(native().value).toBe('15');
    expect(native().getAttribute('aria-label')).toBe('Percent');
    expect(native().getAttribute('aria-valuetext')).toBe('−15%');
  });

  it('draws the ruler — a tick per step of the ruler, the taller ones where the owner says — and lights it to the value', () => {
    const rows = host().querySelectorAll('.ui-slider__ticks');
    expect(rows).toHaveLength(2);
    // `noUncheckedIndexedAccess`: the row may be undefined to the type
    // system; `toHaveLength` fails on undefined, so the guard is the assertion.
    expect(rows[0]?.querySelectorAll('.ui-slider__tick')).toHaveLength(21);
    expect(
      rows[0]?.querySelectorAll('.ui-slider__tick[data-major]'),
    ).toHaveLength(5);
    expect(host().style.getPropertyValue('--ui-slider-fill')).toBe('0.15');
    expect(host().querySelector('.ui-slider__rail')).toBeNull();
  });

  it('draws the plain rail without ticks', () => {
    fixture.componentInstance.ticks.set(null);
    fixture.detectChanges();
    expect(host().querySelector('.ui-slider__ticks')).toBeNull();
    expect(host().querySelectorAll('.ui-slider__rail')).toHaveLength(2);
  });

  it('places the marks along the range', () => {
    const marks = [
      ...host().querySelectorAll('.ui-slider__marks .ui-mark-scale__mark'),
    ] as HTMLElement[];
    expect(marks.map((mark) => mark.textContent?.trim())).toEqual([
      '0%',
      '50%',
      '100%',
    ]);
    expect(
      marks.map((mark) => mark.style.getPropertyValue('--ui-mark-scale-ratio')),
    ).toEqual(['0', '0.5', '1']);
  });

  it('draws the marks with the shared mark scale: the end words hug the ends of the track, and the scale is decoration', () => {
    const scale = host().querySelector('ui-mark-scale.ui-slider__marks');
    expect(scale?.getAttribute('aria-hidden')).toBe('true');
    const aligns = [
      ...host().querySelectorAll<HTMLElement>('.ui-mark-scale__mark'),
    ].map((mark) => mark.dataset['align']);
    expect(aligns).toEqual(['start', 'center', 'end']);
  });

  it('draws no scale without marks', () => {
    @Component({
      imports: [UiSlider],
      template: `<ui-slider [uiValue]="10" uiLabel="Bare" />`,
    })
    class BareHost {}
    const bare = TestBed.createComponent(BareHost);
    bare.detectChanges();
    expect(bare.nativeElement.querySelector('ui-mark-scale')).toBeNull();
  });

  it('reports every move live, and follows the owner back', () => {
    native().value = '40';
    native().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.moves).toEqual([40]);
    expect(host().style.getPropertyValue('--ui-slider-fill')).toBe('0.4');
    fixture.componentInstance.value.set(100);
    fixture.detectChanges();
    expect(native().value).toBe('100');
    expect(host().style.getPropertyValue('--ui-slider-fill')).toBe('1');
  });
});

/*
 * THE TINT (≙ SwiftUI: a Slider draws its filled track in `.tint`, and a
 * container's `.tint` reaches it): its own input, then the environment's,
 * then the accent. Nothing else comes from where it stands.
 */
@Component({
  imports: [UiSlider, UiTintDirective, UiContextStage],
  template: `
    <ui-slider id="plain" [uiValue]="10" />
    <div uiTint="neutral">
      <ui-slider id="inherits" [uiValue]="10" />
      <ui-slider id="own" [uiValue]="10" [uiTint]="own()" />
    </div>
    <ui-context-stage uiContext="topBar">
      <ui-slider id="bar" [uiValue]="10" />
    </ui-context-stage>
  `,
})
class TintHost {
  readonly own = signal<UiButtonTint | undefined>('accent');
}

describe('UiSlider · its tint', () => {
  it('takes its own tint, then the one a caller set above it, then the accent', () => {
    const fixture = TestBed.createComponent(TintHost);
    fixture.detectChanges();
    const tint = (id: string) =>
      (fixture.nativeElement as HTMLElement)
        .querySelector(`#${id}`)
        ?.getAttribute('data-tint');

    expect(tint('plain')).toBe('accent');
    expect(tint('inherits')).toBe('neutral');
    expect(tint('own')).toBe('accent');
    // A place gives it no tint of its own.
    expect(tint('bar')).toBe('accent');

    fixture.componentInstance.own.set(undefined);
    fixture.detectChanges();
    expect(tint('own')).toBe('neutral');
  });
});

/*
 * THE TRACK, READ FROM THE STYLESHEET (jsdom lays nothing out and cascades
 * no layers).
 */
describe('slider.css', () => {
  const css = readFileSync(resolve(__dirname, 'slider.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in slider.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('lights the track in the tint, neutral in the foreground ink, under a caller’s `--ui-slider-tint`', () => {
    expect(rule('.ui-slider')).toContain(
      '--ui-slider-tone: var(--sys-color-accent);',
    );
    expect(rule(".ui-slider[data-tint='neutral']")).toBe(
      '--ui-slider-tone: var(--sys-color-foreground);',
    );
    expect(rule('.ui-slider__ticks--lit')).toContain(
      'color: var(--ui-slider-tint, var(--ui-slider-tone));',
    );
    expect(rule('.ui-slider__rail--lit')).toContain(
      'background: var(--ui-slider-tint, var(--ui-slider-tone));',
    );
    // The knob is the caller's alone: the sheet only reads it.
    expect(css).not.toMatch(/--ui-slider-tint\s*:/);
  });

  it('dims a disabled slider once, on the host', () => {
    // `[data-disabled]` (modifiers.css) dims the host; the track dimmed again.
    expect(css).not.toContain('--sys-opacity-disabled');
  });

  it('cuts the unlit ticks from the other side right-to-left', () => {
    expect(rule('.ui-slider__ticks--lit')).toContain(
      'clip-path: inset(0 calc((1 - var(--ui-slider-fill)) * 100%) 0 0);',
    );
    expect(rule('.ui-slider__ticks--lit:dir(rtl)')).toBe(
      'clip-path: inset(0 0 0 calc((1 - var(--ui-slider-fill)) * 100%));',
    );
  });

  it('gives the native thumb the 44 floor, centred on the drawn one', () => {
    expect(rule('.ui-slider')).toContain(
      '--ui-slider-target: var(--control-size-regular);',
    );
    for (const thumb of ['-webkit-slider-thumb', '-moz-range-thumb']) {
      const body = rule(`.ui-slider__native::${thumb}`);
      expect(body).toContain('inline-size: var(--ui-slider-target);');
      expect(body).toContain('block-size: var(--ui-slider-target);');
    }
    // A wider thumb travels a shorter run: the control reaches past the
    // track by half the difference at each end, so the centres agree.
    const native = rule('.ui-slider__native');
    expect(native).toContain(
      'inset-inline: calc((var(--ui-slider-thumb) - var(--ui-slider-target)) / 2);',
    );
    expect(native).toContain(
      'inline-size: calc(100% + var(--ui-slider-target) - var(--ui-slider-thumb));',
    );
  });
});
