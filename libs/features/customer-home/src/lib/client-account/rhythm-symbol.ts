import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';
import type { ClientRhythmMarkVm } from './client-rhythm.vm';

/** The count and state are spoken by the enclosing control or section. */
@Component({
  selector: 'lib-rhythm-symbol',
  imports: [UiIcon],
  template: '<ui-icon [uiName]="symbol()" />',
  host: {
    'aria-hidden': 'true',
    '[class.rhythm-active]': "symbol() === 'loyalty.rhythm.active'",
  },
  styleUrl: './rhythm-symbol.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RhythmSymbol {
  readonly symbol = input.required<ClientRhythmMarkVm['symbol']>();
}
