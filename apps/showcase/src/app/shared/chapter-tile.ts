import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIcon, type UiIconName } from '@creativo/ui/foundations';

/**
 * A chapter's tile, after the HIG's category tiles: the chapter's mark,
 * large, on the plate, with its name and how many pages it holds under it.
 * The mark is ink, like everything drawn on the plate.
 */
@Component({
  selector: 'sc-chapter-tile',
  imports: [RouterLink, UiIcon],
  template: `
    <article class="sc-chapter">
      <div class="sc-chapter__plate sc-plate" aria-hidden="true">
        @if (scIcon(); as mark) {
          <ui-icon [uiName]="mark" class="sc-chapter__mark" />
        }
      </div>
      <a [routerLink]="scPath()" class="sc-chapter__link">{{ scName() }}</a>
      @if (scNote(); as note) {
        <span class="sc-chapter__count">{{ note }}</span>
      } @else if (scCount(); as count) {
        <span class="sc-chapter__count"
          >{{ count }} {{ count === 1 ? 'page' : 'pages' }}</span
        >
      }
    </article>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-chapter {
      position: relative;
      display: grid;
      color: var(--sys-color-foreground);
    }
    .sc-chapter__plate {
      display: grid;
      place-items: center;
      aspect-ratio: 16 / 10;
      margin-block-end: 0.625rem;
      border-radius: 1rem;
      transition: scale var(--sys-motion-duration-instant)
        var(--sys-motion-ease-standard);
    }
    .sc-chapter__mark {
      font-size: 3.5rem;
      color: var(--sys-color-foreground);
    }
    @media (hover: hover) {
      .sc-chapter:has(.sc-chapter__link:hover) .sc-chapter__plate {
        scale: 1.015;
      }
    }
    .sc-chapter:has(.sc-chapter__link:active) .sc-chapter__plate {
      scale: 0.985;
    }
    .sc-chapter:has(.sc-chapter__link:focus-visible) .sc-chapter__plate {
      outline: var(--sys-focus-ring-width) solid var(--sys-color-ring);
      outline-offset: var(--sys-focus-ring-offset);
    }
    .sc-chapter__link {
      justify-self: start;
      color: inherit;
      font: 600 1.0625rem/1.25 var(--sys-font-family-text);
      font-variant-numeric: tabular-nums;
      text-decoration: none;
      outline: none;
    }
    .sc-chapter__link::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    .sc-chapter__count {
      font: var(--sys-font-footnote);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-secondary-label);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScChapterTile {
  readonly scName = input.required<string>();
  readonly scPath = input.required<string>();
  readonly scIcon = input<UiIconName | null>(null);
  /** How many pages the chapter holds. */
  readonly scCount = input<number | null>(null);
  /** A line about the tile, shown in the count's place. */
  readonly scNote = input<string | null>(null);
}
