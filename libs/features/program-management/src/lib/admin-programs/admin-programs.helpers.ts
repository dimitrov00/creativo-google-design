import type { WritableSignal } from '@angular/core';
import type { TranslocoService } from '@jsverse/transloco';
import {
  ContactMethod,
  EnrollmentStatus,
  PositionStatus,
} from '@creativo/domains/marketing/components';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  Course,
  Position,
  ShopEvent,
} from '@creativo/domains/marketing/entities';
import type { ProgramSaveError } from '@creativo/domains/loyalty/errors';
import type {
  Locale,
  LocationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { UiTextEditorWords } from '@creativo/ui/selection-and-input/text-editor';
import type { UiIconName } from '@creativo/ui/foundations';
import { ProgramsTab } from '../admin-programs.store';

/** How one contact method's field is typed. */
export type ContactInput = {
  readonly inputType: 'email' | 'text' | 'url';
  readonly inputmode: 'email' | 'text' | 'url';
  readonly placeholder: string;
};

/** Each method's field. The phone is the DS phone field, so its entry is never read. */
export const CONTACT_INPUT = {
  [ContactMethod.Phone]: {
    inputType: 'text',
    inputmode: 'text',
    placeholder: '',
  },
  [ContactMethod.Email]: {
    inputType: 'email',
    inputmode: 'email',
    placeholder: 'name@example.com',
  },
  [ContactMethod.Instagram]: {
    inputType: 'text',
    inputmode: 'text',
    placeholder: '@',
  },
  [ContactMethod.Link]: {
    inputType: 'url',
    inputmode: 'url',
    placeholder: 'https://',
  },
} as const satisfies Record<ContactMethod, ContactInput>;

/**
 * Which program the edit form is open on — the field `programEditing`, the
 * ONLY source of these strings (Law 6).
 */
export const ProgramEditing = {
  /** A careers position. */
  Position: 'POSITION',
  /** A course. */
  Course: 'COURSE',
  /** A shop event. */
  Event: 'EVENT',
} as const;
export type ProgramEditing =
  (typeof ProgramEditing)[keyof typeof ProgramEditing];

export type PositionEditing = {
  readonly programEditing: typeof ProgramEditing.Position;
  readonly source: Position | null;
};
export type CourseEditing = {
  readonly programEditing: typeof ProgramEditing.Course;
  readonly source: Course | null;
};
export type EventEditing = {
  readonly programEditing: typeof ProgramEditing.Event;
  readonly source: ShopEvent | null;
};
export type Editing = PositionEditing | CourseEditing | EventEditing | null;

/** Where the handle's menu puts a row — the field `programPlace` (Law 6). */
export const ProgramPlace = {
  /** First in the list. */
  Top: 'TOP',
  /** One place up. */
  Up: 'UP',
  /** One place down. */
  Down: 'DOWN',
  /** Last in the list. */
  Bottom: 'BOTTOM',
} as const;
export type ProgramPlace = (typeof ProgramPlace)[keyof typeof ProgramPlace];

/** The word and glyph of a row's quick action. */
export type QuickAction = {
  readonly labelKey: string;
  readonly icon: UiIconName;
};

/** One row of the list in view: what it is called and the status it prints. */
export type ProgramRow = {
  readonly id: string;
  readonly title: string;
  /** The catalogue key of the row's status word; an event prints none. */
  readonly statusKey: string | null;
  /**
   * The quick action behind the row — a role's status or a course's
   * enrolment turned over, an event started again from a copy — as
   * the word and glyph it shows; a course or an event has none.
   */
  readonly quick: QuickAction;
};

/** Take an open role or course off the public pages. */
export const QUICK_CLOSE: QuickAction = {
  labelKey: 'admin.programs.quick.close',
  icon: 'program.hide',
};
/** Put a closed (or upcoming) one on them. */
export const QUICK_OPEN: QuickAction = {
  labelKey: 'admin.programs.quick.open',
  icon: 'program.show',
};
/** An event has no status: its quick action starts a new one from a copy. */
export const QUICK_DUPLICATE: QuickAction = {
  labelKey: 'admin.programs.quick.duplicate',
  icon: 'program.duplicate',
};

/**
 * One translated field of the sheet: the form draws these in a loop, for
 * the language in view, so a kind of program with another translated field
 * — or a shop with another language — adds a row here and no markup.
 */
export type TranslatedInput = {
  /** Names the field in test ids: `admin-<id>-<locale>`. */
  readonly id: string;
  readonly labelKey: string;
  readonly multiline: boolean;
  /** A description: drawn as the rich text editor, its text Markdown. */
  readonly rich: boolean;
  /** May the thing be saved without it (in every language). */
  readonly required: boolean;
  readonly text: WritableSignal<LocalizedText>;
};

/**
 * Each language under its OWN name — what its segment prints, whatever
 * language the page is read in: a translator looks for «English», not for
 * «английски». Keyed by the dictionary, so a new locale will not compile
 * without its name.
 */
export const ENDONYM: Readonly<Record<Locale, string>> = {
  bg: 'Български',
  en: 'English',
};

/** A description's save, as the refusals the sheet words — `null` when it was stored. */
export function refusalsOf(
  saved: Result<void, readonly ProgramSaveError[]>,
): readonly ProgramSaveError[] | null {
  return saved.ok ? null : saved.error;
}

/** One shop chip of the role form: the shop's id and the word it prints. */
export type ShopChip = {
  readonly id: LocationId;
  readonly label: string;
};

/**
 * A tab's empty words: its title and the line that points to the bar's +
 * (an ASCII plus: the house face has no full-width ＋, which fell back to
 * a thin CJK glyph in a wide cell).
 */
export type EmptyTabWords = {
  readonly titleKey: string;
  readonly bodyKey: string;
};

/**
 * The words for a tab whose list ANSWERED with nothing in it — `null`
 * while it has not answered and after a failed read (a refused read is not
 * an empty shop). Written out per tab, never built from the stored tag.
 */
export function emptyTabWords(
  tab: ProgramsTab,
  listed: {
    readonly positions: boolean;
    readonly courses: boolean;
    readonly events: boolean;
  },
): EmptyTabWords | null {
  if (tab === ProgramsTab.Positions) {
    return listed.positions
      ? {
          titleKey: 'admin.programs.empty.positions.title',
          bodyKey: 'admin.programs.empty.positions.body',
        }
      : null;
  }
  if (tab === ProgramsTab.Courses) {
    return listed.courses
      ? {
          titleKey: 'admin.programs.empty.courses.title',
          bodyKey: 'admin.programs.empty.courses.body',
        }
      : null;
  }
  return listed.events
    ? {
        titleKey: 'admin.programs.empty.events.title',
        bodyKey: 'admin.programs.empty.events.body',
      }
    : null;
}

/** The «Без конкретен салон» option's id — the form's blank location (`''` → `null`). */
export const NO_SHOP = '';

export function readInputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

export function destinationIndexForPlace(
  from: number,
  place: ProgramPlace,
  count: number,
): number {
  switch (place) {
    case ProgramPlace.Top:
      return 0;
    case ProgramPlace.Up:
      return from - 1;
    case ProgramPlace.Down:
      return from + 1;
    case ProgramPlace.Bottom:
      return count - 1;
  }
}

export function buildProgramRows(
  tab: ProgramsTab,
  locale: Locale,
  positions: readonly Position[],
  courses: readonly Course[],
  events: readonly ShopEvent[],
): readonly ProgramRow[] {
  if (tab === ProgramsTab.Positions) {
    return positions.map((position) => ({
      id: position.id,
      title: position.title[locale],
      statusKey: `programs.status.position.${position.positionStatus}`,
      quick:
        position.positionStatus === PositionStatus.Open
          ? QUICK_CLOSE
          : QUICK_OPEN,
    }));
  }
  if (tab === ProgramsTab.Courses) {
    return courses.map((course) => ({
      id: course.id,
      title: course.title[locale],
      statusKey: `programs.status.enrollment.${course.enrollmentStatus}`,
      quick:
        course.enrollmentStatus === EnrollmentStatus.Open
          ? QUICK_CLOSE
          : QUICK_OPEN,
    }));
  }
  return events.map((event) => ({
    id: event.id,
    title: event.title[locale],
    statusKey: null,
    quick: QUICK_DUPLICATE,
  }));
}

export function buildTranslatedInputs(
  kind: ProgramEditing | undefined,
  fields: {
    readonly positionTitle: WritableSignal<LocalizedText>;
    readonly positionSummary: WritableSignal<LocalizedText>;
    readonly courseTitle: WritableSignal<LocalizedText>;
    readonly courseDescription: WritableSignal<LocalizedText>;
    readonly courseStartsLabel: WritableSignal<LocalizedText>;
    readonly eventTitle: WritableSignal<LocalizedText>;
    readonly eventDescription: WritableSignal<LocalizedText>;
    readonly programBody: WritableSignal<LocalizedText>;
  },
): readonly TranslatedInput[] {
  switch (kind) {
    case ProgramEditing.Position:
      return [
        {
          id: 'position-title',
          labelKey: 'admin.programs.field.title',
          multiline: false,
          rich: false,
          required: true,
          text: fields.positionTitle,
        },
        {
          id: 'position-summary',
          labelKey: 'admin.programs.field.summary',
          multiline: true,
          rich: false,
          required: true,
          text: fields.positionSummary,
        },
        {
          id: 'position-body',
          labelKey: 'admin.programs.field.body',
          multiline: false,
          rich: true,
          required: false,
          text: fields.programBody,
        },
      ];
    case ProgramEditing.Course:
      return [
        {
          id: 'course-title',
          labelKey: 'admin.programs.field.title',
          multiline: false,
          rich: false,
          required: true,
          text: fields.courseTitle,
        },
        {
          id: 'course-description',
          labelKey: 'admin.programs.field.summary',
          multiline: true,
          rich: false,
          required: true,
          text: fields.courseDescription,
        },
        {
          id: 'course-body',
          labelKey: 'admin.programs.field.body',
          multiline: false,
          rich: true,
          required: false,
          text: fields.programBody,
        },
        {
          id: 'course-starts-label',
          labelKey: 'admin.programs.course.startsLabel',
          multiline: false,
          rich: false,
          required: false,
          text: fields.courseStartsLabel,
        },
      ];
    case ProgramEditing.Event:
      return [
        {
          id: 'event-title',
          labelKey: 'admin.programs.field.title',
          multiline: false,
          rich: false,
          required: true,
          text: fields.eventTitle,
        },
        {
          id: 'event-description',
          labelKey: 'admin.programs.field.summary',
          multiline: true,
          rich: false,
          required: true,
          text: fields.eventDescription,
        },
        {
          id: 'event-body',
          labelKey: 'admin.programs.field.body',
          multiline: false,
          rich: true,
          required: false,
          text: fields.programBody,
        },
      ];
    default:
      return [];
  }
}

export function buildEditorWords(
  transloco: TranslocoService,
  lang: string | undefined,
): UiTextEditorWords {
  const word = (key: keyof UiTextEditorWords): string =>
    transloco.translate(`admin.programs.richText.${key}`, {}, lang);
  return {
    toolbar: word('toolbar'),
    paragraph: word('paragraph'),
    heading1: word('heading1'),
    heading2: word('heading2'),
    bold: word('bold'),
    italic: word('italic'),
    bulletList: word('bulletList'),
    orderedList: word('orderedList'),
    quote: word('quote'),
    link: word('link'),
    undo: word('undo'),
    redo: word('redo'),
    linkAddress: word('linkAddress'),
    linkPlaceholder: word('linkPlaceholder'),
    linkApply: word('linkApply'),
    linkRemove: word('linkRemove'),
    linkInvalid: word('linkInvalid'),
    image: word('image'),
    imageAlt: word('imageAlt'),
    imageAltPlaceholder: word('imageAltPlaceholder'),
    imageRemove: word('imageRemove'),
    lineHint: word('lineHint'),
    slashMenu: word('slashMenu'),
    slashBlocks: word('slashBlocks'),
    slashInsert: word('slashInsert'),
    slashSearch: word('slashSearch'),
    slashEmpty: word('slashEmpty'),
    slashClose: word('slashClose'),
  };
}
