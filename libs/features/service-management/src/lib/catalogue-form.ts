import type { Locale } from '@creativo/domains/foundation/primitives';

/**
 * Each language under its OWN name — what the sheets' language switch
 * prints, whatever language the page is read in (the programs sheets'
 * rule): a translator looks for «English», not «английски».
 */
export const ENDONYM: Readonly<Record<Locale, string>> = {
  bg: 'Български',
  en: 'English',
};

/** What a text field or text area holds after an `input` event. */
export function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

/** Where a row's place menu sends it — the field `rowPlace` of the menu's items. */
export const RowPlace = {
  Top: 'TOP',
  Up: 'UP',
  Down: 'DOWN',
  Bottom: 'BOTTOM',
} as const;
export type RowPlace = (typeof RowPlace)[keyof typeof RowPlace];

/** The index a row at `from`, of `count`, goes to when sent to `place`. */
export function placeIndex(
  from: number,
  place: RowPlace,
  count: number,
): number {
  switch (place) {
    case RowPlace.Top:
      return 0;
    case RowPlace.Up:
      return Math.max(0, from - 1);
    case RowPlace.Down:
      return Math.min(count - 1, from + 1);
    case RowPlace.Bottom:
      return count - 1;
  }
}
