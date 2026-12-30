import { InjectionToken } from '@angular/core';
import type {
  AnalyticsCallPorts,
  AnalyticsCachePorts,
  RebookTrialCallPorts,
  BookingLinkCallPorts,
} from '@creativo/domains/analytics/ports';

/**
 * The staff «Анализи» screen's report (`AnalyticsCallPorts`,
 * `docs/designs/staff-analytics.md`): `requestReport`, the
 * `staffAnalytics` callable over the one typed client — eager, like every
 * callable bundle.
 */
export const ANALYTICS_CALL_PORTS = new InjectionToken<AnalyticsCallPorts>(
  'ANALYTICS_CALL_PORTS',
);

export const BOOKING_LINK_CALL_PORTS = new InjectionToken<BookingLinkCallPorts>(
  'BOOKING_LINK_CALL_PORTS',
);

/**
 * The device's cache of analytics reports (`AnalyticsCachePorts`) —
 * `localStorage`, figures and day rows only, keyed by account; the session
 * clears it on sign-out and on an account switch, the screen on a refusal.
 */
export const ANALYTICS_CACHE_PORTS = new InjectionToken<AnalyticsCachePorts>(
  'ANALYTICS_CACHE_PORTS',
);

export const REBOOK_TRIAL_CALL_PORTS = new InjectionToken<RebookTrialCallPorts>(
  'REBOOK_TRIAL_CALL_PORTS',
);
