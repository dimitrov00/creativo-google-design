import type { UiContext } from '@creativo/ui/environment';

/*
 * WHERE A DATE ROW IS DRAWN (docs/designs/contextual-styling.md § 5.6). The
 * date row is a list row with a date pill as its trailing value; it looks
 * the same wherever a list holds it, and its pill takes the row's look from
 * the row it stands in (`date-pill.context.ts`). Its table says only where
 * it is not drawn and what stands there instead. Total over `UiContext`, so
 * a context the environment gains does not compile until the row has
 * decided. The `creativo/contextual-defaults` lint reads it (this file
 * imports types only) and reports a date row written there.
 */

/**
 * Per context: null where the row is drawn, or what to write instead where
 * it is not.
 */
export const DATE_ROW_INSTEAD = {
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
  // A popover in a popover: the month itself is the menu's content.
  menu: 'the month itself, `ui-month-picker`',
  alert: null,
  // A tab bar holds destinations only.
  tabBar: 'a destination, `uiTab`',
} as const satisfies Record<UiContext, string | null>;
