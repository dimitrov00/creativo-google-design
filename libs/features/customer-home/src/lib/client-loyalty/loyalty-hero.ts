import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import { UiCard, UiFlow, UiStack } from '@creativo/ui/layout-and-organization';
import { UiCompanion, type UiCompanionLook } from '@creativo/ui/loyalty';
import { UiBadge, UiGauge } from '@creativo/ui/status';
import type { CompanionLineVm } from './client-loyalty.vm';

/**
 * The balance, and what it means next. Pip looks over the edge of the panel
 * and says one line at a time. A tap brings the next one. With Pip switched
 * off the panel keeps its first and most pressing line.
 */
@Component({
  selector: 'lib-loyalty-hero',
  imports: [
    TranslocoDirective,
    UiBadge,
    UiCard,
    UiCompanion,
    UiFlow,
    UiForegroundStyleDirective,
    UiGauge,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  templateUrl: './loyalty-hero.html',
  styleUrl: './loyalty-hero.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoyaltyHero {
  readonly balance = input.required<string>();
  readonly unit = input.required<string>();
  readonly tier = input<string | null>(null);
  readonly paused = input(false);
  readonly look = input<UiCompanionLook | null | undefined>(null);
  readonly lines = input.required<readonly CompanionLineVm[]>();

  /** New facts start again from the most pressing one. */
  protected readonly turn = linkedSignal({
    source: this.lines,
    computation: () => 0,
  });
  protected readonly current = computed(() => this.lines()[this.turn()]);
  /** Read out only after a tap, never while the page is still arriving. */
  protected readonly spoken = signal('');

  protected next(): void {
    const count = this.lines().length;
    if (count < 2) return;
    this.turn.update((turn) => (turn + 1) % count);
    this.spoken.set(this.current()?.text ?? '');
  }
}
