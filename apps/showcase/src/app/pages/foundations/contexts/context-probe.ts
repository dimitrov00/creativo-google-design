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
import { type UiContext, injectUiEnvironment } from '@creativo/ui/environment';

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
  ['data-icon-only', 'icon-only'],
  ['data-role', null],
  ['data-primary-action', 'primary action'],
  ['data-on-media', 'on media'],
];

const LOOK_ATTRIBUTES = LOOK.map(([attribute]) => attribute);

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
      };
      read();
      // A look that changes later (an override, a theme) is read again.
      if (typeof MutationObserver === 'undefined') return;
      const observer = new MutationObserver(read);
      observer.observe(host, {
        attributes: true,
        attributeFilter: LOOK_ATTRIBUTES,
      });
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
