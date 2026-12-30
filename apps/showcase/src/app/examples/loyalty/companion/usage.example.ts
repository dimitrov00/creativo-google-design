import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiCard } from '@creativo/ui/layout-and-organization';
import { UiCompanion } from '@creativo/ui/loyalty';

const LINES = [
  '142 points to go for “Hot towel”',
  'Your next visit earns you 25 points.',
  '3 more visits for the “Regular” medal.',
] as const;

@Component({
  selector: 'sc-ex-companion-usage',
  imports: [UiCard, UiCompanion, UiTextDirective],
  styleUrl: './companion.examples.css',
  template: `
    <div class="sc-companion-usage">
      <button
        type="button"
        uiCompanion
        uiLook="styled"
        class="sc-companion-usage__pip"
        aria-label="Pip. Show the next line"
        (click)="next()"
      ></button>
      <ui-card
        uiTone="elevated"
        uiPadding="regular"
        class="sc-companion-usage__panel"
      >
        <p
          uiText
          uiFont="headline"
          role="status"
          class="sc-companion-usage__line"
        >
          {{ line() }}
        </p>
      </ui-card>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionUsageExample {
  private readonly turn = signal(0);
  protected readonly line = computed(() => LINES[this.turn() % LINES.length]);

  protected next(): void {
    this.turn.update((turn) => turn + 1);
  }
}
