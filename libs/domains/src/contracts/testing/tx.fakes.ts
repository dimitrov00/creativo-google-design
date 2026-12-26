import type { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import type {
  ClockPorts,
  IdPorts,
  TimerPorts,
} from '@creativo/domains/contracts/ports';
import {
  FIXTURE_NOW_UTC_MS,
  pinnedNowUtcMs,
  sequentialIds,
} from './test-support';

/** `CLOCK_PORTS` — the pinned instant, `FIXTURE_NOW_UTC_MS` unless given. */
export function memoryClockPorts(
  nowUtcMs: UtcEpochMs = FIXTURE_NOW_UTC_MS,
): ClockPorts {
  return { nowUtcMs: pinnedNowUtcMs(nowUtcMs) };
}

/** `ID_PORTS` — `prefix-1`, `prefix-2`, … in call order (`sequentialIds`). */
export function memoryIdPorts(prefix?: string): IdPorts {
  return { nextId: sequentialIds(prefix) };
}

/** `TIMER_PORTS` — no waiting: each delay resolves at once, recorded in the spec's array. */
export function immediateTimerPorts(delays: number[] = []): TimerPorts {
  return {
    delay: async (ms) => {
      delays.push(ms);
    },
  };
}
