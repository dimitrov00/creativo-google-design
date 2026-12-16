import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RichText } from '@core/components';
import { RichTextSystem } from '@core/systems';
import { UiIcon, type UiIconName, UiLabel } from '@creativo/ui/icons';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiMenu, UiMenuItem } from '@creativo/ui/patterns';
import { UiButton, UiProgressView } from '@creativo/ui/button';
import { UiTextField } from '../text-field/text-field';
import {
  UI_RICH_EDITOR_IDLE,
  UiRichCommand,
  UiRichSlashKey,
  type UiRichBox,
  type UiRichEditorState,
  type UiRichEngine,
  type UiRichImageSource,
  type UiRichImageUpload,
  type UiRichSlash,
} from './text-editor.model';
import { slashCloses, slashMatches } from './rich-text-slash';

/** The picture types a description takes — what the file picker offers. */
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

/** The words the editor prints and reads out — the host's, in its language. */
export type UiTextEditorWords = {
  /** The toolbar's accessible name: «Форматиране». */
  readonly toolbar: string;
  /** The «/» menu's row that makes plain text: «Текст». */
  readonly paragraph: string;
  readonly heading1: string;
  readonly heading2: string;
  readonly bold: string;
  readonly italic: string;
  readonly bulletList: string;
  readonly orderedList: string;
  readonly quote: string;
  readonly link: string;
  readonly undo: string;
  readonly redo: string;
  /** The address field's name and its hint: «Адрес на връзката», «creativo.bg или имейл». */
  readonly linkAddress: string;
  readonly linkPlaceholder: string;
  /** The address field's answers: «Готово», «Премахни връзката». */
  readonly linkApply: string;
  readonly linkRemove: string;
  /** Said under the address field when what was typed is no address. */
  readonly linkInvalid: string;
  /** The picture button: «Снимка». */
  readonly image: string;
  /** The selected picture's description field and its hint: «Описание на снимката», «Какво се вижда на нея». */
  readonly imageAlt: string;
  readonly imageAltPlaceholder: string;
  /** «Премахни снимката». */
  readonly imageRemove: string;
  /** On the empty line the caret is on: «Пиши или натисни „/“ за команди…». */
  readonly lineHint: string;
  /** The «/» menu's accessible name: «Команди». */
  readonly slashMenu: string;
  /** The «/» menu's captions: «Основни блокове», «Вмъкване». */
  readonly slashBlocks: string;
  readonly slashInsert: string;
  /** After the `/` until something is typed: «Търси…». */
  readonly slashSearch: string;
  /** Said in the «/» menu when the words typed after the `/` find nothing: «Няма съвпадения.» */
  readonly slashEmpty: string;
  /** The «/» menu's last row: «Затвори менюто». */
  readonly slashClose: string;
};

/** One toolbar button: what it asks, what it shows, and when it is on. */
type Tool = {
  readonly command: UiRichCommand;
  readonly icon: UiIconName;
  readonly label: keyof UiTextEditorWords;
  readonly on: keyof UiRichEditorState | null;
  /** Names the button in test ids: `rich-tool-<id>`. */
  readonly id: string;
};

/** The toolbar, group by group: what a block is, how a run is set, the lists and the quote. */
const TOOL_GROUPS: readonly (readonly Tool[])[] = [
  [
    {
      command: UiRichCommand.Heading1,
      icon: 'richText.heading1',
      label: 'heading1',
      on: 'heading1',
      id: 'heading1',
    },
    {
      command: UiRichCommand.Heading2,
      icon: 'richText.heading2',
      label: 'heading2',
      on: 'heading2',
      id: 'heading2',
    },
  ],
  [
    {
      command: UiRichCommand.Bold,
      icon: 'richText.bold',
      label: 'bold',
      on: 'bold',
      id: 'bold',
    },
    {
      command: UiRichCommand.Italic,
      icon: 'richText.italic',
      label: 'italic',
      on: 'italic',
      id: 'italic',
    },
  ],
  [
    {
      command: UiRichCommand.BulletList,
      icon: 'richText.bulletList',
      label: 'bulletList',
      on: 'bulletList',
      id: 'bullet-list',
    },
    {
      command: UiRichCommand.OrderedList,
      icon: 'richText.orderedList',
      label: 'orderedList',
      on: 'orderedList',
      id: 'ordered-list',
    },
    {
      command: UiRichCommand.Quote,
      icon: 'richText.quote',
      label: 'quote',
      on: 'quote',
      id: 'quote',
    },
  ],
];

/** What a «/» row does besides making a block: open the link row, or the picture picker. */
const SlashOpens = { Link: 'LINK', Image: 'IMAGE' } as const;
type SlashOpens = (typeof SlashOpens)[keyof typeof SlashOpens];

/** The «/» menu's sections, captioned until something is typed (Notion's). */
const SlashSection = { Blocks: 'BLOCKS', Insert: 'INSERT' } as const;
type SlashSection = (typeof SlashSection)[keyof typeof SlashSection];

/** One row of the «/» menu: what it does, how it looks, what it is found by. */
type SlashRow = {
  /** Names the row in ids and test ids: `rich-slash-<id>`. */
  readonly id: string;
  readonly does: UiRichCommand | SlashOpens;
  readonly section: SlashSection;
  readonly icon: UiIconName;
  readonly word: keyof UiTextEditorWords;
  /** The Markdown that makes the same block as it is typed — shown at the row's end. */
  readonly markdown: string | null;
  /** What else it is found by: its Markdown, and the short names editors know it by. */
  readonly aliases: readonly string[];
};

/** A row as the menu offers it: in the host's words, with the id a reader is pointed to. */
type SlashOption = SlashRow & {
  readonly label: string;
  readonly optionId: string;
};

/** A run of the menu's rows — one captioned section, or the rows found — each with its place in the menu. */
type SlashRun = {
  readonly id: string;
  readonly title: string;
  /** The caption's id, which names the section; `null` for the rows found. */
  readonly labelId: string | null;
  readonly items: readonly {
    readonly option: SlashOption;
    readonly index: number;
  }[];
};

/**
 * The bottom of what can be seen — the top of a phone's keyboard — as a
 * box as wide as the screen: what the bar of tools rides on a touch screen.
 */
function keyboardTop(): UiRichBox | null {
  if (typeof window === 'undefined') return null;
  const seen = window.visualViewport;
  return seen
    ? {
        top: seen.offsetTop + seen.height,
        left: seen.offsetLeft,
        width: seen.width,
        height: 0,
      }
    : { top: window.innerHeight, left: 0, width: window.innerWidth, height: 0 };
}

/** A screen touched rather than pointed at: the tools ride the keyboard there. */
const TOUCH_SCREEN = '(hover: none) and (pointer: coarse)';

/** The «/» menu, in the toolbar's order: the blocks, then the link and the picture. */
const SLASH_ROWS: readonly SlashRow[] = [
  {
    id: 'paragraph',
    does: UiRichCommand.Paragraph,
    section: SlashSection.Blocks,
    icon: 'richText.paragraph',
    word: 'paragraph',
    markdown: null,
    aliases: ['p'],
  },
  {
    id: 'heading1',
    does: UiRichCommand.Heading1,
    section: SlashSection.Blocks,
    icon: 'richText.heading1',
    word: 'heading1',
    markdown: '#',
    aliases: ['h1', '#'],
  },
  {
    id: 'heading2',
    does: UiRichCommand.Heading2,
    section: SlashSection.Blocks,
    icon: 'richText.heading2',
    word: 'heading2',
    markdown: '##',
    aliases: ['h2', '##'],
  },
  {
    id: 'bullet-list',
    does: UiRichCommand.BulletList,
    section: SlashSection.Blocks,
    icon: 'richText.bulletList',
    word: 'bulletList',
    markdown: '-',
    aliases: ['ul', '-', '*'],
  },
  {
    id: 'ordered-list',
    does: UiRichCommand.OrderedList,
    section: SlashSection.Blocks,
    icon: 'richText.orderedList',
    word: 'orderedList',
    markdown: '1.',
    aliases: ['ol', '1.'],
  },
  {
    id: 'quote',
    does: UiRichCommand.Quote,
    section: SlashSection.Blocks,
    icon: 'richText.quote',
    word: 'quote',
    markdown: '>',
    aliases: ['>'],
  },
  {
    id: 'link',
    does: SlashOpens.Link,
    section: SlashSection.Insert,
    icon: 'richText.link',
    word: 'link',
    markdown: null,
    aliases: ['url'],
  },
  {
    id: 'image',
    does: SlashOpens.Image,
    section: SlashSection.Insert,
    icon: 'richText.image',
    word: 'image',
    markdown: null,
    aliases: ['img'],
  },
];

/** Tells one editor's option ids from another's on the same page. */
let nextEditorId = 0;

const HISTORY: readonly Tool[] = [
  {
    command: UiRichCommand.Undo,
    icon: 'richText.undo',
    label: 'undo',
    on: null,
    id: 'undo',
  },
  {
    command: UiRichCommand.Redo,
    icon: 'richText.redo',
    label: 'redo',
    on: null,
    id: 'redo',
  },
];

/**
 * The text editor — where staff write a description: headings, bold and
 * italic, bulleted and numbered lists, quotes, links and pictures, shown as
 * the page will show them (the text wears `ui-rich-text`'s own type). It
 * reads and answers MARKDOWN — the subset `RichTextSystem` parses — so what
 * is typed is what is stored.
 *
 * SWIFTUI'S NAME. SwiftUI has no rich text editor of its own: since iOS 26
 * its `TextEditor` edits rich text when it is bound to an `AttributedString`
 * instead of a `String`, and `Text` draws the same value. Here the Markdown
 * is that value, `ui-rich-text` the `Text` that draws it. A plain-text
 * `TextEditor` (and `TextField(axis: .vertical)`) is the native
 * `textarea[uiTextField]`: on the web the two bindings are two different
 * elements, so the host says which one is meant.
 *
 * NOTION'S LOOK (owner, 2026-12-01). The text sits bare on the surface it
 * is written on — no box, no fill, no ring, no standing toolbar. Hints are
 * drawn in the text: the host's `uiPlaceholder` while it is empty, the
 * block's name in an empty heading, and on the empty line the caret is on
 * how to reach the «/» menu. The tools come when there is something to act
 * on: under a fine pointer they float over the selected words (Notion's
 * selection toolbar) — the block tools, bold and italic, the link; over a
 * selected picture they are its description and a button that takes it
 * out; ⌘K or Ctrl+K opens the address row in their place, and Tab from the
 * text reaches them. On a touch screen they ride the keyboard as a bar
 * while the text is focused (Notion's iOS bar), with the picture button
 * and undo and redo besides. A tool is lit while the caret is in what it
 * sets. The address row takes a web address, an e-mail, a phone number or
 * a site path, and says anything else is no address. Typing Markdown
 * works too (`# `, `- `, `1. `, `> `, `**bold**`). A paste from outside
 * comes in as plain text; what was copied inside the editor keeps its
 * formatting.
 *
 * THE «/» MENU (Notion's, Craft's, Linear's): a `/` typed at the start of
 * a line or after a space opens a menu at the `/` — a quiet «Търси…» after
 * it — of compact rows in captioned sections: the blocks (text, heading,
 * subheading, the two lists, quote) and what is put in (link and, with
 * `uiImageUpload`, picture), each with the Markdown that makes it at its
 * end, and a last row that closes it. Typing on filters it (by its words,
 * or by that Markdown: `/#`, `/-`, `/h2`); ↑ ↓ Home End move, Return or Tab
 * picks, Esc closes and leaves what was typed. A pick takes the `/` and
 * the words out and makes the block. A space straight after the `/`, or
 * once nothing matches, closes it; it never opens inside a word or an
 * address, from a paste, over a selection or in a locked editor. The text
 * stays focused throughout: it is a combobox over a listbox (`ui-menu`'s
 * `listbox` role, hung from the `/`); the tools are `ui-menu`'s `toolbar`.
 *
 * Pictures: with `uiImageUpload` the «/» menu (and on a touch screen the
 * bar) offers a picture, and a picture file pasted or dropped in is taken
 * too. The host uploads the file and answers the id the text names it by;
 * `uiImageSource` turns an id into its address. A ring turns at the foot
 * while one goes up; why one did not land is said there.
 *
 * The editor library (Tiptap) is fetched when the element is first drawn,
 * never with the page that hosts it. Until it answers the surface is an
 * empty page of the same size.
 *
 * Markup contract:
 * ```html
 * <ui-text-editor
 *   [uiMarkdown]="body()"
 *   [uiWords]="words"
 *   uiLabel="Описание"
 *   uiPlaceholder="Разкажи за ролята…"
 *   (uiMarkdownChange)="body.set($event)"
 * />
 * ```
 *
 * @uiPurpose The editor a description is written in, Notion's way: a bare
 *   page, tools over the selection, a «/» menu of blocks, as Markdown.
 * @uiSwiftUI `TextEditor` bound to an `AttributedString`, with a keyboard
 *   `.toolbar`
 * @uiAliases rich text editor, wysiwyg, markdown editor, text editor,
 *   formatting toolbar, content editor, tiptap, prosemirror, slash command,
 *   slash menu, command menu, insert block menu, notion editor, bubble menu,
 *   selection toolbar, floating toolbar, keyboard toolbar
 * @uiNotThis Plain text over a few lines is `textarea[uiTextField]`; a
 *   description only shown is `ui-rich-text`.
 */
@Component({
  selector: 'ui-text-editor',
  imports: [
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiMenu,
    UiMenuItem,
    UiProgressView,
    UiTextDirective,
    UiTextField,
  ],
  template: `
    <div
      #surface
      class="ui-text-editor__surface"
      data-testid="rich-surface"
      (pointerdown)="startSelecting($event)"
    ></div>
    <!-- THE TOOLS (Notion's): under a fine pointer they float over the
         selected words, the selected picture or the open address row; on a
         touch screen they ride the keyboard while the text is focused. The
         text keeps the focus either way. -->
    <ui-menu
      class="ui-text-editor__tools"
      uiRole="toolbar"
      uiPlacement="top"
      [uiPresented]="toolsShown()"
      [uiAnchor]="toolsAnchor"
      [uiLabel]="uiWords().toolbar"
      [attr.data-keyboard]="touch() ? '' : null"
      data-testid="rich-tools"
      (uiDismissed)="leaveTools()"
    >
      @if (linkOpen()) {
        <form
          class="ui-text-editor__row"
          novalidate
          data-testid="rich-link"
          (submit)="applyLink($event)"
        >
          <input
            #linkField
            uiTextField
            uiControlSize="small"
            class="ui-text-editor__field"
            type="text"
            inputmode="url"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            [attr.aria-label]="uiWords().linkAddress"
            [attr.aria-invalid]="linkRefused() ? 'true' : null"
            [attr.data-invalid]="linkRefused() ? '' : null"
            [placeholder]="uiWords().linkPlaceholder"
            [value]="linkDraft()"
            data-testid="rich-link-address"
            (input)="typeLink($event)"
          />
          @if (state().link !== null) {
            <button
              type="button"
              uiButton
              uiButtonStyle="plain"
              uiControlSize="small"
              [attr.title]="uiWords().linkRemove"
              data-testid="rich-link-remove"
              (click)="removeLink()"
            >
              <ui-label uiIcon="richText.unlink" uiLabelStyle="iconOnly">{{
                uiWords().linkRemove
              }}</ui-label>
            </button>
          }
          <button
            type="submit"
            uiButton
            uiButtonStyle="bordered"
            uiControlSize="small"
            data-testid="rich-link-apply"
          >
            {{ uiWords().linkApply }}
          </button>
          @if (linkRefused()) {
            <p class="ui-text-editor__refusal" role="alert">
              {{ uiWords().linkInvalid }}
            </p>
          }
        </form>
      } @else if (state().imageAlt !== null) {
        <div class="ui-text-editor__row" data-testid="rich-image">
          <input
            uiTextField
            uiControlSize="small"
            class="ui-text-editor__field"
            type="text"
            autocomplete="off"
            [attr.aria-label]="uiWords().imageAlt"
            [placeholder]="uiWords().imageAltPlaceholder"
            [value]="state().imageAlt ?? ''"
            data-testid="rich-image-alt"
            (input)="typeImageAlt($event)"
          />
          <button
            type="button"
            uiButton
            uiButtonStyle="plain"
            uiControlSize="small"
            [attr.title]="uiWords().imageRemove"
            data-testid="rich-image-remove"
            (click)="removeImage()"
          >
            <ui-label uiIcon="richText.imageRemove" uiLabelStyle="iconOnly">{{
              uiWords().imageRemove
            }}</ui-label>
          </button>
        </div>
      } @else {
        @for (group of groups; track $index) {
          <div class="ui-text-editor__group">
            @for (tool of group; track tool.id) {
              <button
                type="button"
                uiButton
                uiButtonStyle="plain"
                uiControlSize="small"
                uiButtonBorderShape="roundedRectangle"
                [uiSelected]="lit(tool)"
                [attr.title]="uiWords()[tool.label]"
                [attr.data-testid]="'rich-tool-' + tool.id"
                (click)="run(tool.command)"
              >
                <ui-label [uiIcon]="tool.icon" uiLabelStyle="iconOnly">{{
                  uiWords()[tool.label]
                }}</ui-label>
              </button>
            }
          </div>
        }
        <div class="ui-text-editor__group">
          <button
            type="button"
            uiButton
            uiButtonStyle="plain"
            uiControlSize="small"
            uiButtonBorderShape="roundedRectangle"
            [uiSelected]="state().link !== null"
            [attr.title]="uiWords().link"
            data-testid="rich-tool-link"
            (click)="openLink()"
          >
            <ui-label uiIcon="richText.link" uiLabelStyle="iconOnly">{{
              uiWords().link
            }}</ui-label>
          </button>
          @if (touch() && uiImageUpload() !== null) {
            <button
              type="button"
              uiButton
              uiButtonStyle="plain"
              uiControlSize="small"
              uiButtonBorderShape="roundedRectangle"
              [uiLoading]="uploading() > 0"
              [attr.title]="uiWords().image"
              data-testid="rich-tool-image"
              (click)="choosePictures()"
            >
              <ui-label uiIcon="richText.image" uiLabelStyle="iconOnly">{{
                uiWords().image
              }}</ui-label>
            </button>
          }
        </div>
        @if (touch()) {
          <div class="ui-text-editor__group ui-text-editor__history">
            @for (tool of history; track tool.id) {
              <button
                type="button"
                uiButton
                uiButtonStyle="plain"
                uiControlSize="small"
                uiButtonBorderShape="roundedRectangle"
                [disabled]="!canRun(tool)"
                [attr.title]="uiWords()[tool.label]"
                [attr.data-testid]="'rich-tool-' + tool.id"
                (click)="run(tool.command)"
              >
                <ui-label [uiIcon]="tool.icon" uiLabelStyle="iconOnly">{{
                  uiWords()[tool.label]
                }}</ui-label>
              </button>
            }
          </div>
        }
      }
    </ui-menu>
    <!-- THE «/» MENU (Notion's): a listbox hung from the \`/\`, the text
         keeping the focus — compact rows in captioned sections until
         something is typed, then the rows found, best first, and always a
         row that closes it. It keeps the rows it showed while it fades. -->
    <ui-menu
      #slashMenu
      class="ui-text-editor__slash"
      uiRole="listbox"
      uiControlSize="small"
      [uiPresented]="slashOpen()"
      [uiAnchor]="slashAnchor"
      [uiLabel]="uiWords().slashMenu"
      data-testid="rich-slash"
      (uiDismissed)="dismissSlash()"
    >
      @for (section of slashView(); track section.id) {
        <div
          class="ui-text-editor__slash-section"
          [attr.role]="section.labelId === null ? null : 'group'"
          [attr.aria-labelledby]="section.labelId"
        >
          @if (section.labelId !== null) {
            <span
              class="ui-menu__caption"
              uiText
              uiFont="footnote"
              uiForegroundStyle="secondary"
              [id]="section.labelId"
              >{{ section.title }}</span
            >
          }
          @for (item of section.items; track item.option.id) {
            <button
              uiMenuItem
              type="button"
              [id]="item.option.optionId"
              [uiSelected]="item.index === slashActive()"
              [attr.data-testid]="'rich-slash-' + item.option.id"
              (pointermove)="pointSlash(item.index, $event)"
              (pointerdown)="slashActive.set(item.index)"
              (click)="pickSlash(item.option)"
            >
              <ui-icon [uiName]="item.option.icon" aria-hidden="true" />
              <span class="ui-text-editor__slash-label">{{
                item.option.label
              }}</span>
              @if (item.option.markdown !== null) {
                <span
                  class="ui-text-editor__slash-markdown"
                  aria-hidden="true"
                  >{{ item.option.markdown }}</span
                >
              }
            </button>
          }
        </div>
      }
      @if (slashOptions().length === 0) {
        <p
          class="ui-text-editor__slash-empty"
          role="presentation"
          data-testid="rich-slash-empty"
        >
          {{ uiWords().slashEmpty }}
        </p>
      }
      <div class="ui-text-editor__slash-foot">
        <button
          uiMenuItem
          type="button"
          [id]="slashCloseId"
          [uiSelected]="slashCloseLit()"
          data-testid="rich-slash-close"
          (pointermove)="pointSlash(slashOptions().length, $event)"
          (click)="dismissSlash()"
        >
          <span class="ui-text-editor__slash-label">{{
            uiWords().slashClose
          }}</span>
          <span
            class="ui-text-editor__slash-markdown ui-text-editor__slash-key"
            aria-hidden="true"
            >esc</span
          >
        </button>
      </div>
    </ui-menu>
    @if (uiImageUpload() !== null) {
      <input
        #filePicker
        type="file"
        hidden
        multiple
        [accept]="imageTypes"
        data-testid="rich-image-file"
        (change)="pickFiles($event)"
      />
    }
    <div class="ui-text-editor__foot">
      @if (imageRefusal(); as refusal) {
        <p
          class="ui-text-editor__refusal ui-text-editor__refusal--foot"
          role="alert"
          data-testid="rich-image-refusal"
        >
          {{ refusal }}
        </p>
      }
      @if (uploading() > 0) {
        <ui-progress-view uiControlSize="small" data-testid="rich-image-busy" />
      }
      <span
        class="ui-text-editor__count"
        [attr.data-over]="over() ? '' : null"
        data-testid="rich-count"
        >{{ count() }} / {{ uiMaxChars() }}</span
      >
    </div>
  `,
  // The text is set in `ui-rich-text`'s own rules — the one stylesheet, so
  // what is typed looks as the page will draw it — beside the editor's own.
  styleUrls: [
    '../../../../patterns/src/lib/rich-text/rich-text.css',
    './text-editor.css',
  ],
  host: {
    class: 'ui-text-editor',
    tabindex: '-1',
    '[attr.data-ready]': "ready() ? '' : null",
    '[attr.data-focused]': "focused() ? '' : null",
    '[attr.data-invalid]': "uiInvalid() || over() ? '' : null",
    '[attr.data-disabled]': "uiDisabled() ? '' : null",
    '(focus)': 'focus()',
    '(click)': 'focusFromSurface($event)',
    '(focusin)': 'focusWithin.set(true)',
    '(focusout)': 'leaveFocus($event)',
    '(keydown)': 'shortcut($event)',
    '(document:pointerup)': 'selecting.set(false)',
    '(document:pointercancel)': 'selecting.set(false)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: the editor draws its own elements inside the surface, and
  // bare `.ui-*` selectors are the system's styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
})
export class UiTextEditor {
  /** This editor's own prefix for the ids a reader is pointed to. */
  private readonly idPrefix = `ui-text-editor-${nextEditorId++}`;
  /** The description, as the Markdown subset `RichTextSystem` reads. */
  readonly uiMarkdown = input('');
  /** The words the tools, the «/» menu and the hints print and read out. */
  readonly uiWords = input.required<UiTextEditorWords>();
  /** The editing surface's accessible name. */
  readonly uiLabel = input.required<string>();
  /** Shown in the text while nothing is typed. */
  readonly uiPlaceholder = input('');
  /** The heading level the body's first level takes (as `ui-rich-text`). */
  readonly uiHeadingLevel = input(2);
  /** The most characters the Markdown may hold; the counter says how many are used. */
  readonly uiMaxChars = input<number>(RichText.BODY_MAX_CHARS);
  /** Marks the field as owing something. */
  readonly uiInvalid = input(false);
  /** Locks the words: the tools and the «/» menu stay away, the text stays readable. */
  readonly uiDisabled = input(false);
  /**
   * Takes a picture file and answers the id the text names it by. With
   * none, the editor has no picture button and takes no picture files.
   */
  readonly uiImageUpload = input<
    ((file: File) => Promise<UiRichImageUpload>) | null
  >(null);
  /** Turns a picture's id into its address; `null` holds its place empty. */
  readonly uiImageSource = input<UiRichImageSource | null>(null);
  /** The words changed: the description as Markdown. */
  readonly uiMarkdownChange = output<string>();

  protected readonly groups = TOOL_GROUPS;
  protected readonly history = HISTORY;
  protected readonly state = signal<UiRichEditorState>(UI_RICH_EDITOR_IDLE);
  protected readonly ready = signal(false);
  protected readonly focused = signal(false);
  protected readonly linkOpen = signal(false);
  protected readonly linkDraft = signal('');
  protected readonly linkRefused = signal(false);
  protected readonly imageTypes = IMAGE_TYPES;
  /** How many pictures are on their way up. */
  protected readonly uploading = signal(0);
  /** Why the last picture did not land, in the host's words. */
  protected readonly imageRefusal = signal<string | null>(null);
  /** The Markdown's length, as last written or handed in. */
  protected readonly count = signal(0);
  protected readonly over = computed(() => this.count() > this.uiMaxChars());
  /** Whether the «/» menu is up. */
  protected readonly slashOpen = signal(false);
  /** The words typed after the `/` — kept as they were while the menu fades out. */
  private readonly slashQuery = signal('');
  /** Which of the menu's rows is in hand: lit, and what Return picks. */
  protected readonly slashActive = signal(0);
  /** Every row the menu may offer, in the host's words: the picture only with an upload. */
  private readonly slashOffered = computed((): readonly SlashOption[] => {
    const words = this.uiWords();
    const pictures = this.uiImageUpload() !== null;
    const offered: SlashOption[] = [];
    for (const row of SLASH_ROWS) {
      if (row.does === SlashOpens.Image && !pictures) continue;
      offered.push({
        ...row,
        label: words[row.word],
        optionId: `${this.idPrefix}-slash-${row.id}`,
      });
    }
    return offered;
  });
  /** The rows the words after the `/` find, best first. */
  protected readonly slashOptions = computed(() =>
    slashMatches(this.slashOffered(), this.slashQuery()),
  );
  /** Where the menu hangs: the `/`, as the editor finds it on the page. */
  protected readonly slashAnchor = (): UiRichBox | null =>
    this.engine?.slashBox() ?? null;
  /**
   * The menu as it is drawn: captioned sections until something is typed
   * after the `/` (Notion's), then the rows found, best first.
   */
  protected readonly slashView = computed((): readonly SlashRun[] => {
    const items = this.slashOptions().map((option, index) => ({
      option,
      index,
    }));
    if (this.slashQuery() !== '') {
      return [{ id: 'found', title: '', labelId: null, items }];
    }
    const words = this.uiWords();
    const captions = [
      { section: SlashSection.Blocks, title: words.slashBlocks },
      { section: SlashSection.Insert, title: words.slashInsert },
    ];
    const runs: SlashRun[] = [];
    for (const { section, title } of captions) {
      const own = items.filter((item) => item.option.section === section);
      if (own.length === 0) continue;
      runs.push({
        id: section,
        title,
        labelId: `${this.idPrefix}-slash-${section.toLowerCase()}`,
        items: own,
      });
    }
    return runs;
  });
  /** The id of the row that closes the menu — the last row, after the ones found. */
  protected readonly slashCloseId = `${this.idPrefix}-slash-close`;
  /** The closing row is the one in hand (past the last row found). */
  protected readonly slashCloseLit = computed(() => {
    const found = this.slashOptions().length;
    return found > 0 && this.slashActive() === found;
  });

  /** A touch screen: the tools ride the keyboard rather than the selection. */
  protected readonly touch = signal(false);
  /** The focus is somewhere in the editor: the text, or a field of its tools. */
  protected readonly focusWithin = signal(false);
  /** A pointer is drawing out a selection: the tools wait until it lets go. */
  protected readonly selecting = signal(false);
  /**
   * Whether the tools are up. On a touch screen: while the text is focused.
   * Under a pointer: while there is something to act on — words selected,
   * a picture selected, the address row open — and no «/» menu over it.
   */
  protected readonly toolsShown = computed(() => {
    if (!this.ready() || this.uiDisabled() || !this.focusWithin()) return false;
    if (this.touch()) return true;
    if (this.selecting() || this.slashOpen()) return false;
    const state = this.state();
    return this.linkOpen() || state.imageAlt !== null || state.hasSelection;
  });
  /** Where the tools hang: the selection, or the top of a phone's keyboard. */
  protected readonly toolsAnchor = (): UiRichBox | null =>
    this.touch() ? keyboardTop() : (this.engine?.selectionBox() ?? null);

  private readonly surface =
    viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly linkField = viewChild('linkField', {
    read: ElementRef<HTMLInputElement>,
  });
  private readonly filePicker =
    viewChild<ElementRef<HTMLInputElement>>('filePicker');
  private readonly slashMenu = viewChild<UiMenu>('slashMenu');
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private engine: UiRichEngine | null = null;
  /** What the editor last answered — handed back in, it is not a new text. */
  private answered: string | null = null;
  private destroyed = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.engine?.destroy();
      this.engine = null;
    });

    // Touched or pointed at — followed, as a tablet gains a trackpad.
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const touch = window.matchMedia(TOUCH_SCREEN);
      this.touch.set(touch.matches);
      const follow = (event: MediaQueryListEvent): void =>
        this.touch.set(event.matches);
      touch.addEventListener('change', follow);
      destroyRef.onDestroy(() => touch.removeEventListener('change', follow));
    }

    afterNextRender(() => void this.mount());

    // A text handed in from outside (another language, a loaded body)
    // replaces the document; the editor's own answer coming back does not.
    effect(() => {
      const markdown = this.uiMarkdown();
      untracked(() => {
        this.count.set(markdown.length);
        if (markdown === this.answered) return;
        this.answered = markdown;
        this.engine?.setBlocks(RichTextSystem.parse(markdown));
      });
    });

    // A picture's address arrived (or the host's table changed): the
    // pictures drawn ask for theirs again.
    effect(() => {
      this.uiImageSource();
      untracked(() => this.engine?.refreshImages());
    });

    effect(() => {
      const disabled = this.uiDisabled();
      untracked(() => this.engine?.setEditable(!disabled));
    });

    // The hints drawn in the text follow the host's words.
    effect(() => {
      this.uiWords();
      this.uiPlaceholder();
      untracked(() => this.engine?.refreshWords());
    });

    // The text names the menu's list and the row in hand, for a reader.
    effect(() => {
      const open = this.slashOpen();
      const options = this.slashOptions();
      const active = this.slashActive();
      // Past the last row found: the row that closes the menu.
      const option =
        options.length === 0
          ? null
          : (options.at(active)?.optionId ?? this.slashCloseId);
      const listbox = this.slashMenu()?.surfaceId ?? null;
      untracked(() =>
        this.engine?.describeSlash(
          open && listbox !== null ? { listbox, option } : null,
        ),
      );
    });
  }

  /** Puts the caret in the text. */
  focus(): void {
    this.engine?.focus();
  }

  private async mount(): Promise<void> {
    const { createRichTextEngine } = await import('./text-editor.engine');
    if (this.destroyed) return;
    const markdown = untracked(this.uiMarkdown);
    this.answered = markdown;
    this.engine = createRichTextEngine({
      element: this.surface().nativeElement,
      blocks: RichTextSystem.parse(markdown),
      words: () => {
        const words = untracked(this.uiWords);
        return {
          placeholder: untracked(this.uiPlaceholder),
          lineHint: words.lineHint,
          heading1: words.heading1,
          heading2: words.heading2,
          slashSearch: words.slashSearch,
        };
      },
      label: untracked(this.uiLabel),
      headingLevel: untracked(this.uiHeadingLevel),
      editable: !untracked(this.uiDisabled),
      onChange: () => this.answer(),
      onState: (state) => this.state.set(state),
      onFocus: (focused) => this.focused.set(focused),
      imageSource: (imageId) =>
        untracked(this.uiImageSource)?.(imageId) ?? null,
      onFiles: (files) => void this.takeFiles(files),
      onSlash: (slash) => this.takeSlash(slash),
      onSlashKey: (key) => this.slashKey(key),
    });
    this.ready.set(true);
  }

  /** The editor's words changed: they are written as Markdown and handed out. */
  private answer(): void {
    if (this.engine === null) return;
    const markdown = RichTextSystem.write(this.engine.blocks());
    if (markdown === this.answered) return;
    this.answered = markdown;
    this.count.set(markdown.length);
    this.uiMarkdownChange.emit(markdown);
  }

  protected lit(tool: Tool): boolean {
    return tool.on !== null && this.state()[tool.on] === true;
  }

  protected canRun(tool: Tool): boolean {
    if (!this.ready()) return false;
    if (tool.command === UiRichCommand.Undo) return this.state().canUndo;
    if (tool.command === UiRichCommand.Redo) return this.state().canRedo;
    return true;
  }

  protected run(command: UiRichCommand): void {
    this.engine?.run(command);
  }

  /** A press on the field around the text puts the caret in the text. */
  protected focusFromSurface(event: Event): void {
    if (event.target === this.surface().nativeElement) this.engine?.focus();
  }

  protected toggleLink(): void {
    if (this.linkOpen()) {
      this.closeLink();
      return;
    }
    this.openLink();
  }

  protected openLink(): void {
    this.linkDraft.set(this.state().link ?? '');
    this.linkRefused.set(false);
    this.linkOpen.set(true);
    afterNextRender(() => this.linkField()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected typeLink(event: Event): void {
    this.linkDraft.set((event.target as HTMLInputElement).value);
    this.linkRefused.set(false);
  }

  protected applyLink(event: Event): void {
    event.preventDefault();
    const href = RichTextSystem.linkHref(this.linkDraft());
    if (href === null) {
      this.linkRefused.set(true);
      return;
    }
    this.engine?.setLink(href);
    this.linkOpen.set(false);
  }

  protected removeLink(): void {
    this.engine?.setLink(null);
    this.linkOpen.set(false);
  }

  protected pickFiles(event: Event): void {
    const picker = event.target as HTMLInputElement;
    const files = Array.from(picker.files ?? []);
    // The same file picked again must be a new choice.
    picker.value = '';
    void this.takeFiles(files);
  }

  /** Each picture goes up in turn and lands where the caret is. */
  private async takeFiles(files: readonly File[]): Promise<void> {
    const upload = this.uiImageUpload();
    if (upload === null || this.uiDisabled()) return;
    this.imageRefusal.set(null);
    for (const file of files) {
      this.uploading.update((count) => count + 1);
      const answer = await upload(file);
      this.uploading.update((count) => count - 1);
      if (this.destroyed) return;
      if (answer.imageId !== null) {
        this.engine?.insertImage(answer.imageId);
      } else {
        this.imageRefusal.set(answer.refusal);
      }
    }
  }

  protected typeImageAlt(event: Event): void {
    this.engine?.setImageAlt((event.target as HTMLInputElement).value);
  }

  protected removeImage(): void {
    this.engine?.removeImage();
  }

  protected closeLink(): void {
    this.linkOpen.set(false);
    this.engine?.focus();
  }

  /** Opens the picture picker — still inside the press or the key, so the browser lets it. */
  protected choosePictures(): void {
    this.filePicker()?.nativeElement.click();
  }

  /** A pointer pressed in the text: the tools wait until it lets go. */
  protected startSelecting(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button === 0) {
      this.selecting.set(true);
    }
  }

  /** The focus left: for somewhere outside the editor, the tools go and the address row with them. */
  protected leaveFocus(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && this.host.nativeElement.contains(next)) return;
    this.focusWithin.set(false);
    this.linkOpen.set(false);
  }

  /** Esc inside the tools: the address row closes, and the caret goes back to the text. */
  protected leaveTools(): void {
    if (this.linkOpen()) {
      this.closeLink();
    } else {
      this.engine?.focus();
    }
  }

  /** ⌘K or Ctrl+K in the text opens the address row (Notion's). */
  protected shortcut(event: KeyboardEvent): void {
    if (
      event.key.toLowerCase() !== 'k' ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    if (!this.ready() || this.uiDisabled() || this.linkOpen()) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!this.surface().nativeElement.contains(target)) return;
    event.preventDefault();
    this.openLink();
  }

  /**
   * The «/» menu opened, its words changed, or it closed. Words that find
   * nothing and go on past a space — or a space straight after the `/` —
   * are no command: the menu closes and leaves them as text.
   */
  private takeSlash(slash: UiRichSlash | null): void {
    if (slash === null) {
      this.slashOpen.set(false);
      return;
    }
    const found = slashMatches(untracked(this.slashOffered), slash.query);
    if (slashCloses(slash.query, found.length)) {
      this.engine?.slashDismiss();
      return;
    }
    this.slashQuery.set(slash.query);
    this.slashActive.set(0);
    this.slashOpen.set(true);
  }

  /** A key pressed while the menu is up: `true` when the menu took it. */
  private slashKey(key: UiRichSlashKey): boolean {
    if (key === UiRichSlashKey.Close) {
      this.engine?.slashDismiss();
      return true;
    }
    const options = untracked(this.slashOptions);
    // Nothing matches: the keys are the text's again.
    if (options.length === 0) return false;
    // The rows found, then the row that closes the menu.
    const last = options.length;
    const active = Math.min(untracked(this.slashActive), last);
    switch (key) {
      case UiRichSlashKey.Next:
        this.slashActive.set(active === last ? 0 : active + 1);
        break;
      case UiRichSlashKey.Previous:
        this.slashActive.set(active === 0 ? last : active - 1);
        break;
      case UiRichSlashKey.First:
        this.slashActive.set(0);
        break;
      case UiRichSlashKey.Last:
        this.slashActive.set(last);
        break;
      case UiRichSlashKey.Pick: {
        const option = options.at(active);
        if (option === undefined) {
          this.dismissSlash();
        } else {
          this.pickSlash(option);
        }
        return true;
      }
    }
    // A long list scrolls inside the menu: the row in hand stays in view.
    const id =
      options.at(untracked(this.slashActive))?.optionId ?? this.slashCloseId;
    afterNextRender(
      () => {
        const row = id === undefined ? null : document.getElementById(id);
        if (typeof row?.scrollIntoView === 'function') {
          row.scrollIntoView({ block: 'nearest' });
        }
      },
      { injector: this.injector },
    );
    return true;
  }

  /**
   * The pointer moved over a row: it is the one in hand. A move that went
   * nowhere — what a browser sends when the menu appears under a resting
   * pointer — leaves the keys' choice alone.
   */
  protected pointSlash(index: number, event: PointerEvent): void {
    if (
      event.pointerType === 'mouse' &&
      event.movementX === 0 &&
      event.movementY === 0
    ) {
      return;
    }
    this.slashActive.set(index);
  }

  /** A row picked: the `/` and its words go, and the block is made — or the link row or the picker opens. */
  protected pickSlash(option: SlashOption): void {
    switch (option.does) {
      case SlashOpens.Link:
        this.engine?.slashPick(null);
        this.openLink();
        return;
      case SlashOpens.Image:
        this.engine?.slashPick(null);
        this.choosePictures();
        return;
      default:
        this.engine?.slashPick(option.does);
    }
  }

  /** A press outside the menu: it closes, and leaves what was typed. */
  protected dismissSlash(): void {
    this.engine?.slashDismiss();
  }
}
