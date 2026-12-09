import type { FlagName } from '@core/components';
import type { FlagsPorts } from '@core/ports';

/** `FLAGS_PORTS` — the named flags on, every other off (all off unless given). */
export function memoryFlagsPorts(on: readonly FlagName[] = []): FlagsPorts {
  return { flagOn: (key) => on.includes(key) };
}
