import { LocalizedText, type RichText } from '@core/components';
import { RichTextSystem } from '@core/systems';
import { localeFor } from '@creativo/infrastructure/i18n';

/*
 * A PROGRAM'S DESCRIPTION, FOR ITS SHEET (Law 10). It decides nothing:
 * what the Markdown means is `RichTextSystem.parse`'s. This picks the
 * active language and hands on the blocks the sheet draws.
 *
 * On the library's `description` entry, apart from
 * `program-contact.presenter.ts`: the parser rides only with the pages
 * that open a description.
 */

/** The description's blocks in the active language — `null` for a thing with none, or not read yet. */
export function programBodyVm(
  body: LocalizedText | null,
  lang: string,
): RichText | null {
  return body === null
    ? null
    : RichTextSystem.parse(LocalizedText.pick(body, localeFor(lang)));
}
