import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/menu',
  title: 'Menu',
  elements: ['ui-menu'],
  overview:
    'Trigger and items are both projected, so the menu owns anchoring, keyboard and dismissal while the consumer keeps its own control.',
  practices: [
    {
      rule: 'Put a destructive command last.',
      reason:
        'It is red and goes last, which is the menu convention. Mark it with `uiMenuItemRole="destructive"`.',
    },
    {
      rule: 'Align to trailing for a control near the end of a row.',
      reason:
        '`uiAlignment` pins the surface’s leading edge, trailing edge or centre to the trigger.',
    },
    {
      rule: 'Set uiRole to dialog when the surface holds something other than commands.',
      reason:
        'A calendar announced as a `menu` is an empty menu to a screen reader, and the arrow keys fight its grid. As a `dialog` the surface is a non-modal dialog named by `uiLabel`.',
    },
  ],
  examples: [
    {
      id: 'trigger-and-items',
      title: 'Trigger and items',
      about:
        'A trigger in the `[uiMenuTrigger]` slot and any number of `[uiMenuItem]` commands. The trigger keeps whatever look the consumer gives it; the menu only stamps the APG `aria-haspopup`/`aria-expanded` relationship. Choosing any item runs it and closes the menu.',
    },
    {
      id: 'destructive-item',
      title: 'Destructive item',
      about:
        'A destructive command is red and goes last, the menu convention. An action sheet is the mirror image: destructive first. Reserve a confirmation step for actions that lose work the user typed; something one tap can undo should just happen.',
    },
    {
      id: 'placement-and-alignment',
      title: 'Placement and alignment',
      about:
        '`uiPlacement="automatic"` (the default) flips the surface above the trigger when it wouldn’t fit below, and the growth origin follows. `uiAlignment` pins the surface’s leading edge, trailing edge or centre to the trigger. Trailing is the right choice for a control sitting near the end of a row.',
    },
    {
      id: 'a-dialog-surface',
      title: 'A dialog surface',
      about:
        '`uiRole="dialog"` is the same anchored popover holding something that is not a list of commands: the staff day pills hang the design system’s month off a tinted capsule. Announced as a `menu`, it was an empty menu to a reader (axe: `aria-required-children`, critical) and the arrow keys fought the grid. As a dialog the surface is a non-modal `role="dialog"` named by `uiLabel`, the trigger says `aria-haspopup="dialog"`, focus lands on the surface (its first control one Tab away), Escape closes and hands focus back, and Tab walks the days. Focus leaving the surface is what dismisses it.',
    },
    {
      id: 'clear-of-a-docked-bar',
      title: 'Clear of a docked bar',
      about:
        'A sheet’s action bar floats over the body’s last rows, and the viewport knows nothing of it. A month opened from a pill low in the block sheet fitted "below" by the window’s measure and landed under «Запази», its last week showing through the material. On every measure the surface finds the docked bars of the sheet its trigger lives in (`ui-sheet-action-bar` while visible, or a page’s `ui-toolbar uiPlacement="bottom"`) and raises the window’s floor to the highest one, so the room below is the room above the dock. A month that no longer fits there flips above its pill.',
    },
  ],
  contexts: {
    example: 'in-context',
    about:
      'With no `uiPlacement` written, the menu opens to the side its place gives it, read where its trigger stands: below a top bar, above a bar at the foot of the screen (a bottom bar, a floating bar), and everywhere else by the room it finds (`automatic`). Its rows stay regular; `uiControlSize="small"` makes them compact under a fine pointer. What opens in it stands in the menu: a toggle there is a checkmark item and a picker its options. An input written on the menu wins. The table is the menu’s own (`menu.context.ts`).',
  },
  keyboard: {
    about:
      'The menu-button model of the ARIA Authoring Practices, as a SwiftUI `Menu` or a menu `Picker` answers a hardware keyboard. Focus moves into the menu when it opens, with no visible ring for pointer users (items style `:focus-visible` only); it does under Reduce Motion too, since the entrance transitions no `visibility`. While closed the surface is `visibility: hidden`, which keeps every item out of the tab order. A `dialog` surface keeps Escape and the focus return, and leaves the arrows and Tab to its content.',
    keys: [
      {
        keys: ['Return', 'Space', '↓'],
        does: 'On the trigger: open the menu on its first item, or on the chosen option of a menu that holds a choice.',
      },
      { keys: ['↑'], does: 'On the trigger: open the menu on its last item.' },
      {
        keys: ['↓', '↑'],
        does: 'Move to the next or the previous item, wrapping at the ends.',
      },
      { keys: ['Home', 'End'], does: 'Jump to the first or the last item.' },
      { keys: ['Return', 'Space'], does: 'Choose the focused item.' },
      {
        keys: ['Esc'],
        does: 'Close the menu and return focus to its trigger.',
      },
      { keys: ['Tab'], does: 'Leave the menu, which closes it.' },
    ],
  },
};
