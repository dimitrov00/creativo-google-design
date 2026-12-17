import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  PLATFORM_ID,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironment,
  provideUiOuterEnvironment,
  uiEnvironment,
  uiLookAt,
  uiControlBackdrop,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { UiListRow } from '../list-row/list-row';
import {
  type MenuBox,
  type MenuSide,
  resolveMenuGeometry,
  windowClearOf,
} from './menu-geometry';
import {
  MENU_LOOKS,
  resolveMenuLook,
  type UiMenuControlSize,
  type UiMenuPlacement,
} from './menu.context';
import { UI_POPOVER_SURFACE, provideUiPopoverSurface } from './popover-surface';
export type UiMenuAlignment = 'leading' | 'trailing' | 'center';
export type UiMenuItemRole = 'default' | 'destructive';
/**
 * What the surface IS to assistive tech. `menu` is the APG menu button: a
 * list of `[uiMenuItem]` commands with the arrow-key model. `dialog` is a
 * popover that holds something else — a calendar, a form — presented as a
 * non-modal dialog: no `menuitem` children are owed, the arrow keys and Tab
 * belong to its content, and focus lands on the surface itself. `listbox`
 * is the popup of a combobox: the options of a field that KEEPS the focus
 * (a «/» menu in a text) — the surface is never focused, the field's own
 * keys move `aria-activedescendant` through the `[uiMenuItem]` options.
 * `toolbar` is a row of tools floating over a field that keeps the focus
 * (the tools of a selection, a bar over the keyboard): its owner alone
 * shows and hides it, and the page behind it stays live.
 */
export type UiMenuRole = 'menu' | 'dialog' | 'listbox' | 'toolbar';

/**
 * A box of the page the surface hangs from instead of its host — a caret,
 * a run of text — in viewport coordinates, read every frame while open so
 * the surface follows it; `null` falls back to the host.
 */
export type UiMenuAnchor = () => MenuBox | null;

/** Tells one menu's surface from another's, for the field that names it. */
let nextSurfaceId = 0;

/**
 * The item an opening focuses: `opening` (the chosen option of a menu that
 * holds a choice, else the first item) or `last` (↑ on the trigger).
 */
type MenuOpeningFocus = 'opening' | 'last';

/**
 * The control that opens a `ui-menu` — projected into the menu's trigger
 * slot so the surface can anchor to it. Stamps the APG menu-button
 * relationship (`aria-haspopup` / `aria-expanded`); the consumer keeps
 * ownership of the control's own look and its `(click)`. The parent
 * restates `aria-haspopup` from its `uiRole`, so a trigger that opens a
 * dialog surface says so.
 *
 * A trigger is not inside its menu. The menu projects its trigger and its
 * items through one host, so DI would hand the trigger the menu's
 * environment; the trigger re-provides the one the menu stands in, and keeps
 * the look of the bar or the row around it (docs/designs/contextual-styling.md
 * § 4). It is always projected straight into the menu (or the picker that
 * wraps one), which is what makes that hold.
 *
 * @uiPartOf ui-menu
 * @uiPurpose Marks the control that opens the menu, so the surface anchors to
 *   it and the control announces what it opens.
 */
@Directive({
  selector: '[uiMenuTrigger]',
  providers: [provideUiOuterEnvironment()],
  host: {
    'aria-haspopup': 'menu',
    '[attr.aria-expanded]': 'expanded()',
  },
})
export class UiMenuTrigger {
  /** Set by the parent `ui-menu` — consumers never bind this. */
  readonly expanded = signal(false);
}

/**
 * One action inside a `ui-menu`. A `button` or an `a`, or a `label` when
 * the action is "open a file picker" (the label form is the only way to
 * reach a hidden `<input type="file">` without scripting a click). A label
 * has no keyboard activation of its own, so the menu gives it one: Enter or
 * Space on a focused item that is neither a button nor a link clicks it.
 * Inside a `listbox` menu it is an `option` (a `button` still, out of the
 * tab order, that a press never focuses): `uiSelected` marks the one the
 * field holds (`aria-selected`), and that one is lit.
 *
 * The item says which part draws its row (`data-menu-item-style`): a
 * COMMAND (`command`, no `uiListRow` on it) is drawn by the menu, ≙ a
 * `Button` in a SwiftUI `Menu`; it paints its hover, its lit and its
 * pressed layer as its own background, behind its words, and while it
 * does a quiet word on it reads the secondary ink's highlighted twin
 * (owner, 2026-12-11). A ROW (`row`, `uiListRow` on the same element) is
 * the house picker's composition (owner, 2026-07-31): the list row draws
 * it. That is what the item is made of, never where it stands. Its role is
 * one: a row's own `uiRole` first, then `uiMenuItemRole`.
 *
 * @uiPartOf ui-menu
 * @uiPurpose One action of the menu, on a button, a link or a file-picker
 *   label; an option or a tick box when the menu expresses a choice.
 */
@Directive({
  selector:
    'button[uiMenuItem], a[uiMenuItem], label[uiMenuItem], [uiMenuItem]',
  host: {
    class: 'ui-menu__item',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.role]':
      "option() ? 'option' : uiChecked() !== undefined ? 'menuitemcheckbox' : uiSelected() === undefined ? 'menuitem' : 'menuitemradio'",
    '[attr.aria-checked]':
      'option() ? null : uiChecked() ?? uiSelected() ?? null',
    '[attr.aria-selected]': 'option() ? uiSelected() === true : null',
    '[attr.data-keeps-open]':
      "uiKeepsOpen() || uiChecked() !== undefined ? '' : null",
    '[attr.data-role]': 'role()',
    '[attr.data-menu-item-style]': "row === null ? 'command' : 'row'",
    '[attr.tabindex]': '-1',
  },
})
export class UiMenuItem {
  /** The menu this item sits in — `null` for an item drawn on its own. */
  private readonly menu = inject(UiMenu, { optional: true });
  /** The list row on this same element, which draws the item when present. */
  protected readonly row = inject(UiListRow, { self: true, optional: true });
  /**
   * The ONE role the element carries (≙ a SwiftUI `Button` has one role):
   * a row's own `uiRole` first, then the item's. The row binds the same
   * attribute; the two agree.
   */
  protected readonly role = computed(
    () => this.row?.uiRole() ?? this.uiMenuItemRole(),
  );
  /** Whether this item is an option of a listbox rather than a command. */
  protected option(): boolean {
    return this.menu?.uiRole() === 'listbox';
  }

  /** `destructive` paints the item red and, by HIG convention, belongs LAST in the menu. */
  readonly uiMenuItemRole = input<UiMenuItemRole>('default');

  /**
   * Present ⇒ this item is one OPTION in a single-select menu rather than a
   * command, and the role changes with it (`menuitemradio` + `aria-checked`,
   * which is what a menu expressing a choice owes assistive tech).
   *
   * The visual selection is not this directive's job: a picker puts
   * `uiListRow` on its items and gets the app's one selected-row treatment,
   * the same one the location step uses.
   */
  readonly uiSelected = input<boolean | undefined>(undefined);
  /**
   * Present ⇒ this item is one TICK BOX of a several-select list
   * (`menuitemcheckbox` + `aria-checked`): it toggles, and the menu stays
   * open. Outranks `uiSelected`.
   */
  readonly uiChecked = input<boolean | undefined>(undefined);
  /**
   * The item does not close the menu — it moves within it (a submenu's
   * chevron, its back row). A tick box keeps it open by itself.
   */
  readonly uiKeepsOpen = input(false);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Where the item stands: `menu` on a menu's surface. Its rows take the
   *  menu's size (`menu.css`), so this only says where. */
  protected readonly environment = injectUiEnvironment();
}

/**
 * ≙ SwiftUI `Menu { … } label: { … }` / UIKit `UIMenu` — the anchored
 * action list HIG reaches for by default (WWDC20 "Design with iOS pickers,
 * menus and actions"): it opens NEXT TO the control that summoned it,
 * doesn't dim the background, and closes on any outside press. Action
 * sheets are the other tool, reserved for destructive confirmations where
 * the finger-travel friction is the whole point — a menu is not that.
 *
 * Composition — trigger and items are both projected, so the menu owns the
 * anchoring, the surface and the keyboard model while the consumer keeps
 * its own control:
 *
 * ```html
 * <ui-menu [uiPresented]="open()" (uiDismissed)="open.set(false)">
 *   <button uiMenuTrigger uiButton (click)="open.set(true)">Edit</button>
 *   <button uiMenuItem (click)="choose()">Choose photo</button>
 *   <button uiMenuItem uiMenuItemRole="destructive" (click)="remove()">
 *     Remove photo
 *   </button>
 * </ui-menu>
 * ```
 *
 * The surface stays MOUNTED and hidden rather than being unmounted, so
 * both the entrance and the exit ride one CSS transition with no
 * open/closing dance in consumers (`visibility: hidden` also takes the
 * items out of the tab order while closed).
 *
 * ### A surface that is not a menu (`uiRole="dialog"`, 2026-10-06)
 * The same anchoring, the same top layer and light dismissal carry a
 * CALENDAR as well as a command list — the staff day pills hang a
 * `ui-month-picker` off a tinted capsule. Announced as `role="menu"` that
 * is an empty menu to a screen reader (axe: `aria-required-children`,
 * critical), and the arrow-key model fights the grid. `uiRole="dialog"`
 * makes the surface a non-modal dialog (`aria-modal="false"`, named by
 * `uiLabel`), the trigger says `aria-haspopup="dialog"`, focus moves onto
 * the surface as a container (its first control is one Tab away), Escape
 * still closes and hands focus back, and the menu dismisses when focus
 * leaves it instead of on the Tab key itself.
 *
 * ```html
 * <ui-menu uiRole="dialog" [uiPresented]="open()" [uiLabel]="month()" …>
 *   <button uiMenuTrigger …>ср, 9.09</button>
 *   <ui-month-picker … />
 * </ui-menu>
 * ```
 *
 * ### The options of a field (`uiRole="listbox"`, `uiAnchor`, 2026-12-01)
 * A field that offers choices while it is being typed in — the rich text
 * editor's «/» menu — keeps the focus: the caret must stay where the
 * words go. The same surface then carries a `listbox` (the APG combobox
 * popup): it is never focused, a press inside it keeps the focus where it
 * was, the items are `option`s and the FIELD moves its
 * `aria-activedescendant` through them, lighting the one in hand with
 * `uiSelected` (hover lights nothing of its own: the owner moves the
 * option with the pointer, so one row is lit at a time). `uiAnchor` hangs
 * the surface from a box of the page — the caret — instead of the host,
 * read every frame, so the surface follows the text as it scrolls. An
 * outside press dismisses it as always; the field's keys are its own.
 * `surfaceId` names the surface for the field's `aria-controls`.
 * `uiControlSize="small"` sets its rows compact where a fine pointer
 * aims (a touch keeps the full row).
 *
 * ### Tools over a field (`uiRole="toolbar"`, 2026-12-01)
 * The tools of a selection (Notion's, hung over the selected words) and a
 * bar riding the keyboard on a phone are the same surface carrying a row
 * of buttons: the field keeps the focus and a press on a tool never takes
 * it — a press on a text field inside does. Unlike every other role it is
 * NOT modal and NOT light-dismissed: the page scrolls and takes presses
 * behind it, and only its owner, who knows when there is a selection to
 * act on, shows and hides it. Esc inside it still reports `uiDismissed`.
 *
 * ```html
 * <ui-menu uiRole="listbox" [uiPresented]="open()" [uiAnchor]="caret" …>
 *   <button uiMenuItem type="button" [id]="…" [uiSelected]="i === active()" (click)="pick(i)">…</button>
 * </ui-menu>
 * ```
 */
/** The breathing room a surface keeps between itself and the window's edge. */
const SURFACE_GUTTER_PX = 12;
/**
 * Below this, capping stops helping: a two-row menu in a 40px slot is not
 * more usable for being scrollable, it is just unreadable. The surface
 * keeps this much and slides into the window instead.
 */
const SURFACE_MIN_BLOCK_PX = 160;
/**
 * The most of the screen a menu may take. Past this it stops reading as a
 * popover over the page and starts reading as a sheet that replaced it.
 */
const SURFACE_MAX_VIEWPORT_FRACTION = 0.55;
/** The gap between trigger and surface when the token cannot be read. */
const SURFACE_ANCHOR_GAP_PX = 4;
/** How long the exit fade is given before the surface leaves the top layer, when the token cannot be read. */
const SURFACE_EXIT_MS = 150;
/**
 * The bars a surface must not land under: a sheet's docked action bar while
 * it shows, and a page's. Both float over the last rows of what scrolls
 * beneath them, and a popover opened low in the body ran under «Запази» —
 * its last week of days behind the button (the block sheet, 2026-10-06).
 */
const DOCK_SELECTOR = '.ui-sheet-action-bar[data-visible], .ui-page-action-bar';
/** The surface of the sheet a trigger lives in — the scope its docks are found in. */
const SHEET_SURFACE_SELECTOR = '.ui-sheet__surface';

/**
 * ui-menu — the anchored action list. Its full account is the docblock above
 * the constants that stand over this decorator.
 *
 * It gives what opens in it `menu`, on its material (stamped as
 * `data-ui-provides`), which resets the styles a caller set above it
 * (`UI_CONTEXT_RESETS_STYLES`), and, from the same signal, sets
 * `--ui-control-backdrop` back to `none` on its surface.
 *
 * @uiPurpose A list of actions that opens next to the control that summoned it,
 *   without dimming the page, and closes on any outside press.
 * @uiSwiftUI `Menu`
 * @uiAliases popover, context menu, action menu, overflow menu, dropdown menu
 * @uiNotThis Choosing one value of a field is `ui-choice-menu`; a yes or no
 *   question is `ui-alert`.
 * @uiSlot default The surface's content: `[uiMenuItem]` commands, or anything else under `uiRole="dialog"`.
 * @uiCssVar --ui-menu-min-width The width the surface is placed at, for content that states its own (a month grid). Inherited: set on the `ui-menu` host or on any element round it (a picker's, the caller's own).
 */
@Component({
  selector: 'ui-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-content select="[uiMenuTrigger]" />
    <div
      #surface
      class="ui-menu__surface"
      data-popover-surface
      [attr.data-holds-list]="holdsList() ? '' : null"
      [style.--ui-control-backdrop]="controlBackdrop()"
      tabindex="-1"
      popover="manual"
      [id]="surfaceId"
      [attr.role]="uiRole()"
      [attr.data-control-size]="look().controlSize"
      [attr.aria-modal]="uiRole() === 'dialog' ? 'false' : null"
      [attr.aria-label]="uiLabel() || null"
      [attr.data-alignment]="uiAlignment()"
      (keydown)="onKeydown($event)"
      (mousedown)="onSurfaceMouseDown($event)"
      (click)="onSurfaceClick($event)"
    >
      <ng-content />
    </div>
  `,
  styleUrl: './menu.css',
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own host under emulated encapsulation, and the global `.ui-*` cascade
  // IS this system's styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiMenu), provideUiPopoverSurface()],
  host: {
    '(keydown)': 'onHostKeydown($event)',
    '(pointerdown)': 'onHostPointerDown()',
    class: 'ui-menu',
    '[attr.data-ui-context]': 'standing().context',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-placement]': 'look().placement',
    '[attr.data-open]': "uiPresented() ? '' : null",
  },
})
export class UiMenu implements UiEnvironmentSource {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Whether the surface is open. The consumer owns it: set it from the
   *  trigger's press and clear it on `uiDismissed`. */
  readonly uiPresented = input(false);
  /** `automatic` flips above the trigger when the surface wouldn't fit
   *  below. Unset, where the menu stands decides (`menu.context.ts`): below
   *  a top bar, above a bar at the foot of the screen, else `automatic`. */
  readonly uiPlacement = input<UiMenuPlacement | undefined>(undefined);
  /** Which edge of the surface lines up with the trigger: its leading
   *  edge, its trailing edge or its centre. */
  readonly uiAlignment = input<UiMenuAlignment>('leading');
  /** Accessible name for the menu itself — describe the thing being acted on. */
  readonly uiLabel = input('');
  /**
   * `dialog` for a surface that holds a calendar or a form rather than
   * commands; `listbox` for the options of a field that keeps the focus.
   */
  readonly uiRole = input<UiMenuRole>('menu');
  /** A box to hang from instead of the host — a caret — read every frame while open. */
  readonly uiAnchor = input<UiMenuAnchor | null>(null);
  /** `small`: compact command rows under a fine pointer. Unset, the
   *  table's (`regular`). */
  readonly uiControlSize = input<UiMenuControlSize | undefined>(undefined);
  /** The menu asks to close: an item was chosen, Escape, a press outside
   *  or focus leaving the surface. */
  readonly uiDismissed = output<void>();
  /** The surface's id — what a field's `aria-controls` names. */
  readonly surfaceId = `ui-menu-surface-${nextSurfaceId++}`;

  /** Where the menu itself stands: its trigger's place. */
  protected readonly standing = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the menu takes (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() =>
    resolveMenuLook(
      {
        placement: this.uiPlacement(),
        controlSize: this.uiControlSize(),
      },
      uiLookAt(MENU_LOOKS, this.looks().menu, this.standing().context),
    ),
  );

  /** What the menu gives what opens in it: the menu, on its material. */
  readonly environment = uiEnvironment(() => ({
    context: 'menu',
    backdrop: 'material',
    backgroundProminence: 'standard',
  }));

  /**
   * For an `ngTemplateOutlet` in the menu whose template is declared
   * outside it (`[ngTemplateOutletInjector]="menu.contentInjector"`): DI
   * follows the declaration, so without it the template's rows stand where
   * it was written, not in the menu. It is the menu's own injector, so the
   * template stands where projected content does.
   */
  readonly contentInjector: Injector = this.injector;

  /**
   * Whether a segmented run stands on the surface (`UI_POPOVER_SURFACE`): a
   * run on it counts itself in while it lives (≙ a value its content hands
   * up), and the surface paints the popover's list recipe on its own part
   * (`data-holds-list`). The count is the menu's own record, read back from
   * its providers: only the runs write it.
   */
  private readonly popoverSurface = inject(UI_POPOVER_SURFACE, { self: true });
  protected readonly holdsList = computed(
    () => this.popoverSurface.holdsList() > 0,
  );

  /** The CSS channel, from the same signal, on the surface (the trigger
   *  stands outside it and keeps the bar's backdrop). */
  protected readonly controlBackdrop = computed(() =>
    uiControlBackdrop(this.environment()),
  );

  private readonly surface =
    viewChild.required<ElementRef<HTMLElement>>('surface');

  /*
   * THE PRESENTATION'S OWN STATE — plain fields, not signals: none of it is
   * rendered by the template. It is written by the component's own
   * measuring and read back by the frame loop, and a signal here would
   * invite a reader to depend on it.
   */
  /** The side chosen for THIS presentation; `null` between presentations. */
  private side: MenuSide | null = null;
  /** The surface's natural size — measured on open and whenever its content or the window changes. */
  private natural = { width: 0, height: 0 };
  /** What the last placement was computed from, so a frame that moved nothing writes nothing. */
  private placedFrom = '';
  private frame: number | null = null;
  /** The anchor gap and the safe areas, read once per measure — not per frame. */
  private gapPx = SURFACE_ANCHOR_GAP_PX;
  private safe = { top: 0, right: 0, bottom: 0, left: 0 };
  /** The docked bars of the sheet (or the page) the trigger lives in, found once per measure. */
  private docks: readonly HTMLElement[] = [];
  private contentObserver: ResizeObserver | null = null;
  private lowerTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Where the next opening puts the focus: `last` only when ↑ on the
   * trigger opened it (APG menu button). Every other key on the trigger and
   * every press on the menu says `opening`; an opening consumes it.
   */
  private openingFocus: MenuOpeningFocus = 'opening';
  private readonly onExitEnd = (event: TransitionEvent): void => {
    if (event.propertyName === 'opacity') this.lowerNow();
  };

  constructor() {
    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const presented = this.uiPresented();
      this.syncTrigger(presented, this.uiRole());
      if (presented) {
        this.onOpened();
      } else {
        this.onClosed();
      }
    });
    // A menu destroyed while open (route change, *ngIf on an ancestor)
    // would otherwise leave its document listeners behind and emit through
    // a dead OutputRef on the next press anywhere in the app.
    inject(DestroyRef).onDestroy(() => {
      this.onClosed();
      this.lowerNow();
    });
  }

  /*
   * ── THE PRESENTATION ─────────────────────────────────────────────────
   *
   * ### The top layer (2026-09-09), and the order things happen in (2026-09-11)
   * The surface used to be absolutely positioned inside its anchor, which
   * made it a prisoner of every stacking context and overflow clip between
   * the trigger and the page — the exact arms race the popover API exists
   * to end. It is a `popover="manual"`: `showPopover()` lifts it into the
   * top layer, above everything regardless of where it sits in the tree.
   *
   * It is raised FIRST, then measured, then placed, and only then revealed.
   * The earlier order — reveal by binding, then measure, then raise — meant
   * the entrance transition began inside the sheet's own stacking context
   * (a `transform`ed ancestor makes `position: fixed` mean "fixed to me")
   * and the element was promoted to the top layer mid-fade: on a phone that
   * read as a flash at the wrong place. Now nothing is seen until it is in
   * its final layer at its final coordinates.
   *
   * ### One side per presentation, and following, not re-deciding
   * The side (below or above) is chosen once, on open, from the surface's
   * natural size and the reachable window, and kept while it serves — it
   * is re-decided only when the window itself changes (a keyboard, a
   * rotation, a toolbar collapsing) and the surface no longer fits. What
   * happens EVERY frame is cheaper and quieter: one read of the anchor's
   * box, and a write of the surface's coordinates if it moved. That is how
   * a menu hangs off a row in a sheet that is still sliding in, or being
   * dragged, or scrolled by something other than a finger, without
   * jumping from under its trigger to over it as the toolbar collapses.
   *
   * ### The reachable window
   * Coordinates are clamped inside the VISUAL viewport less the safe areas
   * — not `innerHeight`, which on a phone includes what a keyboard covers
   * and what a notch hides. A menu opened beside a field that raises the
   * keyboard is pushed up into view rather than left under the keys.
   *
   * ### The dock (2026-10-06)
   * The window knows nothing of a bar INSIDE the page: a sheet's docked
   * action bar floats over the body's last rows, and a surface that fitted
   * below its trigger by the window's measure landed under «Запази» — the
   * month's last week behind the button, showing through the material. On
   * every measure the bars of the sheet the trigger lives in (or of the
   * page, outside any sheet) are found; on every frame their boxes raise
   * the window's floor (`windowClearOf`), so the room below is the room
   * above the dock and the side is chosen against that.
   *
   * ### Modal to the page behind it
   * A menu on the platform is modal: the content behind it does not scroll
   * while it is open, and the touch that dismisses it goes to nothing else.
   * A touch outside the menu is swallowed here (which is also what dismisses
   * it, through the pointer event that precedes it), and so is a wheel.
   * Without that, the first touch outside both closed the menu and scrolled
   * the sheet under it, so the trigger slid away from the fading surface.
   */
  private onOpened(): void {
    // A re-open during the exit fade: the surface is still in the top layer.
    this.cancelLower();
    this.listen();
    // Read now, while the key that opened it is the last word on it.
    const at = this.openingFocus;
    this.openingFocus = 'opening';
    // `afterNextRender`, not `requestAnimationFrame`: the surface can only
    // be measured once its content has rendered, and rAF is throttled in
    // background tabs and some embedded browser views — where it never
    // fires, the menu would open with focus stranded on <body> and the
    // whole keyboard model dead.
    afterNextRender(
      () => {
        if (!this.uiPresented()) return;
        this.raise();
        this.remeasure();
        this.reveal();
        this.focusInitial(at);
        this.follow();
      },
      { injector: this.injector },
    );
  }

  private onClosed(): void {
    this.unlisten();
    this.stopFollowing();
    this.conceal();
    this.side = null;
    this.placedFrom = '';
  }

  private raise(): void {
    const surface = this.surface().nativeElement;
    if (typeof surface.showPopover !== 'function') return;
    try {
      if (!this.raised()) surface.showPopover();
    } catch {
      /* not a popover here — the fixed coordinates still stand */
    }
  }

  /** Whether the surface is in the top layer — false where the API is missing. */
  private raised(): boolean {
    try {
      return this.surface().nativeElement.matches(':popover-open');
    } catch {
      return false;
    }
  }

  /**
   * Out of the top layer — AFTER the exit fade. Lowering at once (the
   * earlier behaviour, relying on `transition: overlay` where an engine
   * supports it) dropped the surface back into the sheet's stacking context
   * for the length of its fade: on engines without discrete `overlay`
   * transitions it jumped to wherever `position: fixed` meant inside the
   * transformed sheet and faded out there.
   */
  private lowerLater(): void {
    if (!this.raised()) return;
    this.cancelLower();
    const surface = this.surface().nativeElement;
    surface.addEventListener('transitionend', this.onExitEnd);
    this.lowerTimer = setTimeout(
      () => this.lowerNow(),
      this.motionMs('--sys-motion-duration-instant', SURFACE_EXIT_MS) + 50,
    );
  }

  private lowerNow(): void {
    this.cancelLower();
    const surface = this.surface().nativeElement;
    if (typeof surface.hidePopover !== 'function') return;
    try {
      if (this.raised()) surface.hidePopover();
    } catch {
      /* already down */
    }
  }

  private cancelLower(): void {
    if (this.lowerTimer !== null) clearTimeout(this.lowerTimer);
    this.lowerTimer = null;
    this.surface().nativeElement.removeEventListener(
      'transitionend',
      this.onExitEnd,
    );
  }

  /**
   * The entrance begins here — after the surface is raised, measured and
   * placed. The surface SHOWS at once (its entrance transitions no
   * `visibility`, menu.css), and so does everything on it: under Reduce
   * Motion the switch (`reduced-motion.css`) gives every element a 1ms
   * transition of every property, so an item that declares none of its own
   * (`transition-property: all`) turned visible a millisecond after its
   * surface and refused the focus the opening hands it — the menu opened
   * with the focus left on its trigger (2026-12-17). Whatever visibility
   * the reveal set running is played to its end, here.
   */
  private reveal(): void {
    const surface = this.surface().nativeElement;
    surface.setAttribute('data-open', '');
    if (typeof surface.getAnimations !== 'function') return;
    for (const animation of surface.getAnimations({ subtree: true })) {
      if ((animation as CSSTransition).transitionProperty === 'visibility') {
        animation.finish();
      }
    }
  }

  private conceal(): void {
    const surface = this.surface().nativeElement;
    if (!surface.hasAttribute('data-open')) {
      this.lowerNow();
      return;
    }
    surface.removeAttribute('data-open');
    this.lowerLater();
  }

  /*
   * ── MEASURING AND PLACING ────────────────────────────────────────────
   */

  /**
   * The surface's natural size and the anchor's width, then a placement.
   *
   * Run on open and whenever the surface's content or the window changes —
   * never per frame, because reading `scrollHeight` after resetting the
   * cap forces a layout, and a layout per scroll event is the jank that
   * was mistaken for "the menu moving around".
   */
  private remeasure(): void {
    const surface = this.surface().nativeElement;
    const style = surface.style;
    this.gapPx = this.tokenPx('--sys-space-tight', SURFACE_ANCHOR_GAP_PX);
    this.safe = {
      top: this.tokenPx('--ui-menu-safe-top', 0),
      right: this.tokenPx('--ui-menu-safe-right', 0),
      bottom: this.tokenPx('--ui-menu-safe-bottom', 0),
      left: this.tokenPx('--ui-menu-safe-left', 0),
    };
    this.docks = this.findDocks();
    const window = this.reachableWindow();
    style.setProperty(
      '--ui-menu-window-inline',
      `${Math.max(0, window.width - 2 * SURFACE_GUTTER_PX)}px`,
    );
    style.setProperty('--ui-menu-anchor-width', `${this.anchorBox().width}px`);
    // The NATURAL size: the border box with the cap lifted, or a menu capped
    // once would report the cap as its need and never earn its room back.
    style.removeProperty('--ui-menu-max-block');
    this.natural = {
      width: surface.offsetWidth,
      height: surface.offsetHeight || surface.scrollHeight,
    };
    this.placedFrom = '';
    this.place();
  }

  /**
   * Coordinates from the anchor's box and the reachable window, written only
   * when either has moved. Cheap enough to run every frame while open.
   */
  private place(): void {
    const anchor = this.anchorBox();
    const window = this.reachableWindow();
    const from = [
      anchor.top,
      anchor.left,
      anchor.width,
      anchor.height,
      window.top,
      window.left,
      window.width,
      window.height,
    ].join('|');
    if (from === this.placedFrom) return;
    this.placedFrom = from;

    const geometry = resolveMenuGeometry({
      anchor,
      surface: this.natural,
      window,
      placement: this.look().placement,
      alignment: this.uiAlignment(),
      current: this.side,
      gap: this.gapPx,
      gutter: SURFACE_GUTTER_PX,
      minBlock: SURFACE_MIN_BLOCK_PX,
      maxFraction: SURFACE_MAX_VIEWPORT_FRACTION,
    });
    this.side = geometry.side;

    const surface = this.surface().nativeElement;
    const offset = this.containingBlockOffset();
    const style = surface.style;
    surface.setAttribute('data-placement', geometry.side);
    style.setProperty('--ui-menu-max-block', `${geometry.maxBlock}px`);
    style.right = 'auto';
    style.bottom = 'auto';
    style.top = `${geometry.top - offset.top}px`;
    style.left = `${geometry.left - offset.left}px`;
  }

  /** One read per frame; a write only when the anchor or the window moved. */
  private follow(): void {
    if (typeof requestAnimationFrame !== 'function') return;
    this.stopFollowing();
    const tick = (): void => {
      if (!this.uiPresented()) {
        this.frame = null;
        return;
      }
      this.place();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private stopFollowing(): void {
    if (this.frame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.frame);
    }
    this.frame = null;
  }

  private anchorBox(): MenuBox {
    const box = this.uiAnchor()?.() ?? null;
    if (box !== null) return box;
    const rect = this.hostRef.nativeElement.getBoundingClientRect();
    return {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
  }

  /**
   * The part of the viewport a finger can reach: the VISUAL viewport (which
   * a keyboard shrinks and a zoom pans, while `innerHeight` says nothing of
   * either), less the safe areas the stylesheet resolves from `env()` —
   * and less the band a docked bar floats over.
   */
  private reachableWindow(): MenuBox {
    const safe = this.safe;
    const visual = window.visualViewport;
    const base =
      visual && visual.width > 0 && visual.height > 0
        ? {
            top: visual.offsetTop,
            left: visual.offsetLeft,
            width: visual.width,
            height: visual.height,
          }
        : {
            top: 0,
            left: 0,
            width: window.innerWidth,
            height: window.innerHeight,
          };
    return windowClearOf(
      {
        top: base.top + safe.top,
        left: base.left + safe.left,
        width: Math.max(0, base.width - safe.left - safe.right),
        height: Math.max(0, base.height - safe.top - safe.bottom),
      },
      this.docks.map((dock) => {
        const rect = dock.getBoundingClientRect();
        return {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };
      }),
      SURFACE_MIN_BLOCK_PX,
    );
  }

  /**
   * The docked bars this surface must stay clear of: those of the sheet the
   * trigger lives in — not a sheet stacked over it, whose bar is its own —
   * or, outside any sheet, the page's.
   */
  private findDocks(): HTMLElement[] {
    const host = this.hostRef.nativeElement;
    const sheet = host.closest<HTMLElement>(SHEET_SURFACE_SELECTOR);
    const scope: ParentNode = sheet ?? host.ownerDocument;
    return Array.from(
      scope.querySelectorAll<HTMLElement>(DOCK_SELECTOR),
    ).filter((dock) => dock.closest(SHEET_SURFACE_SELECTOR) === sheet);
  }

  /**
   * Where `top: 0` actually is for this surface.
   *
   * In the top layer that is the viewport, and the answer is zero. Where the
   * popover API is missing (an older engine) the surface is a plain
   * `position: fixed` box, and a `transform`, `filter` or `contain` on any
   * ancestor — the sheet's slide-in transform, for one — makes that
   * ancestor its containing block: coordinates measured from the viewport
   * must have that ancestor's own offset taken off, or the menu lands a
   * sheet's height away from its trigger.
   */
  private containingBlockOffset(): { top: number; left: number } {
    if (this.raised()) return { top: 0, left: 0 };
    let ancestor = this.surface().nativeElement.parentElement;
    while (ancestor && ancestor !== document.documentElement) {
      if (establishesFixedContainingBlock(ancestor)) {
        const rect = ancestor.getBoundingClientRect();
        return {
          top: rect.top + ancestor.clientTop,
          left: rect.left + ancestor.clientLeft,
        };
      }
      ancestor = ancestor.parentElement;
    }
    return { top: 0, left: 0 };
  }

  /** A length token off the surface's computed style, in px, or the fallback. */
  private tokenPx(property: string, fallback: number): number {
    const raw = getComputedStyle(this.surface().nativeElement).getPropertyValue(
      property,
    );
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  /** A duration token off the surface's computed style, in ms, or the fallback. */
  private motionMs(property: string, fallback: number): number {
    const raw = getComputedStyle(this.surface().nativeElement)
      .getPropertyValue(property)
      .trim();
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value)) return fallback;
    return raw.endsWith('ms') ? value : value * 1000;
  }

  /*
   * ── LISTENING ────────────────────────────────────────────────────────
   */

  /** Whether the field keeps the focus while the surface is up. */
  private keepsFieldFocus(): boolean {
    const role = this.uiRole();
    return role === 'listbox' || role === 'toolbar';
  }

  private listen(): void {
    const host = this.hostRef.nativeElement;
    // A TOOLBAR is not modal and not light-dismissed: its owner shows and
    // hides it, and the page behind it stays live.
    const modal = this.uiRole() !== 'toolbar';
    if (modal) {
      // Outside press closes — the menu is a light-dismiss surface with no
      // scrim, so this listener IS the dismissal. Capture phase, so a press
      // that stops propagation still closes it.
      document.addEventListener('pointerdown', this.onDocumentPointerDown, {
        capture: true,
      });
      // …and the TOUCH that pressed goes nowhere else: no scroll of what is
      // behind, no tap on whatever the menu was over. `passive: false` is
      // what lets it be cancelled at all.
      document.addEventListener('touchstart', this.onDocumentTouchStart, {
        capture: true,
        passive: false,
      });
      document.addEventListener('wheel', this.onDocumentWheel, {
        capture: true,
        passive: false,
      });
    }
    // THE TRIGGER TOGGLES (owner, 2026-09-09). A second press on the control
    // that opened the menu closes it — every consumer binds `(click)` to
    // `open.set(true)`, which alone could only ever re-open. Capture phase
    // on the host, so this runs before the trigger's own handler and stops
    // it there: one press, one outcome.
    host.addEventListener('click', this.onHostClickWhileOpen, {
      capture: true,
    });
    // A DIALOG surface lets Tab walk its own controls, so focus LEAVING it
    // is what light-dismisses — the move itself is the user's intent.
    this.surface().nativeElement.addEventListener(
      'focusout',
      this.onSurfaceFocusOut,
    );
    // The WINDOW changes — a rotation, a keyboard, a toolbar collapsing —
    // are the one thing that may re-decide the side. Scrolling is not
    // listened for: it cannot happen behind an open menu, and what moves
    // the anchor otherwise is caught by the frame loop.
    window.addEventListener('resize', this.onWindowChange);
    window.visualViewport?.addEventListener('resize', this.onWindowChange);
    window.visualViewport?.addEventListener('scroll', this.onWindowChange);
    // The surface's own content changing size — a note appearing under a
    // field, a filtered list — re-measures, so a menu growing upward keeps
    // its bottom edge on the anchor.
    if (typeof ResizeObserver === 'function') {
      this.contentObserver = new ResizeObserver(() => {
        if (
          this.uiPresented() &&
          this.surface().nativeElement.hasAttribute('data-open')
        ) {
          this.remeasure();
        }
      });
      this.contentObserver.observe(this.surface().nativeElement);
    }
  }

  private unlisten(): void {
    const host = this.hostRef.nativeElement;
    document.removeEventListener('pointerdown', this.onDocumentPointerDown, {
      capture: true,
    });
    document.removeEventListener('touchstart', this.onDocumentTouchStart, {
      capture: true,
    });
    document.removeEventListener('wheel', this.onDocumentWheel, {
      capture: true,
    });
    host.removeEventListener('click', this.onHostClickWhileOpen, {
      capture: true,
    });
    this.surface().nativeElement.removeEventListener(
      'focusout',
      this.onSurfaceFocusOut,
    );
    window.removeEventListener('resize', this.onWindowChange);
    window.visualViewport?.removeEventListener('resize', this.onWindowChange);
    window.visualViewport?.removeEventListener('scroll', this.onWindowChange);
    this.contentObserver?.disconnect();
    this.contentObserver = null;
  }

  private readonly onWindowChange = (): void => {
    if (!this.uiPresented()) return;
    this.remeasure();
  };

  private readonly onDocumentPointerDown = (event: PointerEvent): void => {
    if (!this.hostRef.nativeElement.contains(event.target as Node)) {
      this.uiDismissed.emit();
    }
  };

  private readonly onDocumentTouchStart = (event: Event): void => {
    if (this.hostRef.nativeElement.contains(event.target as Node)) return;
    if (event.cancelable) event.preventDefault();
  };

  private readonly onDocumentWheel = (event: Event): void => {
    if (this.surface().nativeElement.contains(event.target as Node)) return;
    if (event.cancelable) event.preventDefault();
  };

  private readonly onHostClickWhileOpen = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('[uiMenuTrigger]')) return;
    event.stopPropagation();
    event.preventDefault();
    this.dismissToTrigger();
  };

  /**
   * Focus left a DIALOG surface for somewhere outside the menu. A blur to
   * nowhere (`relatedTarget` null — a press on plain text, the surface
   * concealing) is not a move and is left to the pointer listener.
   */
  private readonly onSurfaceFocusOut = (event: FocusEvent): void => {
    if (this.uiRole() === 'menu') return;
    const next = event.relatedTarget;
    if (!(next instanceof Node)) return;
    if (this.hostRef.nativeElement.contains(next)) return;
    this.uiDismissed.emit();
  };

  /*
   * ── THE KEYBOARD MODEL ───────────────────────────────────────────────
   */

  private items(): HTMLElement[] {
    return Array.from(
      this.surface().nativeElement.querySelectorAll<HTMLElement>(
        '.ui-menu__item:not([disabled])',
      ),
    );
  }

  /**
   * Where focus lands on open. A MENU: its first item, so Escape and the
   * arrow keys have a home — or, in a menu that holds a choice, the chosen
   * option (≙ a `Picker` with `.pickerStyle(.menu)` opening on its
   * selection, as `NSPopUpButton` does), or the last item when ↑ on the
   * trigger opened it (APG menu button). A DIALOG: the surface itself, as a
   * container (APG allows it for a dialog whose first control is not the
   * point of it): a reader announces the dialog by its name, its first
   * control is one Tab away, and Escape on the surface closes it. Pointer
   * users see no ring either way — the items style `:focus-visible` only,
   * and the surface draws none (menu.css). A LISTBOX or a TOOLBAR: nowhere
   * — the field keeps it.
   *
   * The surface and its items are visible at this instant (`reveal`), so
   * not even the reduced-motion switch's 1ms (`reduced-motion.css`) holds
   * one hidden while `focus()` is refused.
   */
  private focusInitial(at: MenuOpeningFocus): void {
    if (this.keepsFieldFocus()) return;
    if (this.uiRole() === 'menu') {
      this.focusOpening(at);
      return;
    }
    this.surface().nativeElement.focus({ preventScroll: true });
  }

  /**
   * The item an opening lands on: the last one, or the chosen option of a
   * menu that holds a choice (`menuitemradio` checked), else the first. A
   * row other than the first is revealed: in a menu that scrolls it may
   * stand below the surface's edge.
   */
  private focusOpening(at: MenuOpeningFocus): void {
    const items = this.items();
    const index =
      at === 'last'
        ? items.length - 1
        : Math.max(
            0,
            items.findIndex(
              (item) =>
                item.getAttribute('role') === 'menuitemradio' &&
                item.getAttribute('aria-checked') === 'true',
            ),
          );
    this.focusItem(index, index > 0);
  }

  /**
   * Focus moves into the menu so Escape and the arrow keys have a home.
   * Pointer users see no ring — the items style `:focus-visible` only.
   * `preventScroll`: the surface is already where it should be, and a
   * focus that scrolls "into view" scrolled the sheet under the menu.
   *
   * `reveal` is for a move made with a KEY. A menu taller than its room
   * scrolls (menu.css caps it), and `preventScroll` alone left the arrow
   * keys walking focus onto rows nobody could see. The opening focus never
   * reveals: the first row is where the surface already is.
   */
  private focusItem(index: number, reveal = false): void {
    const items = this.items();
    if (items.length === 0) return;
    const wrapped = (index + items.length) % items.length;
    const item = items.at(wrapped);
    if (!item) return;
    item.focus({ preventScroll: true });
    if (reveal) this.revealItem(item);
  }

  /**
   * Scrolls the SURFACE, and nothing else, until the item is whole inside
   * it. Never `scrollIntoView`: that scrolls every scroller up the tree,
   * and where the surface could not be raised into the top layer those are
   * the sheet and the page behind the menu.
   *
   * The item is kept clear of the surface's own padding, so the row's ring
   * is whole and the first and last rows come to rest where they stand in
   * an unscrolled menu — the browser clamps the figure at both ends.
   */
  private revealItem(item: HTMLElement): void {
    const surface = this.surface().nativeElement;
    const box = surface.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    const style = getComputedStyle(surface);
    // The entrance scales the surface, and a rect is measured through that
    // scale while `scrollTop` is not: a distance is taken back to layout
    // pixels before it is scrolled by.
    const scale =
      box.height > 0 && surface.offsetHeight > 0
        ? surface.offsetHeight / box.height
        : 1;
    const top =
      box.top +
      (surface.clientTop + (Number.parseFloat(style.paddingTop) || 0)) / scale;
    const bottom =
      box.top +
      (surface.clientTop +
        surface.clientHeight -
        (Number.parseFloat(style.paddingBottom) || 0)) /
        scale;
    if (row.top < top) {
      surface.scrollTop -= (top - row.top) * scale;
    } else if (row.bottom > bottom) {
      surface.scrollTop += (row.bottom - bottom) * scale;
    }
  }

  private activeIndex(): number {
    const items = this.items();
    return items.indexOf(document.activeElement as HTMLElement);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      // The menu is the topmost transient thing: Escape closes IT, and
      // must not travel on to a sheet or dialog around it, which would
      // dismiss on the same press (staff visit sheet, 2026-09-09).
      event.stopPropagation();
      this.dismissToTrigger();
      return;
    }
    // Every other key is the MENU model's. A dialog surface's content owns
    // its arrows (a grid of days, a field's caret) and its Tab order.
    if (this.uiRole() !== 'menu') return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.focusItem(this.activeIndex() + 1, true);
        return;
      case 'ArrowUp':
        event.preventDefault();
        this.focusItem(this.activeIndex() - 1, true);
        return;
      case 'Home':
        event.preventDefault();
        this.focusItem(0, true);
        return;
      case 'End':
        event.preventDefault();
        this.focusItem(this.items().length - 1, true);
        return;
      case 'Enter':
      case ' ':
        this.activateFocused(event);
        return;
      case 'Tab':
        // Tabbing out light-dismisses (APG) — the focus move itself is the
        // user's intent, so it is not prevented.
        this.uiDismissed.emit();
        return;
      default:
        return;
    }
  }

  /**
   * Enter or Space on the focused item. A `button` and a link answer the
   * keys themselves, and are left to. A `label` item — the file picker's,
   * the only way to a hidden `<input type="file">` — answers neither: it is
   * focusable here only because the menu made it so (`tabindex="-1"`), and
   * the platform gives a focused label no activation of its own. The key
   * is turned into the click the label does answer, which opens its input
   * and, like any item's click, closes the menu.
   */
  private activateFocused(event: KeyboardEvent): void {
    // An item that answered the key itself has had its say.
    if (event.defaultPrevented) return;
    // No item holds focus (it stands inside one, or on the surface): −1,
    // which `at` would read as the last item.
    const index = this.activeIndex();
    const item = index < 0 ? undefined : this.items().at(index);
    if (!item || item.matches('button, a[href]')) return;
    if (item.getAttribute('aria-disabled') === 'true') return;
    // Space would otherwise scroll the surface under the item.
    event.preventDefault();
    item.click();
  }

  /**
   * A key on the TRIGGER (APG menu button; ≙ a SwiftUI `Menu` or a menu
   * `Picker` driven by a hardware keyboard).
   *
   * ↓ and ↑ open a MENU from its trigger — on its opening item, or on its
   * last for ↑ — by the trigger's own press: the consumer owns
   * `uiPresented` and opens it from the trigger's `(click)`, so the key is
   * that press. Return and Space are the trigger's native press already.
   * On a trigger whose menu is open, they move into it.
   *
   * Escape on the trigger, while open. A surface that holds nothing to
   * focus — a calendar, a search — leaves focus on the trigger, and the
   * surface's own handler never sees the key: it went on to the sheet
   * around the menu and closed THAT instead (2026-09-10). The host sits
   * above trigger and surface alike, so it closes the menu and keeps the
   * press to itself, exactly as the surface does. A press inside the
   * surface never gets here — the surface stops it first.
   */
  protected onHostKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target === null || this.surface().nativeElement.contains(target)) {
      return;
    }
    if (event.key === 'Escape') {
      if (!this.uiPresented()) return;
      event.preventDefault();
      event.stopPropagation();
      this.dismissToTrigger();
      return;
    }
    const trigger = this.trigger();
    if (trigger === null || !trigger.contains(target)) return;
    const arrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    this.openingFocus = event.key === 'ArrowUp' ? 'last' : 'opening';
    if (!arrow || this.uiRole() !== 'menu') return;
    // An arrow on the trigger scrolls nothing behind it.
    event.preventDefault();
    if (this.uiPresented()) {
      this.focusOpening(this.openingFocus);
      this.openingFocus = 'opening';
      return;
    }
    trigger.click();
  }

  /** A press opens on the opening item, whatever key came before it. */
  protected onHostPointerDown(): void {
    this.openingFocus = 'opening';
  }

  /** This menu's own trigger: the first one projected into its slot. */
  private trigger(): HTMLElement | null {
    return this.hostRef.nativeElement.querySelector<HTMLElement>(
      '[uiMenuTrigger]',
    );
  }

  /**
   * Choosing an action closes the menu — every item is a one-shot command,
   * but a tick box and an item that moves within the menu
   * (`[data-keeps-open]`, a submenu's chevron and back row).
   */
  /**
   * A press inside a LISTBOX or a TOOLBAR keeps the focus in its field: the
   * caret stays where the words go, and a phone keeps its keyboard up. A
   * press on a text field inside the surface is the one that takes it.
   */
  protected onSurfaceMouseDown(event: MouseEvent): void {
    if (!this.keepsFieldFocus()) return;
    const target = event.target as Element | null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
  }

  protected onSurfaceClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    const item = target?.closest('.ui-menu__item');
    if (item && !item.hasAttribute('data-keeps-open')) this.dismissToTrigger();
  }

  private dismissToTrigger(): void {
    this.uiDismissed.emit();
    // A listbox or a toolbar never took the focus from its field.
    if (!isPlatformBrowser(this.platformId) || this.keepsFieldFocus()) return;
    // Focus returns to the control that opened the menu (APG) — otherwise
    // it would land on <body> and the keyboard user loses their place.
    this.trigger()?.focus({ preventScroll: true });
  }

  /** The trigger's half of the relationship: what it opens, and whether it is open. */
  private syncTrigger(expanded: boolean, role: UiMenuRole): void {
    const trigger = this.trigger();
    trigger?.setAttribute('aria-expanded', String(expanded));
    trigger?.setAttribute('aria-haspopup', role);
  }
}

/**
 * Does this element make `position: fixed` descendants fixed to IT rather
 * than to the viewport? The properties the spec lists — a transform, a
 * perspective, a filter (backdrop included), a `will-change` naming any of
 * them, or layout/paint containment. Only consulted when the surface could
 * not be raised into the top layer, where none of this matters.
 */
function establishesFixedContainingBlock(element: Element): boolean {
  const style = getComputedStyle(element);
  const read = (property: string): string =>
    style.getPropertyValue(property).trim();
  const none = (value: string): boolean => value === '' || value === 'none';
  return (
    !none(read('transform')) ||
    !none(read('perspective')) ||
    !none(read('filter')) ||
    !none(read('backdrop-filter')) ||
    !none(read('-webkit-backdrop-filter')) ||
    /transform|perspective|filter/.test(read('will-change')) ||
    /layout|paint|strict|content/.test(read('contain'))
  );
}
