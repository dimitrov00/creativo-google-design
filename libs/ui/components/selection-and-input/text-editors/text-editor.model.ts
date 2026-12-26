import type { RichText } from '@creativo/domains/foundation/components';
import type { ProgramImageId } from '@creativo/domains/foundation/primitives';

/*
 * WHAT THE ELEMENT AND ITS ENGINE SAY TO EACH OTHER — plain types and one
 * dictionary, so the element can name a command and read the toolbar's
 * state without importing the editor library (which loads on demand).
 */

/** What a toolbar button asks the editor to do — the only source of these strings. */
export const UiRichCommand = {
  Paragraph: 'PARAGRAPH',
  Heading1: 'HEADING_1',
  Heading2: 'HEADING_2',
  Bold: 'BOLD',
  Italic: 'ITALIC',
  BulletList: 'BULLET_LIST',
  OrderedList: 'ORDERED_LIST',
  Quote: 'QUOTE',
  Undo: 'UNDO',
  Redo: 'REDO',
} as const;
export type UiRichCommand = (typeof UiRichCommand)[keyof typeof UiRichCommand];

/** What the toolbar shows about where the caret is. */
export type UiRichEditorState = {
  readonly paragraph: boolean;
  readonly heading1: boolean;
  readonly heading2: boolean;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly bulletList: boolean;
  readonly orderedList: boolean;
  readonly quote: boolean;
  /** The address of the link under the caret; `null` outside one. */
  readonly link: string | null;
  /** Some words are selected (a link can be put on them). */
  readonly hasSelection: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** The description of the picture that is selected; `null` when none is. */
  readonly imageAlt: string | null;
};

/** Turns a picture's id into its address; `null` while it has none. */
export type UiRichImageSource = (imageId: string) => string | null;

/**
 * What an upload answers: the id the text names the picture by, or — when
 * it did not land — the words that say why.
 */
export type UiRichImageUpload = {
  readonly imageId: ProgramImageId | null;
  readonly refusal: string | null;
};

/** The «/» menu while it is open: the words typed after the `/`. */
export type UiRichSlash = { readonly query: string };

/** A box on the page, in viewport coordinates. */
export type UiRichBox = {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
};

/**
 * What the text says of the «/» menu to a reader while it is open: the id
 * of the list it controls, and the id of the option in hand (`null` when
 * nothing matches).
 */
export type UiRichSlashAria = {
  readonly listbox: string;
  readonly option: string | null;
};

/** A key the «/» menu takes from the text while it is open. */
export const UiRichSlashKey = {
  /** ↓ */
  Next: 'NEXT',
  /** ↑ */
  Previous: 'PREVIOUS',
  /** Home */
  First: 'FIRST',
  /** End */
  Last: 'LAST',
  /** Return or Tab */
  Pick: 'PICK',
  /** Esc */
  Close: 'CLOSE',
} as const;
export type UiRichSlashKey =
  (typeof UiRichSlashKey)[keyof typeof UiRichSlashKey];

/** The toolbar before the editor has answered: nothing on, nothing to undo. */
export const UI_RICH_EDITOR_IDLE: UiRichEditorState = {
  paragraph: false,
  heading1: false,
  heading2: false,
  bold: false,
  italic: false,
  bulletList: false,
  orderedList: false,
  quote: false,
  link: null,
  hasSelection: false,
  canUndo: false,
  canRedo: false,
  imageAlt: null,
};

/** The words the editor draws inside the text itself, as hints. */
export type UiRichEngineWords = {
  /** In an empty text: the host's own hint. */
  readonly placeholder: string;
  /** On the empty line the caret is on: «Пиши или натисни „/“ за команди…». */
  readonly lineHint: string;
  /** In an empty heading and subheading: their names. */
  readonly heading1: string;
  readonly heading2: string;
  /** After a `/` with nothing typed yet: «Търси…». */
  readonly slashSearch: string;
};

/** What the engine is made from. */
export type UiRichEngineOptions = {
  /** The element the editor mounts in. */
  readonly element: HTMLElement;
  readonly blocks: RichText;
  /** The hints drawn in the text — asked whenever one is drawn. */
  readonly words: () => UiRichEngineWords;
  /** The editing surface's accessible name — asked on every step, so a
   *  name the host changes is the text's at the next one. */
  readonly label: () => string;
  /** The heading level the body's first level takes (as `ui-rich-text`). */
  readonly headingLevel: number;
  readonly editable: boolean;
  /** The words changed: read {@link UiRichEngine.blocks}. */
  readonly onChange: () => void;
  /** The caret moved or the words changed: the toolbar's new state. */
  readonly onState: (state: UiRichEditorState) => void;
  readonly onFocus: (focused: boolean) => void;
  /** A picture's address, asked whenever one is drawn. */
  readonly imageSource: UiRichImageSource;
  /** Picture files were pasted or dropped in; the caret is where they go. */
  readonly onFiles: (files: readonly File[]) => void;
  /**
   * A `/` typed at the start of a line or after a space opened the «/»
   * menu, the words after it changed, or it closed (`null`).
   */
  readonly onSlash: (slash: UiRichSlash | null) => void;
  /** A key pressed while the «/» menu is open: `true` when the menu took it. */
  readonly onSlashKey: (key: UiRichSlashKey) => boolean;
};

/** The running editor, as the element drives it. */
export type UiRichEngine = {
  blocks(): RichText;
  /** Replaces the whole document, without telling `onChange` and without an undo step. */
  setBlocks(blocks: RichText): void;
  run(command: UiRichCommand): void;
  /** Puts a link on the selection (or the link under the caret); `null` takes it off. */
  setLink(href: string | null): void;
  /** Puts a picture where the caret is. */
  insertImage(imageId: ProgramImageId): void;
  /** Rewrites the selected picture's description. */
  setImageAlt(imageAlt: string): void;
  /** Takes the selected picture out of the text. */
  removeImage(): void;
  /** The addresses changed: every picture drawn asks for its own again. */
  refreshImages(): void;
  /** The words changed: every hint drawn in the text is drawn again. */
  refreshWords(): void;
  /**
   * The box of what is selected — the words (from where they start), or
   * the picture — or of the caret; `null` where the text is not laid out.
   * The tools of a selection hang from it.
   */
  selectionBox(): UiRichBox | null;
  /**
   * Where the `/` of the open «/» menu is — `null` while it is closed. Read
   * every frame the menu is up, so the menu follows the text as it moves.
   */
  slashBox(): UiRichBox | null;
  /**
   * Takes the `/` and the words after it out of the text and makes the
   * block the command names — and only takes them out for `null` (a link
   * or a picture, which the element asks for itself).
   */
  slashPick(command: UiRichCommand | null): void;
  /** Closes the «/» menu and leaves its `/` and words as text; that `/` opens it no more. */
  slashDismiss(): void;
  /** Ties the text to the «/» menu's list for a reader; `null` unties it. */
  describeSlash(aria: UiRichSlashAria | null): void;
  setEditable(editable: boolean): void;
  focus(): void;
  destroy(): void;
};
