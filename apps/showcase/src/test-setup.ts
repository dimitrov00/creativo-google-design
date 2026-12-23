import { vi } from 'vitest';

// The showcase's world reads the real day once, as its clock module loads
// (`app/screens/world/showcase-clock.ts`), and moves the fixtures to it.
// The specs read the fixtures as written: the clock is stopped at their now,
// `FIXTURE_NOW_UTC_MS` (Monday 28 September 2026, 09:00 in Sofia), while the
// module loads, so its shift is 0 — then runs on, so no other spec reads a
// stopped clock. `showcase-clock.spec.ts` holds the instant to the fixture's.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(Date.UTC(2026, 8, 28, 6));
await import('./app/screens/world/showcase-clock');
vi.useRealTimers();

// jsdom does not implement matchMedia — DesignSystemPreferences reads
// prefers-color-scheme through it, app.config.ts prefers-reduced-motion, and
// the medal and client-card pages their width probes.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom does not implement ResizeObserver — the anatomy diagram (sc-anatomy)
// and the DS scroll row, menu and modal sheet observe their boxes with it.
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe(): void {
      // no-op: jsdom has no real layout to observe
    }
    unobserve(): void {
      // no-op
    }
    disconnect(): void {
      // no-op
    }
  } as unknown as typeof ResizeObserver;
}

// jsdom does not measure a Range — `ui-choice-tiles` reads its labels' own
// width with one, in a frame that may run after the test has moved on.
if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}
