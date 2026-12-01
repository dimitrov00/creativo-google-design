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
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import { UiMenu, UiMenuItem } from '@creativo/ui/patterns';
import { UiButton } from '../button/button';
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
} from './rich-text-editor.model';
import { slashCloses, slashMatches } from './rich-text-slash';

/** The picture types a description takes — what the file picker offers. */
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

/** The words the editor prints and reads out — the host's, in its language. */
export type UiRichTextEditorWords = {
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
  /** The «/» menu's accessible name: «Вмъкни». */
  readonly slashMenu: string;
  /** Said in the «/» menu when the words typed after the `/` find nothing: «Няма съвпадения.» */
  readonly slashEmpty: string;
};

/** One toolbar button: what it asks, what it shows, and when it is on. */
type Tool = {
  readonly command: UiRichCommand;
  readonly icon: UiIconName;
  readonly label: keyof UiRichTextEditorWords;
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

/** One row of the «/» menu: what it does, how it looks, what it is found by. */
type SlashRow = {
  /** Names the row in ids and test ids: `rich-slash-<id>`. */
  readonly id: string;
  readonly does: UiRichCommand | SlashOpens;
  readonly icon: UiIconName;
  readonly word: keyof UiRichTextEditorWords;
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

/** The «/» menu, in the toolbar's order: the blocks, then the link and the picture. */
const SLASH_ROWS: readonly SlashRow[] = [
  {
    id: 'paragraph',
    does: UiRichCommand.Paragraph,
    icon: 'richText.paragraph',
    word: 'paragraph',
    markdown: null,
    aliases: ['p'],
  },
  {
    id: 'heading1',
    does: UiRichCommand.Heading1,
    icon: 'richText.heading1',
    word: 'heading1',
    markdown: '#',
    aliases: ['h1', '#'],
  },
  {
    id: 'heading2',
    does: UiRichCommand.Heading2,
    icon: 'richText.heading2',
    word: 'heading2',
    markdown: '##',
    aliases: ['h2', '##'],
  },
  {
    id: 'bullet-list',
    does: UiRichCommand.BulletList,
    icon: 'richText.bulletList',
    word: 'bulletList',
    markdown: '-',
    aliases: ['ul', '-', '*'],
  },
  {
    id: 'ordered-list',
    does: UiRichCommand.OrderedList,
    icon: 'richText.orderedList',
    word: 'orderedList',
    markdown: '1.',
    aliases: ['ol', '1.'],
  },
  {
    id: 'quote',
    does: UiRichCommand.Quote,
    icon: 'richText.quote',
    word: 'quote',
    markdown: '>',
    aliases: ['>'],
  },
  {
    id: 'link',
    does: SlashOpens.Link,
    icon: 'richText.link',
    word: 'link',
    markdown: null,
    aliases: ['url'],
  },
  {
    id: 'image',
    does: SlashOpens.Image,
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
 * The rich text editor — where staff write a description: headings, bold
 * and italic, bulleted and numbered lists, quotes, links and pictures, set with a
 * toolbar and shown as the page will show them (the editing surface wears
 * `ui-rich-text`'s own type). It reads and answers MARKDOWN — the subset
 * `RichTextSystem` parses — so what is typed is what is stored.
 *
 * The toolbar stays in view while a long text scrolls under it; a button
 * is lit while the caret is in what it sets. The link button opens an
 * address row: a web address, an e-mail, a phone number or a site path is
 * taken, anything else is said to be no address. Typing Markdown works too
 * (`# `, `- `, `1. `, `> `, `**bold**`). A paste from outside comes in as
 * plain text; what was copied inside the editor keeps its formatting.
 *
 * The «/» menu (Notion's, Craft's, Linear's): a `/` typed at the start of
 * a line or after a space opens a menu at the caret that lists what the
 * editor makes — text, heading, subheading, the two lists, quote, link
 * and, with `uiImageUpload`, picture — each with the Markdown that makes
 * it at its end. Typing on filters it (by its words, or by that Markdown:
 * `/#`, `/-`, `/h2`); ↑ ↓ Home End move, Return or Tab picks, Esc closes
 * and leaves what was typed. A pick takes the `/` and the words out and
 * makes the block. A space straight after the `/`, or once nothing
 * matches, closes it; it never opens inside a word or an address, from a
 * paste, over a selection or in a locked editor. The text stays focused
 * throughout: it is a combobox over a listbox (`ui-menu`'s `listbox`
 * role, hung from the caret).
 *
 * Pictures: with `uiImageUpload` the toolbar has a picture button, and a
 * picture file pasted or dropped in is taken too. The host uploads the
 * file and answers the id the text names it by; `uiImageSource` turns an
 * id into its address. A selected picture shows a row for its description
 * (its alternative text) and a button that takes it out.
 *
 * The editor library (Tiptap) is fetched when the element is first drawn,
 * never with the page that hosts it. Until it answers the surface is an
 * empty field of the same size.
 *
 * Markup contract:
 * ```html
 * <ui-rich-text-editor
 *   [uiMarkdown]="body()"
 *   [uiWords]="words"
 *   uiLabel="Описание"
 *   uiPlaceholder="Разкажи за ролята…"
 *   (uiMarkdownChange)="body.set($event)"
 * />
 * ```
 *
 * @uiPurpose The editor a description is written in: headings, lists,
 *   quotes, links and pictures from a toolbar or a «/» menu, read and
 *   answered as Markdown.
 * @uiSwiftUI `TextEditor` over an `AttributedString`, with a formatting toolbar
 * @uiAliases rich text editor, wysiwyg, markdown editor, text editor,
 *   formatting toolbar, content editor, tiptap, prosemirror, slash command,
 *   slash menu, command menu, insert block menu
 * @uiNotThis A few plain lines are `textarea[uiTextField]`; a description
 *   only shown is `ui-rich-text`.
 */
@Component({
  selector: 'ui-rich-text-editor',
  imports: [UiButton, UiIcon, UiMenu, UiMenuItem, UiTextField],
  template: `
    <div class="ui-rich-text-editor__head">
      <div
        class="ui-rich-text-editor__bar"
        role="toolbar"
        [attr.aria-label]="uiWords().toolbar"
      >
        <div class="ui-rich-text-editor__tools">
          @for (group of groups; track $index) {
            <div class="ui-rich-text-editor__group">
              @for (tool of group; track tool.id) {
                <button
                  type="button"
                  uiButton
                  uiButtonStyle="plain"
                  uiControlSize="small"
                  uiButtonBorderShape="roundedRectangle"
                  [uiIconOnly]="true"
                  [uiSelected]="lit(tool)"
                  [disabled]="!ready() || uiDisabled()"
                  [attr.aria-label]="uiWords()[tool.label]"
                  [attr.title]="uiWords()[tool.label]"
                  [attr.data-testid]="'rich-tool-' + tool.id"
                  (mousedown)="$event.preventDefault()"
                  (click)="run(tool.command)"
                >
                  <ui-icon [uiName]="tool.icon" aria-hidden="true" />
                </button>
              }
            </div>
          }
          <div class="ui-rich-text-editor__group">
            <button
              type="button"
              uiButton
              uiButtonStyle="plain"
              uiControlSize="small"
              uiButtonBorderShape="roundedRectangle"
              [uiIconOnly]="true"
              [uiSelected]="linkOpen() || state().link !== null"
              [disabled]="!ready() || uiDisabled()"
              [attr.aria-label]="uiWords().link"
              [attr.title]="uiWords().link"
              [attr.aria-expanded]="linkOpen()"
              data-testid="rich-tool-link"
              (mousedown)="$event.preventDefault()"
              (click)="toggleLink()"
            >
              <ui-icon uiName="richText.link" aria-hidden="true" />
            </button>
            @if (uiImageUpload() !== null) {
              <button
                type="button"
                uiButton
                uiButtonStyle="plain"
                uiControlSize="small"
                uiButtonBorderShape="roundedRectangle"
                [uiIconOnly]="true"
                [uiLoading]="uploading() > 0"
                [disabled]="!ready() || uiDisabled()"
                [attr.aria-label]="uiWords().image"
                [attr.title]="uiWords().image"
                data-testid="rich-tool-image"
                (mousedown)="$event.preventDefault()"
                (click)="filePicker.click()"
              >
                <ui-icon uiName="richText.image" aria-hidden="true" />
              </button>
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
          </div>
        </div>
        <div class="ui-rich-text-editor__group ui-rich-text-editor__history">
          @for (tool of history; track tool.id) {
            <button
              type="button"
              uiButton
              uiButtonStyle="plain"
              uiControlSize="small"
              uiButtonBorderShape="roundedRectangle"
              [uiIconOnly]="true"
              [disabled]="!canRun(tool) || uiDisabled()"
              [attr.aria-label]="uiWords()[tool.label]"
              [attr.title]="uiWords()[tool.label]"
              [attr.data-testid]="'rich-tool-' + tool.id"
              (mousedown)="$event.preventDefault()"
              (click)="run(tool.command)"
            >
              <ui-icon [uiName]="tool.icon" aria-hidden="true" />
            </button>
          }
        </div>
      </div>
      @if (linkOpen()) {
        <form
          class="ui-rich-text-editor__link"
          novalidate
          data-testid="rich-link"
          (submit)="applyLink($event)"
          (keydown.escape)="closeLink()"
        >
          <input
            #linkField
            uiTextField
            uiControlSize="small"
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
              [uiIconOnly]="true"
              [attr.aria-label]="uiWords().linkRemove"
              [attr.title]="uiWords().linkRemove"
              data-testid="rich-link-remove"
              (click)="removeLink()"
            >
              <ui-icon uiName="richText.unlink" aria-hidden="true" />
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
            <p class="ui-rich-text-editor__refusal" role="alert">
              {{ uiWords().linkInvalid }}
            </p>
          }
        </form>
      }
      @if (state().imageAlt !== null && !linkOpen()) {
        <div class="ui-rich-text-editor__link" data-testid="rich-image">
          <input
            uiTextField
            uiControlSize="small"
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
            [uiIconOnly]="true"
            [attr.aria-label]="uiWords().imageRemove"
            [attr.title]="uiWords().imageRemove"
            data-testid="rich-image-remove"
            (click)="removeImage()"
          >
            <ui-icon uiName="richText.imageRemove" aria-hidden="true" />
          </button>
        </div>
      }
      @if (imageRefusal(); as refusal) {
        <p
          class="ui-rich-text-editor__refusal ui-rich-text-editor__refusal--bar"
          role="alert"
          data-testid="rich-image-refusal"
        >
          {{ refusal }}
        </p>
      }
    </div>
    <div
      #surface
      class="ui-rich-text-editor__surface"
      data-testid="rich-surface"
    ></div>
    <!-- THE «/» MENU: a listbox hung from the \`/\`, the text keeping the
         focus. It keeps the rows it showed while it fades out. -->
    <ui-menu
      #slashMenu
      class="ui-rich-text-editor__slash"
      uiRole="listbox"
      [uiPresented]="slashOpen()"
      [uiAnchor]="slashAnchor"
      [uiLabel]="uiWords().slashMenu"
      data-testid="rich-slash"
      (uiDismissed)="dismissSlash()"
    >
      @for (option of slashOptions(); track option.id; let index = $index) {
        <button
          uiMenuItem
          type="button"
          [id]="option.optionId"
          [uiSelected]="index === slashActive()"
          [attr.data-testid]="'rich-slash-' + option.id"
          (pointermove)="pointSlash(index, $event)"
          (pointerdown)="slashActive.set(index)"
          (click)="pickSlash(option)"
        >
          <ui-icon [uiName]="option.icon" aria-hidden="true" />
          <span class="ui-rich-text-editor__slash-label">{{
            option.label
          }}</span>
          @if (option.markdown !== null) {
            <span
              class="ui-rich-text-editor__slash-markdown"
              aria-hidden="true"
              >{{ option.markdown }}</span
            >
          }
        </button>
      } @empty {
        <p
          class="ui-rich-text-editor__slash-empty"
          role="presentation"
          data-testid="rich-slash-empty"
        >
          {{ uiWords().slashEmpty }}
        </p>
      }
    </ui-menu>
    <div class="ui-rich-text-editor__foot">
      <span
        class="ui-rich-text-editor__count"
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
    './rich-text-editor.css',
  ],
  host: {
    class: 'ui-rich-text-editor',
    tabindex: '-1',
    '[attr.data-ready]': "ready() ? '' : null",
    '[attr.data-focused]': "focused() ? '' : null",
    '[attr.data-invalid]': "uiInvalid() || over() ? '' : null",
    '[attr.data-disabled]': "uiDisabled() ? '' : null",
    '(focus)': 'focus()',
    '(click)': 'focusFromSurface($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: the editor draws its own elements inside the surface, and
  // bare `.ui-*` selectors are the system's styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
})
export class UiRichTextEditor {
  /** The description, as the Markdown subset `RichTextSystem` reads. */
  readonly uiMarkdown = input('');
  /** The words the toolbar and the address row print and read out. */
  readonly uiWords = input.required<UiRichTextEditorWords>();
  /** The editing surface's accessible name. */
  readonly uiLabel = input.required<string>();
  /** Shown while nothing is typed. */
  readonly uiPlaceholder = input('');
  /** The heading level the body's first level takes (as `ui-rich-text`). */
  readonly uiHeadingLevel = input(2);
  /** The most characters the Markdown may hold; the counter says how many are used. */
  readonly uiMaxChars = input<number>(RichText.BODY_MAX_CHARS);
  /** Marks the field as owing something. */
  readonly uiInvalid = input(false);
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

  private readonly surface =
    viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly linkField = viewChild('linkField', {
    read: ElementRef<HTMLInputElement>,
  });
  private readonly filePicker =
    viewChild<ElementRef<HTMLInputElement>>('filePicker');
  private readonly slashMenu = viewChild<UiMenu>('slashMenu');
  /** This editor's own prefix for the ids a reader is pointed to. */
  private readonly idPrefix = `ui-rich-text-editor-${nextEditorId++}`;
  private readonly injector = inject(Injector);
  private engine: UiRichEngine | null = null;
  /** What the editor last answered — handed back in, it is not a new text. */
  private answered: string | null = null;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.engine?.destroy();
      this.engine = null;
    });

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

    // The text names the menu's list and the row in hand, for a reader.
    effect(() => {
      const open = this.slashOpen();
      const option = this.slashOptions().at(this.slashActive()) ?? null;
      const listbox = this.slashMenu()?.surfaceId ?? null;
      untracked(() =>
        this.engine?.describeSlash(
          open && listbox !== null
            ? { listbox, option: option?.optionId ?? null }
            : null,
        ),
      );
    });
  }

  /** Puts the caret in the text. */
  focus(): void {
    this.engine?.focus();
  }

  private async mount(): Promise<void> {
    const { createRichTextEngine } = await import('./rich-text-editor.engine');
    if (this.destroyed) return;
    const markdown = untracked(this.uiMarkdown);
    this.answered = markdown;
    this.engine = createRichTextEngine({
      element: this.surface().nativeElement,
      blocks: RichTextSystem.parse(markdown),
      placeholder: untracked(this.uiPlaceholder),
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

  private openLink(): void {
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
    const last = options.length - 1;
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
        if (option !== undefined) this.pickSlash(option);
        return true;
      }
    }
    // A long list scrolls inside the menu: the row in hand stays in view.
    const id = options.at(untracked(this.slashActive))?.optionId;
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
        // Still inside the press or the key: the browser lets it open.
        this.filePicker()?.nativeElement.click();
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
