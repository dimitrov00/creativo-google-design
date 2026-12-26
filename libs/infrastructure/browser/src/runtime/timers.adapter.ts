import type { TimerPorts } from '@creativo/domains/contracts/ports';

/** Wait `ms` milliseconds on the platform's `setTimeout` — never a clock read. */
export const browserTimerPorts = (): TimerPorts => ({
  delay: (ms) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }),
});
