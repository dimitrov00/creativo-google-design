import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiCompanion } from '@creativo/ui/loyalty';
import { FIRST_LOOK, LOOKS, type Look } from './companion.fixture';

@Component({
  selector: 'sc-ex-companion-looks',
  imports: [UiCompanion, UiStack, UiTextDirective],
  styleUrl: './companion.examples.css',
  template: `
    <ui-stack uiSpacing="compact" uiAlignment="center">
      <button
        type="button"
        uiCompanion
        [uiLook]="wearing().look"
        class="sc-companion-usage__pip"
        aria-label="Show the next look"
        (click)="change()"
      ></button>
      <p
        uiText
        uiFont="footnote"
        uiForegroundStyle="secondary"
        role="status"
        class="sc-companion-usage__line"
      >
        {{ wearing().name }}
      </p>
    </ui-stack>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionLooksExample {
  private readonly worn = signal(0);
  protected readonly wearing = computed<Look>(
    () => LOOKS[this.worn() % LOOKS.length] ?? FIRST_LOOK,
  );

  protected change(): void {
    this.worn.update((worn) => worn + 1);
  }
}
