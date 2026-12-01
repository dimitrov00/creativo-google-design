import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ScThumb, THUMB_SLUGS, slugOf } from './thumb';

/**
 * An index tile, after the HIG's: a plate with a live thumbnail of the
 * element (`sc-thumb`) and the tag it is written with in a corner, and the
 * page's name under the plate. The whole tile is pressed, but only its name
 * is the link: the thumbnail holds real controls, and a control nested in a
 * link is invalid markup, so the link is stretched over the tile and the
 * plate stays outside it.
 */
@Component({
  selector: 'sc-tile',
  imports: [RouterLink, ScThumb],
  template: `
    <article class="sc-tile">
      <div class="sc-tile__plate">
        @if (pictured()) {
          <sc-thumb [scSlug]="slug()" />
        }
        @if (tag(); as written) {
          <span
            class="sc-tile__tag"
            [attr.data-alone]="pictured() ? null : ''"
            aria-hidden="true"
            >{{ written }}</span
          >
        }
        @if (scCount() > 1) {
          <span class="sc-tile__more" aria-hidden="true"
            >+{{ scCount() - 1 }}</span
          >
        }
      </div>
      <a [routerLink]="scPath()" class="sc-tile__link">{{ scName() }}</a>
    </article>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-tile {
      position: relative;
      display: grid;
      gap: 0.625rem;
      color: var(--sys-color-foreground);
    }
    .sc-tile__plate {
      position: relative;
      display: grid;
      place-items: center;
      block-size: 9rem;
      /* The floor of the plate is the tag's: a thumbnail stops above it. */
      padding-block: 0.5rem 1.5rem;
      border-radius: 1rem;
      background-color: var(--sys-color-surface-secondary);
      background-image: radial-gradient(
        color-mix(in srgb, var(--sys-color-foreground) 10%, transparent) 1px,
        transparent 1px
      );
      background-size: 14px 14px;
      /* The edge that answers a pointer or a finger: drawn inside the
         plate, so nothing moves when it appears. */
      box-shadow: inset 0 0 0 0 var(--sys-color-foreground);
      overflow: hidden;
      transition:
        box-shadow var(--sys-motion-duration-instant)
          var(--sys-motion-ease-standard),
        scale var(--sys-motion-duration-instant) var(--sys-motion-ease-standard);
    }
    @media (hover: hover) {
      .sc-tile:has(.sc-tile__link:hover) .sc-tile__plate {
        box-shadow: inset 0 0 0 1.5px var(--sys-color-foreground);
      }
    }
    .sc-tile:has(.sc-tile__link:active) .sc-tile__plate {
      box-shadow: inset 0 0 0 1.5px var(--sys-color-foreground);
      scale: 0.985;
    }
    .sc-tile:has(.sc-tile__link:focus-visible) .sc-tile__plate {
      outline: var(--sys-focus-ring-width) solid var(--sys-color-ring);
      outline-offset: var(--sys-focus-ring-offset);
    }
    /* The tag the element is written with: a quiet corner label over a
       thumbnail, the plate's whole subject when there is no thumbnail. */
    .sc-tile__tag {
      position: absolute;
      inset-block-end: 0.375rem;
      inset-inline-start: 0.625rem;
      max-inline-size: calc(100% - 3rem);
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-secondary-label);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .sc-tile__tag[data-alone] {
      position: static;
      max-inline-size: calc(100% - 2rem);
      padding: 0.25rem 0.625rem;
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-capsule);
      background: var(--sys-color-surface);
      font: var(--sys-font-footnote);
      font-family: var(--sys-font-family-mono);
      font-weight: 700;
      color: var(--sys-color-foreground);
    }
    .sc-tile__more {
      position: absolute;
      inset-block-end: 0.375rem;
      inset-inline-end: 0.625rem;
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-secondary-label);
    }
    .sc-tile__link {
      justify-self: start;
      color: inherit;
      font: 600 1.0625rem/1.25 var(--sys-font-family-text);
      font-variant-numeric: tabular-nums;
      text-decoration: none;
      outline: none;
    }
    /* The link, stretched over the whole tile. */
    .sc-tile__link::after {
      content: '';
      position: absolute;
      inset: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScTile {
  readonly scName = input.required<string>();
  readonly scPath = input.required<string>();
  /** The element the plate names; a page of no element shows no tag. */
  readonly scElement = input<string | null>(null);
  /** How many elements the page documents. */
  readonly scCount = input(1);

  protected readonly slug = computed(() => slugOf(this.scPath()));
  protected readonly pictured = computed(() => THUMB_SLUGS.has(this.slug()));

  protected readonly tag = computed(() => {
    const element = this.scElement();
    if (element === null) return this.pictured() ? null : this.scName();
    return element.startsWith('ui-') ? `<${element}>` : `[${element}]`;
  });
}
