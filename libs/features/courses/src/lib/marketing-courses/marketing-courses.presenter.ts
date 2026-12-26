import { LocalizedText } from '@creativo/domains/catalog/components';
import type { Course } from '@creativo/domains/marketing/entities';
import {
  type ContactSheetVm,
  contactRowVm,
} from '@creativo/features/catalog-browser';
import { programDescriptionVm } from '@creativo/features/catalog-browser/description';
import { localeFor } from '@creativo/infrastructure/i18n';

/*
 * AN OPENED COURSE'S WORDS (Law 10) — the course as read in, the sheet
 * `/courses` opens for it out. It decides nothing: the ways to answer and
 * the stand-in for a course with none are `ProgramsSystem.contactLinks`'
 * (through `contactRowVm`), and what the description's Markdown means is
 * `RichTextSystem.parse`'s (through `programDescriptionVm`). It words the title,
 * the short description and when the course starts in the active language.
 */

/** What an opened course's sheet is worded from. */
export type CourseSheetInput = {
  /** The course whose row was tapped. */
  readonly course: Course;
  /** Its description as read — `null` for none, or until it answers. */
  readonly body: LocalizedText | null;
  /** The active UI language (`bg` | `en`; anything else reads its data as `bg`). */
  readonly lang: string;
  /** Where a course with no way to answer of its own leads — the shop's Instagram. */
  readonly fallbackHref: string;
};

/** An opened course as its sheet prints it. */
export function courseSheetVm(input: CourseSheetInput): ContactSheetVm {
  const { course } = input;
  const locale = localeFor(input.lang);
  return {
    title: LocalizedText.pick(course.title, locale),
    whenLine:
      course.startsLabel === null
        ? null
        : LocalizedText.pick(course.startsLabel, locale),
    summary: LocalizedText.pick(course.description, locale),
    ...programDescriptionVm(input.body, input.lang),
    contacts: contactRowVm(course.contacts, input.fallbackHref).contacts,
  };
}
