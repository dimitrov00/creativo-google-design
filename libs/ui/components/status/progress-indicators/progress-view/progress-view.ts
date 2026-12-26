import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
  type UiControlSize,
} from '@creativo/ui/foundations';
import {
  PROGRESS_VIEW_LOOKS,
  resolveProgressViewLook,
} from './progress-view.context';

/**
 * ≙ SwiftUI `ProgressView()` / `ProgressView(value:)` — the indeterminate
 * spinner ring by default; binding `uiValue` (0…1) switches to the linear
 * determinate bar, exactly like SwiftUI's value-initialized form. The bar
 * fills its container's inline size — consumers own placement/measure.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.11). Unset, the
 * spinner's size is the one where it stands asks for
 * (`progress-view.context.ts`): small in a top bar and beside a row's words,
 * regular elsewhere. Its own input wins, then a size a caller set on an
 * ancestor (`[uiControlSize]`), then the theme's looks, then the table.
 * `data-ui-context` says where it stands.
 *
 * @uiPurpose The loading indicator: a spinner while the length is unknown, a
 *   linear bar once a value is bound.
 * @uiSwiftUI `ProgressView` and `ProgressView(value:)`
 * @uiAliases spinner, loader, loading, progress bar, activity indicator
 * @uiNotThis A circular share of a whole is `ui-progress-ring`; a placeholder
 *   for content still loading is `ui-skeleton`; a busy button draws its own
 *   spinner (`uiButton`).
 */
@Component({
  selector: 'ui-progress-view',
  template: `@if (uiValue() !== undefined) {
    <div class="ui-progress-view__fill"></div>
  }`,
  styleUrl: './progress-view.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-progress-view',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-determinate]': "uiValue() !== undefined ? '' : null",
    '[style.--ui-progress-value]': 'uiValue() ?? null',
    '[attr.role]': "uiValue() !== undefined ? 'progressbar' : 'status'",
    '[attr.aria-label]': 'name()',
    // The turning ring is the only sign that work is going on: it keeps
    // turning, slower, when the system asks for less motion (the bar has
    // no motion of its own to keep).
    '[attr.data-motion-essential]': "uiValue() === undefined ? '' : null",
    '[attr.aria-valuemin]': 'uiValue() !== undefined ? 0 : null',
    '[attr.aria-valuemax]': 'uiValue() !== undefined ? 1 : null',
    '[attr.aria-valuenow]': 'uiValue() ?? null',
  },
})
export class UiProgressView {
  /** `.controlSize(_:)` — the spinner's 16 / 24 / 40. Unset, the size where
   *  it stands asks for (`regular` in plain content). */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /**
   * What is loading, for assistive technology — in the page's language.
   * The spinner answers «Loading» when it is given no name; the bar has no
   * default, because a bar is always the progress OF something. A spinner
   * inside something that already says it is busy (a `uiButton` at work:
   * `aria-busy`) is hidden with its wrapper and needs no name.
   */
  readonly uiLabel = input<string | undefined>(undefined);
  /** 0…1 — bound value flips the spinner into the determinate bar. */
  readonly uiValue = input<number | undefined>(undefined);

  /**
   * `||`, not `??`: a name that is still empty (a translation not loaded
   * yet) is no name, and an empty `aria-label` would silence the spinner's
   * own «Loading» rather than fall back to it.
   */
  protected readonly name = computed(
    () => this.uiLabel() || (this.uiValue() === undefined ? 'Loading' : null),
  );

  /** Where it stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look it draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveProgressViewLook(
      { controlSize: this.uiControlSize() },
      environment,
      uiLookAt(
        PROGRESS_VIEW_LOOKS,
        this.looks().progressView,
        environment.context,
      ),
    );
  });
}
