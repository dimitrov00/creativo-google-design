import { Directive, Injector, inject, signal } from '@angular/core';
import {
  SHEET_STAGED,
  climbStages,
} from '@creativo/ui/layout-and-organization';

/** Let the shell slide in before laying out the form. A new mode gets
 * its own stage so settling the menu never also builds all five rows. */
@Directive({ selector: '[libCompanionStage]', exportAs: 'libCompanionStage' })
export class AdminCompanionStage {
  readonly stage = signal(inject(SHEET_STAGED) ? 0 : 1);

  constructor() {
    if (this.stage() === 0) climbStages(this.stage, 1, inject(Injector));
  }
}
