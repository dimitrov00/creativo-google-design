import type { UiContext } from '@creativo/ui/environment';

/*
 * WHERE A SWITCH IS DRAWN (docs/designs/contextual-styling.md § 5.5). A
 * switch looks the same wherever it stands: a row's trailing accessory, the
 * row's label naming it, in a list, a form or plain content. No context
 * changes its look, so its table says only where it is not drawn and what
 * stands there instead: in a menu a toggle is a checkmark item. Total over
 * `UiContext`, so a context the environment gains does not compile until
 * the switch has decided. The `creativo/contextual-defaults` lint reads it
 * (this file imports types only) and reports a switch written there.
 */

/**
 * Per context: null where the switch is drawn, or what to write instead
 * where it is not.
 */
export const SWITCH_INSTEAD = {
  content: null,
  topBar: null,
  bottomBar: null,
  floatingBar: null,
  sectionHeader: null,
  card: null,
  list: null,
  listRow: null,
  form: null,
  notice: null,
  // ≙ SwiftUI: a `Toggle` in a `Menu` is a checkmark item.
  menu: '`uiMenuItem [uiChecked]`',
  alert: null,
  tabBar: null,
} as const satisfies Record<UiContext, string | null>;
