import { Directive, booleanAttribute, input } from '@angular/core';

/**
 * The one caption under a sample that is not a figure: a line in mono for
 * the attributes or the measurements that describe what is drawn above it.
 * `scLive` marks a caption that reads out state someone changes by using
 * the demo, so it is told apart from a fixed label. The look is global
 * (`.sc-caption`, styles.css): a directive carries no styles.
 *
 * A figure's own caption is `sc-figure`'s; this is for a sample that fills
 * its row and cannot stand in a figure.
 */
@Directive({
  selector: '[scCaption]',
  host: {
    class: 'sc-caption',
    // A caption is documentation, also when it stands inside a sample.
    'data-sc-prose': '',
    '[attr.data-live]': "scLive() ? '' : null",
    '[attr.data-tone]': "scTone() === 'media' ? 'media' : null",
  },
})
export class ScCaption {
  /** The caption reads out live state. */
  readonly scLive = input(false, { transform: booleanAttribute });
  /** `media` on a media-tone canvas, where the words wear on-media ink. */
  readonly scTone = input<'default' | 'media'>('default');
}
