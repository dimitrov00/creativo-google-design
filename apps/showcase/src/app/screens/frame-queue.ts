import { Injectable } from '@angular/core';

/** How many phones boot at once. */
const AT_ONCE = 2;

/**
 * The gallery's phones boot a few at a time. Each one is a whole app
 * starting — its scripts, its route's chunks, its fonts — and two dozen
 * starting together exhaust the browser's connections (the dev server's
 * unbundled modules first of all), so that some never finish. A phone
 * waits its turn here, and gives it back once its page has loaded.
 */
@Injectable({ providedIn: 'root' })
export class ScFrameQueue {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  /** Resolves when the phone may load; call what it resolves with once it has (more than once is harmless). */
  enter(): Promise<() => void> {
    return new Promise((start) => {
      const begin = (): void => {
        this.running += 1;
        let released = false;
        start(() => {
          if (released) return;
          released = true;
          this.running -= 1;
          this.waiting.shift()?.();
        });
      };
      if (this.running < AT_ONCE) begin();
      else this.waiting.push(begin);
    });
  }
}
