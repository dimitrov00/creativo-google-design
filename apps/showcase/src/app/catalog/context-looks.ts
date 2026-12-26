import { BADGE_LOOKS, PROGRESS_VIEW_LOOKS } from '@creativo/ui/status';
import {
  BUTTON_INSTEAD,
  BUTTON_LOOKS,
  MENU_LOOKS,
} from '@creativo/ui/menus-and-actions';
import { AVATAR_LOOKS } from '@creativo/ui/content';
import {
  CHIP_LOOKS,
  CHOICE_MENU_INSTEAD,
  CHOICE_MENU_LOOKS,
  DATE_PILL_INSTEAD,
  DATE_PILL_LOOKS,
  DATE_ROW_INSTEAD,
  SEGMENTED_CONTROL_INSTEAD,
  SEGMENTED_CONTROL_LOOKS,
  SWITCH_INSTEAD,
  TEXT_FIELD_LOOKS,
  VALUE_FIELD_LOOKS,
} from '@creativo/ui/selection-and-input';
import { SEARCH_FIELD_LOOKS } from '@creativo/ui/navigation-and-search';
import { type UiContext, ICON_LOOKS } from '@creativo/ui/foundations';
import {
  LABEL_LOOKS,
  LIST_ROW_LOOKS,
  SECTION_HEADER_LOOKS,
} from '@creativo/ui/layout-and-organization';

/** An element's context table: one flat look per context, `content` first. */
export type ScContextLooks = Readonly<Record<UiContext, object>>;

/**
 * Where an element is not drawn: per context, null where it is drawn, or
 * what to write instead (a switch in a menu is a checked item).
 */
export type ScContextInstead = Readonly<Record<UiContext, string | null>>;

/** One element that takes its look from where it stands. */
export interface ScElementContexts {
  /** The element as a template writes it. */
  readonly name: string;
  /** Its looks, when it has a table of them. */
  readonly looks?: ScContextLooks;
  /** Where it is not drawn, when somewhere it is not. */
  readonly instead?: ScContextInstead;
}

/**
 * Every element's own context table, as each element resolves with them
 * (docs/designs/contextual-styling.md § 5). The showcase reads these at run
 * time, so a page cannot say what the element does not do: the «In context»
 * tables of the hand-written pages and every container's «What it gives its
 * content».
 */
export const SC_ELEMENT_CONTEXTS: readonly ScElementContexts[] = [
  { name: 'uiButton', looks: BUTTON_LOOKS, instead: BUTTON_INSTEAD },
  { name: 'ui-label', looks: LABEL_LOOKS },
  { name: 'ui-icon', looks: ICON_LOOKS },
  { name: 'uiBadge', looks: BADGE_LOOKS },
  { name: 'ui-avatar', looks: AVATAR_LOOKS },
  { name: 'ui-progress-view', looks: PROGRESS_VIEW_LOOKS },
  { name: 'uiTextField', looks: TEXT_FIELD_LOOKS },
  { name: 'ui-search-field', looks: SEARCH_FIELD_LOOKS },
  { name: 'ui-unit-field, ui-time-field', looks: VALUE_FIELD_LOOKS },
  { name: 'uiSwitch', instead: SWITCH_INSTEAD },
  { name: 'uiChip', looks: CHIP_LOOKS },
  {
    name: 'ui-segmented-control',
    looks: SEGMENTED_CONTROL_LOOKS,
    instead: SEGMENTED_CONTROL_INSTEAD,
  },
  {
    name: 'ui-choice-menu',
    looks: CHOICE_MENU_LOOKS,
    instead: CHOICE_MENU_INSTEAD,
  },
  { name: 'ui-date-pill', looks: DATE_PILL_LOOKS, instead: DATE_PILL_INSTEAD },
  { name: 'ui-date-row', instead: DATE_ROW_INSTEAD },
  { name: 'ui-menu', looks: MENU_LOOKS },
  { name: 'ui-list-row', looks: LIST_ROW_LOOKS },
  { name: 'ui-section-header', looks: SECTION_HEADER_LOOKS },
];

/**
 * An «In context» table for an element whose table says only where it is
 * drawn: one flat look per context, «drawn» or what to write instead.
 */
export function drawnWhere(instead: ScContextInstead): ScContextLooks {
  return Object.fromEntries(
    Object.entries(instead).map(([context, write]) => [
      context,
      { drawn: write === null ? 'yes' : `no: ${write.replaceAll('`', '')}` },
    ]),
  ) as ScContextLooks;
}

/**
 * An element's «In context» table with where it is not drawn said in place
 * of its look there: the first field of the look names what to write
 * instead, the rest stay empty.
 */
export function looksOrInstead(
  looks: ScContextLooks,
  instead: ScContextInstead,
): ScContextLooks {
  const first = Object.keys(looks.content)[0] ?? 'look';
  return Object.fromEntries(
    Object.entries(looks).map(([context, look]) => {
      const write = instead[context as keyof ScContextInstead];
      return [
        context,
        write === null
          ? look
          : { [first]: `not drawn: ${write.replaceAll('`', '')}` },
      ];
    }),
  ) as ScContextLooks;
}
