import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  linkedSignal,
} from '@angular/core';
import { UiSkeleton } from '@creativo/ui/status';

export type UiAsyncImageState = 'idle' | 'loaded' | 'error';

/**
 * Custom element — SwiftUI `AsyncImage(url:) { image } placeholder: { … }`:
 * a lazily-loaded cover image that shows a placeholder surface until the
 * bytes arrive, then fades the picture in. One component instead of the
 * img-or-fallback + placeholder-background pattern hand-rolled per gallery.
 *
 * - Projected `[uiPlaceholder]` content is the placeholder; when none is
 *   projected a `ui-skeleton` fills in (one placeholder surface per role).
 * - `uiSrc: null` renders the placeholder permanently (the services
 *   gradient-fallback case).
 * - `uiRatio` takes a raw CSS `aspect-ratio` value ('4 / 5') — like
 *   UiFrame, intrinsic media geometry has no finite semantic scale.
 *   Without it, the host takes its size from the loaded image or the
 *   consumer's frame.
 * - `--ui-async-image-zoom` is a HOVER's zoom, and only a hover's (owner
 *   ruling R10, 2026-12-16; ≙ `.scaleEffect` on the image inside its
 *   `.clipShape`, driven by `.onHover`): a caller sets it under its own
 *   `:hover`, on the image's host. The picture moves only where a pointer
 *   can hover (`@media (hover: hover)`); a press is the state layer's, so
 *   no caller zooms on `:active`.
 *
 * @uiPurpose A lazily loaded cover image that shows a placeholder until the
 *   picture arrives, then fades it in.
 * @uiSwiftUI `AsyncImage`
 * @uiAliases image, img, picture, photo, lazy image, cover
 * @uiNotThis A person's face is `ui-avatar`; a picture with a caption over it
 *   is `ui-media-card`.
 * @uiCssVar --ui-async-image-position The focal point of a cropped picture, inherited from its frame or avatar. Defaults to center.
 * @uiCssVar --ui-async-image-zoom How far the picture is scaled inside its frame on hover, in place of none, set on the ui-async-image itself under the caller's own `:hover` (a gallery tile's hover zoom: the frame, its ring and its corners stay put). Hover only: it moves the picture only where a pointer can hover, and never answers a press. It does not inherit, so an image nested deeper never zooms with it.
 */
@Component({
  selector: 'ui-async-image',
  imports: [UiSkeleton],
  template: `
    <div class="ui-async-image__placeholder">
      <ng-content select="[uiPlaceholder]">
        <ui-skeleton class="ui-async-image__skeleton" />
      </ng-content>
    </div>
    @if (uiSrc(); as src) {
      <img
        class="ui-async-image__image"
        [src]="src"
        [alt]="uiAlt()"
        loading="lazy"
        (load)="state.set('loaded')"
        (error)="state.set('error')"
      />
    }
  `,
  styleUrl: './async-image.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-async-image',
    '[attr.data-state]': 'state()',
    '[attr.data-ring]': "uiRing() ? '' : null",
    '[style.aspect-ratio]': 'uiRatio() ?? null',
  },
})
export class UiAsyncImage {
  readonly uiSrc = input<string | null>(null);
  readonly uiAlt = input('');
  /** Raw CSS aspect-ratio (e.g. '4 / 5') — see class docs. */
  readonly uiRatio = input<string | undefined>(undefined);
  /** Inset hairline over the image (the shared 1px separator ring). */
  readonly uiRing = input(false);

  /** Resets to 'idle' whenever the source changes. */
  protected readonly state = linkedSignal<string | null, UiAsyncImageState>({
    source: this.uiSrc,
    computation: () => 'idle',
  });
}
