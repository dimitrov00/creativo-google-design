import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiAsyncImage } from '@creativo/ui/content';
import { UiSelectionMark } from '@creativo/ui/selection-and-input';
import { UiFrameDirective, UiRadiusDirective } from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';

/** Three of the shop's pictures, as `/work` serves them, each named by
 *  what it shows: the name is the control's, so a reader tells them apart. */
const PICTURES = [
  { src: '/work/modern-cut.jpg', name: 'Подстригване' },
  { src: '/work/fade-styling.jpg', name: 'Фейд' },
  { src: '/work/beard-shave.jpg', name: 'Бръснене' },
] as const;

type Picture = (typeof PICTURES)[number];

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
      @for (picture of pictures; track picture.src) {
        <button
          type="button"
          class="sc-selection-mark-tile"
          role="checkbox"
          uiInteractive
          uiRadius="regular"
          [attr.aria-label]="picture.name"
          [attr.aria-checked]="chosen().includes(picture)"
          (click)="toggle(picture)"
        >
          <ui-async-image
            [uiSrc]="picture.src"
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
  protected readonly chosen = signal<readonly Picture[]>([PICTURES[1]]);

  protected toggle(picture: Picture): void {
    this.chosen.update((chosen) =>
      chosen.includes(picture)
        ? chosen.filter((each) => each !== picture)
        : [...chosen, picture],
    );
  }
}
