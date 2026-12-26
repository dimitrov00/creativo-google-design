import { LocalizedText } from '@creativo/domains/catalog/components';
import { RichText } from '@creativo/domains/foundation/components';
import { RichTextSystem } from '@creativo/domains/foundation/systems';
import { localeFor } from '@creativo/infrastructure/i18n';
import type { ContactCoverVm } from './program-contact.vm';

/*
 * A PROGRAM'S DESCRIPTION, FOR ITS SHEET (Law 10). It decides nothing:
 * what the Markdown means is `RichTextSystem.parse`'s, and which picture —
 * if any — is the sheet's header is `RichTextSystem.lead`'s. This picks
 * the active language, words the header's place from the size its id
 * carries, and hands on the blocks the sheet draws under it.
 *
 * On the library's `description` entry, apart from
 * `program-contact.presenter.ts`: the parser rides only with the pages
 * that open a description.
 */

/** A description as its sheet draws it: the header picture, and the blocks under it. */
export type ProgramDescriptionVm = {
  /** The picture the description opens with; `null` for none. */
  readonly cover: ContactCoverVm | null;
  /** The blocks under it — `null` for a thing with no description, or not read yet. */
  readonly body: RichText | null;
};

/** The description in the active language — no cover and no body for a thing with none, or not read yet. */
export function programDescriptionVm(
  body: LocalizedText | null,
  lang: string,
): ProgramDescriptionVm {
  if (body === null) return { cover: null, body: null };
  const { cover, rest } = RichTextSystem.lead(
    RichTextSystem.parse(LocalizedText.pick(body, localeFor(lang))),
  );
  if (cover === null) return { cover: null, body: rest };
  const size = RichText.imageSize(cover.imageId);
  return {
    cover: {
      imageId: cover.imageId,
      alt: cover.imageAlt,
      aspectRatio:
        size === null ? null : `${size.pixelWidth} / ${size.pixelHeight}`,
    },
    body: rest,
  };
}
