import type { FlagName } from '@creativo/domains/contracts/components';
import type { FlagsPorts } from '@creativo/domains/contracts/ports';

/** `FLAGS_PORTS` — the named flags on, every other off (all off unless given). */
export function memoryFlagsPorts(on: readonly FlagName[] = []): FlagsPorts {
  return { flagOn: (key) => on.includes(key) };
}
