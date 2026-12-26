import type { ClockPorts } from '@creativo/domains/contracts/ports';
import { UtcEpochMs, defect } from '@creativo/domains/foundation/primitives';

/**
 * The instant now, as an absolute `UtcEpochMs` — the zone is the caller's to
 * apply (a location's, through `ZonedTimeSystem`). The runtime clock is
 * always inside `UtcEpochMs`'s window, so a refusal is a broken host, not an
 * expected outcome.
 */
export const browserClockPorts = (): ClockPorts => ({
  nowUtcMs: () => {
    const now = UtcEpochMs.of(Date.now());
    return now.ok
      ? now.value
      : defect(`the browser clock is unreadable: ${String(now.error.raw)}`);
  },
});
