import type { IdPorts } from '@creativo/domains/contracts/ports';

/** A fresh document id: the platform's `crypto.randomUUID()` (a v4 UUID). */
export const browserIdPorts = (): IdPorts => ({
  nextId: () => crypto.randomUUID(),
});
