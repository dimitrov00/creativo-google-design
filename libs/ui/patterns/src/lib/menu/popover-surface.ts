import {
  InjectionToken,
  signal,
  type Provider,
  type WritableSignal,
} from '@angular/core';

/**
 * A floating surface that may hold a segmented run as its own content:
 * `ui-menu`'s, and `ui-search-field`'s card of suggestions. ≙ a SwiftUI
 * `Menu` drawing its own platter: the List inside never paints its
 * container, so the surface paints itself, and only learns from the run
 * that it holds one (a value its content hands up, never a selector
 * reaching into the content).
 *
 * A run standing directly on the surface (in its `menu` context) adds one
 * to `holdsList` while it lives and takes it back when it goes. The surface
 * stamps `data-holds-list` on its own part while the count is above zero,
 * and its own sheet draws the popover's list recipe from that (menu.css,
 * «A SEGMENTED RUN»).
 *
 * ONE TOKEN, THIS ONE. `UiListGroup` (`../list-group/list-group`) injects
 * it optionally, so a surface that provided a token of its own would never
 * be told, and nothing would say so: the platter would be gone. The search
 * field's card learns the same fact without the token: it reads its
 * projected runs through a content query (`search-field.ts`), because
 * injecting the run there would close a provider cycle.
 */
export interface UiPopoverSurface {
  /** How many runs stand on the surface. Written only by the runs. */
  readonly holdsList: WritableSignal<number>;
}

/** Provided by a floating surface, injected (optionally) by a run on it. */
export const UI_POPOVER_SURFACE = new InjectionToken<UiPopoverSurface>(
  'UI_POPOVER_SURFACE',
);

/**
 * The surface's own record, in its `providers` (not `viewProviders`: the
 * runs are projected content). The surface reads it back with
 * `inject(UI_POPOVER_SURFACE, { self: true })`, so the count is never a
 * public field of the element.
 */
export function provideUiPopoverSurface(): Provider {
  return {
    provide: UI_POPOVER_SURFACE,
    useFactory: (): UiPopoverSurface => ({ holdsList: signal(0) }),
  };
}
