import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiAsyncImage, UiSelectionMark } from '@creativo/ui/controls';
import {
  UiFrameDirective,
  UiInteractiveDirective,
  UiRadiusDirective,
} from '@creativo/ui/modifiers';

/** Three of the shop's pictures, as `/work` serves them. */
const PICTURES = [
  '/work/modern-cut.jpg',
  '/work/fade-styling.jpg',
  '/work/beard-shave.jpg',
] as const;

@Component({
  selector: 'sc-ex-selection-mark-choosing',
  imports: [
    UiAsyncImage,
    UiFrameDirective,
    UiInteractiveDirective,
    UiRadiusDirective,
    UiSelectionMark,
  ],
  styleUrl: './selection-mark.examples.css',
  template: `
    <div class="sc-selection-mark-tiles">
      @for (picture of pictures; track picture) {
        <button
          type="button"
          class="sc-selection-mark-tile"
          role="checkbox"
          uiInteractive
          uiRadius="regular"
          aria-label="Снимка"
          [attr.aria-checked]="chosen().includes(picture)"
          (click)="toggle(picture)"
        >
          <ui-async-image
            [uiSrc]="picture"
            uiAlt=""
            uiRatio="1 / 1"
            uiRadius="regular"
            uiFrame
            uiFrameWidth="100%"
          />
          <ui-selection-mark
            class="sc-selection-mark-tile__mark"
            [uiSelected]="chosen().includes(picture)"
          />
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionMarkChoosingExample {
  protected readonly pictures = PICTURES;
  protected readonly chosen = signal<readonly string[]>([PICTURES[1]]);

  protected toggle(picture: string): void {
    this.chosen.update((chosen) =>
      chosen.includes(picture)
        ? chosen.filter((each) => each !== picture)
        : [...chosen, picture],
    );
  }
}
