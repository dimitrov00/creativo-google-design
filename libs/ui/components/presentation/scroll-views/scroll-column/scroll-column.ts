import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import { keyboardScrollStop } from '../scroll-stop/scroll-stop';
import type { UiSpacing } from '@creativo/ui/layout-and-organization';

/** SwiftUI parity: `.scrollTargetBehavior(.viewAligned)` alignment, on the vertical axis. */
export type UiScrollColumnSnap = 'none' | 'start' | 'center';

/**
 * SwiftUI parity: `ScrollView(.vertical)` with a bound — the vertical
 * counterpart of `ui-scroll-row`. A column that stacks its children and
 * scrolls them inside a frame no taller than
 * `--ui-scroll-column-max-block-size` (the consumer sets it on the host;
 * unset, the column is as tall as its content and never scrolls, so a short
 * list costs nothing). Two deliberate differences from the row: the scroll
 * indicator stays VISIBLE (HIG: an indicator tells people that content
 * scrolls — only carousels hide it), and the snap is PROXIMITY, never
 * mandatory — a vertical frame that refuses to rest between its items traps
 * the thumb at its end. Scrolling chains to the page when the frame is
 * done, as a nested scroll view should.
 *
 * Like the row, a column that overflows and holds nothing focusable becomes
 * a keyboard stop (`keyboardScrollStop`): `tabindex="0"`, `role="group"`
 * and `uiLabel` as its name, lifted when it no longer needs them.
 *
 * @uiPurpose A column that stacks its children and scrolls them vertically
 *   inside a frame of capped height.
 * @uiSwiftUI `ScrollView(.vertical)`
 * @uiAliases vertical scroll, scroll area, overflow-y, max-height, scrollable
 *   list
 * @uiNotThis A sideways carousel is `ui-scroll-row`.
 */
@Component({
  selector: 'ui-scroll-column',
  template: `<ng-content />`,
  styleUrl: './scroll-column.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-scroll-column',
    '[attr.data-snap]': 'uiSnap()',
    '[attr.data-spacing]': 'uiSpacing()',
  },
})
export class UiScrollColumn {
  readonly uiSnap = input<UiScrollColumnSnap>('none');
  readonly uiSpacing = input<UiSpacing>('regular');
  /**
   * The column's name when it becomes a keyboard stop (static content that
   * overflows). A consumer's own `aria-label`/`aria-labelledby` wins.
   */
  readonly uiLabel = input<string | null>(null);

  constructor() {
    keyboardScrollStop('block', this.uiLabel);
  }
}
