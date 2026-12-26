import {
  ContactMethod,
  type ContactLink,
  type WorkplaceMode,
} from '@creativo/domains/marketing/components';
import type { RichText } from '@creativo/domains/foundation/components';
import type { ProgramImageId } from '@creativo/domains/foundation/primitives';
import type { UiIconName } from '@creativo/ui/foundations';

/*
 * HOW A PROGRAM IS ANSWERED, AS A PAGE SHOWS IT (Law 10.3) — the display
 * model `/careers`, `/courses` and `/events` share, and the glyph each
 * method leads with (the admin's menu reads the same table). Filled by
 * `program-contact.presenter.ts`; no function lives here.
 */

/** A row's answer: every way to answer, and the one a tap opens outright. */
export type ContactRowVm = {
  /** Every way, in the stored order — never empty (the shop's Instagram stands in). */
  readonly contacts: readonly ContactLink[];
  /** The only way, when there is exactly one: the row is then a plain link to it. */
  readonly only: ContactLink | null;
};

/** The picture a thing's sheet opens on — the one its description opens with. */
export type ContactCoverVm = {
  readonly imageId: ProgramImageId;
  /** What the picture shows, as its author described it. */
  readonly alt: string;
  /** «1600 / 900» — the place it holds before it arrives; `null` when its id carries no size. */
  readonly aspectRatio: string | null;
};

/**
 * What the contact sheet is opened for: the thing's name and the ways to
 * answer it — and, when the page has them, its words in full and where it
 * is worked, which make the sheet the thing's own page.
 */
export type ContactSheetVm = {
  readonly title: string;
  /** The thing's description, whole; absent or `null` prints none. */
  readonly summary?: string | null;
  /** «пн, 5.10, 19:00 · Център», «Пролет 2026» — when the thing is, already worded. */
  readonly whenLine?: string | null;
  /** The workplace tag the sheet words (`programs.workplace.<tag>`). */
  readonly workplaceTag?: WorkplaceMode | null;
  /** «Център · Младост» — the shops, already worded. */
  readonly shopsLine?: string | null;
  /** The sheet's header picture; absent or `null` draws none. */
  readonly cover?: ContactCoverVm | null;
  /** The thing's description, parsed; absent, `null` or empty draws none. */
  readonly body?: RichText | null;
  readonly contacts: readonly ContactLink[];
};

/** The glyph a method leads with. */
export const CONTACT_ICON = {
  [ContactMethod.Phone]: 'contact.phone',
  [ContactMethod.Email]: 'contact.email',
  [ContactMethod.Instagram]: 'social.instagram',
  [ContactMethod.Link]: 'link.external',
} as const satisfies Record<ContactMethod, UiIconName>;
