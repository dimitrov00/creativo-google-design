import { Directive, Injector, inject, signal } from '@angular/core';
import {
  SHEET_STAGED,
  climbStages,
} from '@creativo/ui/layout-and-organization';

/** Give the named sheet and its controls the opening frame, followed
 * by the deadline and rules, then the dated list. Each presentation
 * owns its pending frames so a quick dismissal cancels remaining work. */
@Directive({ selector: '[libRhythmStages]', exportAs: 'libRhythmStages' })
export class RhythmStages {
  readonly stage = signal(inject(SHEET_STAGED) ? 0 : 2);

  constructor() {
    if (this.stage() === 0) climbStages(this.stage, 2, inject(Injector));
  }
}
