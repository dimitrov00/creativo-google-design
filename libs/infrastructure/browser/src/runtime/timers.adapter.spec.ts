import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserTimerPorts } from './timers.adapter';

describe('browserTimerPorts — TIMER_PORTS', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves after the delay asked for, never before', async () => {
    vi.useFakeTimers();
    let done = false;
    const waited = browserTimerPorts()
      .delay(250)
      .then(() => {
        done = true;
      });
    await vi.advanceTimersByTimeAsync(249);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waited;
    expect(done).toBe(true);
  });
});
