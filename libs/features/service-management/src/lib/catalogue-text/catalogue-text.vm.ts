import type { LocalizedText } from '@creativo/domains/catalog/components';
import type { Locale } from '@creativo/domains/foundation/primitives';

/**
 * One field a catalogue sheet writes in every language (a name, a
 * description), as the sheet hands it in. `text` and `required` are what
 * `LocalizedText.owedLocales` reads, so the sheet asks it about the very
 * fields it shows.
 */
export type CatalogueTextField = {
  /** The field's id, in its ids and test ids: `name`, `description`. */
  readonly id: string;
  /** Its label over the field: «Име». */
  readonly label: string;
  /** An optional field's «＋ Добави описание»: it stays behind that row
   *  until added or written. `null` for a field always drawn. */
  readonly add: string | null;
  /** A text area rather than a one-line field. */
  readonly multiline: boolean;
  /** Whether the thing may be saved without it in some language. */
  readonly required: boolean;
  /** What is typed in every language. */
  readonly text: LocalizedText;
};

/** A field typed in one language: what a sheet folds into its draft. */
export type CatalogueTextTyped = {
  readonly field: string;
  readonly locale: Locale;
  readonly text: string;
};
