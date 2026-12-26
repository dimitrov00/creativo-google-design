import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/* The Instagram mark moved into the icon registry as `social.instagram`
   (libs/ui/foundations/icons, a vector entry) — brand marks are vocabulary, not
   per-feature SVG. What stays here is a CONTROL, not a glyph: */

/** Animated hamburger ⟷ close — the pre-migration landing's two-line mark:
 *  two bars pivot into an ✕ (not v2's three-bar morph, by design call). */
@Component({
  selector: 'cr-menu-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'cr-menu-icon',
    '[attr.data-open]': 'open() ? "" : null',
    'aria-hidden': 'true',
  },
  template: `<span class="cr-menu-icon__bar" data-bar="top"></span
    ><span class="cr-menu-icon__bar" data-bar="bottom"></span>`,
  styleUrl: './icons.css',
})
export class MenuIconComponent {
  readonly open = input(false);
}
