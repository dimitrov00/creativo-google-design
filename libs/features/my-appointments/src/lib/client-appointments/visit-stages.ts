import { Directive, Injector, inject, signal } from '@angular/core';
import {
  SHEET_STAGED,
  climbStages,
} from '@creativo/ui/layout-and-organization';

/** Header, quick actions, people and location, then charges and cancellation. */
const LAST_STAGE = 3;

/** Each sheet gets its own lifetime. Dismissing it cancels pending frames. */
@Directive({ selector: '[libVisitStages]', exportAs: 'libVisitStages' })
export class VisitStages {
  readonly stage = signal(inject(SHEET_STAGED) ? 0 : LAST_STAGE);

  constructor() {
    if (this.stage() === 0)
      climbStages(this.stage, LAST_STAGE, inject(Injector));
  }
}
