import { type Signal, effect, untracked } from '@angular/core';
import type {
  AnalyticsAddress,
  StaffAnalyticsStore,
} from '../staff-analytics.store';

/** The analytics screen's route-bound inputs — `?span=`, `?from=`, `?to=`, `?barber=`, `?location=`. */
export interface AnalyticsRouteInputs {
  readonly span: Signal<string | undefined>;
  readonly from: Signal<string | undefined>;
  readonly to: Signal<string | undefined>;
  readonly barber: Signal<string | undefined>;
  readonly location: Signal<string | undefined>;
}

/**
 * THE ANALYTICS URL AS INPUTS (`docs/designs/staff-analytics-v2.md`, State
 * and URL): the URL's text, handed to the store, which parses it ONCE at its
 * edge. Called from the page's constructor (an injection context).
 *
 * ONE effect for the five parameters, where the schedule's `route-inputs.ts`
 * has one each: they name one reading together, so an address is handed on
 * whole. The router sets them in one task, before the effect runs. An ABSENT
 * parameter reaches a route-bound input as `undefined` — the binder sets
 * every declared input from the route's data — and is handed on as `null`.
 *
 * The URL is an INPUT here and an OUTPUT of the store — each pick replaces
 * it — and the store tells the echo of its own write from an ask
 * (`applyRoute`).
 *
 * The store call is UNTRACKED: it reads the published address before it
 * records the new one, and a read inside the effect's own tracking would
 * make the effect depend on the signal it changes. The store never navigates
 * inside this first activation: its write is deferred to the next task
 * (`injectPageQueryWrite`).
 */
export function bindAnalyticsRouteInputs(
  page: AnalyticsRouteInputs,
  store: StaffAnalyticsStore,
): void {
  effect(() => {
    const address: AnalyticsAddress = {
      span: page.span() ?? null,
      from: page.from() ?? null,
      to: page.to() ?? null,
      barber: page.barber() ?? null,
      location: page.location() ?? null,
    };
    untracked(() => store.applyRoute(address));
  });
}
