import {
  DestroyRef,
  Directive,
  ElementRef,
  InjectionToken,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { type UiContext, injectUiEnvironment } from '@creativo/ui/foundations';

/**
 * The attributes the elements stamp their look with (`uiButton`,
 * `ui-label`, the badge's prominence and tone and the heading's prominence,
 * the list row's background and layout, then the fields, the toggles, the
 * pickers and the menu), in the order a reading prints them. A value prints
 * itself; a flag (`data-icon-only=""`) prints its name.
 */
const LOOK: readonly (readonly [attribute: string, flag: string | null])[] = [
  ['data-label-style', null],
  ['data-button-style', null],
  ['data-text-field-style', null],
  ['data-tint', null],
  ['data-control-size', null],
  ['data-prominence', null],
  ['data-tone', null],
  ['data-header-prominence', null],
  ['data-row-background', null],
  ['data-row-layout', null],
  ['data-size', null],
  ['data-alignment', null],
  ['data-placement', null],
  ['data-fill', 'fill'],
  ['data-glass', 'glass'],
  ['data-icon-only', 'icon-only'],
  ['data-role', null],
  ['data-primary-action', 'primary action'],
  ['data-on-media', 'on media'],
];

const LOOK_ATTRIBUTES = LOOK.map(([attribute]) => attribute);

/**
 * The knobs each element documents (its docblock's «KNOBS»), which the
 * context sheet and a theme's sheet set on it: read off its computed style,
 * so a reading says what a sheet set there and nothing else. Unset, a knob
 * is empty, as each falls back to its token inside the element's sheet.
 */
const KNOBS: Readonly<Record<string, readonly string[]>> = {
  'ui-button': [
    '--ui-button-radius',
    '--ui-button-font',
    '--ui-button-font-weight',
    '--ui-button-ink',
    '--ui-button-padding-block',
    '--ui-button-padding-inline',
  ],
  'ui-list-row': ['--ui-list-row-fill', '--ui-list-row-radius'],
};

/** A value as a reading prints it: a token by its name (`var(--control-
 *  radius-capsule)` → `radius-capsule`), short, the rest elided. */
const MAX_VALUE = 28;
const shortened = (value: string): string => {
  const named = value.replace(/var\(--(?:sys-|control-)?([\w-]+)\)/g, '$1');
  return named.length > MAX_VALUE ? `${named.slice(0, MAX_VALUE - 1)}…` : named;
};

/** The knobs a sheet set on an element, as a reading prints them. */
function knobsOf(host: Element): readonly string[] {
  const names = Object.entries(KNOBS).find(([className]) =>
    host.classList.contains(className),
  )?.[1];
  if (names === undefined) return [];
  const style = getComputedStyle(host);
  const knobs: string[] = [];
  for (const name of names) {
    const value = style.getPropertyValue(name).trim();
    if (value === '') continue;
    const short = name.replace(/^--ui-[a-z]+(?:-row)?-/, '');
    knobs.push(`${short}: ${shortened(value)}`);
  }
  return knobs;
}

/** The look an element stamps, as a reading prints it. */
function stampsOf(host: Element): readonly string[] {
  const stamps: string[] = [];
  for (const [attribute, flag] of LOOK) {
    const value = host.getAttribute(attribute);
    if (value !== null) stamps.push(flag ?? value);
  }
  return stamps;
}

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((stamp, index) => stamp === b.at(index));

/**
 * What collects a cell's probes: the cell, for every probe made under it,
 * whether written in the cell's content or in a sample's own template.
 */
export interface ScContextReadings {
  register(probe: ScContextProbe): void;
  unregister(probe: ScContextProbe): void;
}

export const SC_CONTEXT_READINGS = new InjectionToken<ScContextReadings>(
  'ScContextReadings',
);

/**
 * A showcase-only probe on an element of the Contexts page: it asks DI where
 * its element stands (`injectUiEnvironment`, the call every element will
 * make) and reads the look the element resolved there off its own `data-*`
 * attributes. Nothing on the page is written by hand: `sc-context-cell`
 * prints what its probes read.
 *
 * On a container's own element (a `ui-list-row`) the probe reads where the
 * container stands, never what it gives its content, as an element there
 * would. Written inside a container that projects nothing (`ui-alert`), the
 * probe never reaches the DOM, but Angular still makes it in the
 * container's injector, so it reads what the container gives.
 */
@Directive({
  selector: '[scContextProbe]',
  host: { '[attr.data-sc-probe]': 'scContextProbe()' },
})
export class ScContextProbe {
  /**
   * What the probe reads for, when its cell holds more than one element
   * («trigger»); empty for the cell's one element.
   */
  readonly scContextProbe = input('');

  private readonly environment = injectUiEnvironment();

  /** Where the element stands, read from DI. */
  readonly context = computed<UiContext>(() => this.environment().context);

  /** The look the element stamps, read off its attributes once drawn. */
  readonly stamps = signal<readonly string[]>([]);

  /** The knobs a sheet set on it there (`radius: 0`), read off its
   *  computed style once drawn. */
  readonly knobs = signal<readonly string[]>([]);

  constructor() {
    const host = inject<ElementRef<Element>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const readings = inject(SC_CONTEXT_READINGS, { optional: true });
    readings?.register(this);
    destroyRef.onDestroy(() => readings?.unregister(this));
    afterNextRender(() => {
      const read = (): void => {
        const now = stampsOf(host);
        if (!same(now, this.stamps())) this.stamps.set(now);
        const knobs = knobsOf(host);
        if (!same(knobs, this.knobs())) this.knobs.set(knobs);
      };
      read();
      // A look that changes later (an override, a theme) is read again.
      if (typeof MutationObserver === 'undefined') return;
      const observer = new MutationObserver(read);
      observer.observe(host, {
        attributes: true,
        attributeFilter: LOOK_ATTRIBUTES,
      });
      // A theme switched on above it changes its knobs, and maybe nothing
      // it stamps: the switch's own attribute is read for too.
      const scope = host.closest('.sc-sample-theme');
      if (scope !== null) {
        observer.observe(scope, {
          attributes: true,
          attributeFilter: ['data-sample-theme'],
        });
      }
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
