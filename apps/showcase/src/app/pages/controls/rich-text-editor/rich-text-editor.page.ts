import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { RichText } from '@core/components';
import { ProgramImageId } from '@core/primitives';
import { RichTextSystem } from '@core/systems';
import { UiTextField } from '@creativo/ui/controls';
import {
  type UiRichEditorImageSource,
  type UiRichImageUpload,
  UiRichTextEditor,
} from '@creativo/ui/controls/rich-text-editor';
import { UiScrollColumn, UiStack } from '@creativo/ui/layout';
import { UiRichText } from '@creativo/ui/patterns';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { ScAnatomy, type ScAnatomyPart } from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { type ScKey, ScKeys } from '@showcase/shared/keys';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import {
  ANATOMY_BODY,
  type Bilingual,
  EDITOR_COPY,
  LINK_BODY,
  LONG_BODY,
  OVER_BODY,
  PICTURE_ADDRESS,
  PICTURE_BODY,
  PICTURE_ID,
  REFUSED_BODY,
  SHORT_LIMIT,
  SLASH_BODY,
  STATE_BODY,
  TOOLS_BODY,
  USAGE_BODY,
} from './rich-text-editor.samples';

/**
 * A picture file's size in whole pixels, read in the browser; `null` for a
 * file that is no picture the browser can read.
 */
async function pixelSizeOf(file: File): Promise<RichText.ImageSize | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { pixelWidth: bitmap.width, pixelHeight: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

@Component({
  selector: 'cr-rich-text-editor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScDoDont,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiRichText,
    UiRichTextEditor,
    UiScrollColumn,
    UiStack,
    UiTextField,
  ],
  templateUrl: './rich-text-editor.page.html',
  styleUrl: './rich-text-editor.page.css',
})
export class RichTextEditorPage {
  /**
   * The samples' language. What is typed in an editor is the reader's and
   * is never swapped, so the editors' words and bodies are said here.
   */
  private readonly samples = inject(SampleLanguage);

  /**
   * The element's pieces, found on the live element by selector. At rest
   * the editor is its text and its counter: the tools and the «/» menu come
   * only when there is something to act on, and have demos of their own.
   */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-rich-text-editor__surface',
      label: 'Text',
      note: 'Bare on the page it is written on, in the rich text’s own type: no frame, no fill, no standing toolbar. A press anywhere lands in it.',
      at: 0.2,
    },
    {
      target: '.ui-rich-text-editor__count',
      label: 'Counter',
      note: 'Characters of Markdown used, of the most the body may hold.',
      side: 'bottom',
    },
  ];

  /** The keys the editing surface answers to. */
  protected readonly keys: readonly ScKey[] = [
    { keys: ['⌘ B', 'Ctrl B'], does: 'Set the selected words bold, or back.' },
    {
      keys: ['⌘ K', 'Ctrl K'],
      does: 'Open the address row over the chosen words, or over the caret.',
    },
    {
      keys: ['⌘ I', 'Ctrl I'],
      does: 'Set the selected words italic, or back.',
    },
    {
      keys: ['⌘ ⌥ 1', 'Ctrl Alt 1'],
      does: 'Make the block a heading, or a paragraph again.',
    },
    {
      keys: ['⌘ ⌥ 2', 'Ctrl Alt 2'],
      does: 'Make the block a subheading, or a paragraph again.',
    },
    {
      keys: ['⌘ ⌥ 0', 'Ctrl Alt 0'],
      does: 'Make the block a plain paragraph.',
    },
    {
      keys: ['⌘ ⇧ 8', 'Ctrl Shift 8'],
      does: 'Start a bulleted list, or leave it.',
    },
    {
      keys: ['⌘ ⇧ 7', 'Ctrl Shift 7'],
      does: 'Start a numbered list, or leave it.',
    },
    { keys: ['⌘ ⇧ B', 'Ctrl Shift B'], does: 'Start a quote, or leave it.' },
    {
      keys: ['Return'],
      does: 'Begin a new paragraph. In a list, begin a new item; on an empty item, leave the list.',
    },
    {
      keys: ['Shift Return'],
      does: 'Break the line inside the paragraph or the quote.',
    },
    { keys: ['⌘ Z', 'Ctrl Z'], does: 'Undo the last change.' },
    { keys: ['⌘ ⇧ Z', 'Ctrl Y'], does: 'Redo it.' },
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Leave the text for the next or the previous control; with words chosen, the tools over them come next. While the / menu is open, Tab picks its row. The text is never a keyboard trap.',
    },
  ];

  /** The keys of the «/» menu, while it is open. */
  protected readonly slashKeys: readonly ScKey[] = [
    {
      keys: ['/'],
      does: 'At the start of a line or after a space: open the menu at the /.',
    },
    {
      keys: ['↓', '↑'],
      does: 'Light the next or the previous row, round through the row that closes the menu.',
    },
    {
      keys: ['Home', 'End'],
      does: 'Light the first row, or the row that closes the menu.',
    },
    {
      keys: ['Return', 'Tab'],
      does: 'Pick the row in hand: the / and the words go, and the block is made.',
    },
    {
      keys: ['Esc'],
      does: 'Close the menu and leave the / and the words as text.',
    },
    {
      keys: ['Space'],
      does: 'Straight after the /, or once nothing matches: close the menu, the words being no command.',
    },
  ];

  /** What typing a mark and a space does at the start of a line. */
  protected readonly typed: readonly ScKey[] = [
    { keys: ['#', 'Space'], does: 'A heading.' },
    { keys: ['##', 'Space'], does: 'A subheading.' },
    { keys: ['-', 'Space'], does: 'A bulleted list. An asterisk does it too.' },
    { keys: ['1.', 'Space'], does: 'A numbered list.' },
    { keys: ['>', 'Space'], does: 'A quote.' },
    { keys: ['**words**'], does: 'The words, bold.' },
    { keys: ['*words*', '_words_'], does: 'The words, italic.' },
  ];

  /** The address row's own keys. */
  protected readonly linkKeys: readonly ScKey[] = [
    {
      keys: ['Return'],
      does: 'Put the address on the selected words, or say that it is no address.',
    },
    {
      keys: ['Esc'],
      does: 'Close the row and put the caret back in the text. A sheet around the editor stays.',
    },
  ];

  /** The words every editor on the page is handed, in the samples' language. */
  protected readonly copy = computed(
    () => EDITOR_COPY[this.samples.language()],
  );

  protected readonly anatomyBody = computed(() => this.said(ANATOMY_BODY));

  /**
   * Usage: the description as the editor last answered it. A change of the
   * samples' language hands the editor that language's text.
   */
  protected readonly body = linkedSignal(() => this.said(USAGE_BODY));
  protected readonly bodyBlocks = computed(() =>
    RichTextSystem.parse(this.body()),
  );

  protected readonly linkBody = computed(() => this.said(LINK_BODY));
  protected readonly toolsBody = computed(() => this.said(TOOLS_BODY));
  protected readonly slashBody = computed(() => this.said(SLASH_BODY));
  protected readonly pictureBody = computed(() => this.said(PICTURE_BODY));
  protected readonly refusedBody = computed(() => this.said(REFUSED_BODY));
  protected readonly stateBody = computed(() => this.said(STATE_BODY));
  protected readonly overBody = computed(() => this.said(OVER_BODY));
  protected readonly longBody = computed(() => this.said(LONG_BODY));
  protected readonly shortLimit = SHORT_LIMIT;

  /** The pictures this page can address: the served one, then the picked ones. */
  private readonly pictures = signal<ReadonlyMap<string, string>>(
    new Map([[PICTURE_ID, PICTURE_ADDRESS]]),
  );
  protected readonly imageSource = computed<UiRichEditorImageSource>(() => {
    const pictures = this.pictures();
    return (imageId) => pictures.get(imageId) ?? null;
  });

  /**
   * A stand-in for the host's upload. The picked file never leaves the
   * browser: it is measured, given an id that ends in its size as a real
   * upload's does, and shown from memory.
   */
  protected readonly upload = async (
    file: File,
  ): Promise<UiRichImageUpload> => {
    const size = await pixelSizeOf(file);
    if (size === null) return this.refusal();
    const imageId = ProgramImageId.of(
      `picked-${this.pictures().size}_${size.pixelWidth}x${size.pixelHeight}`,
    );
    const address = URL.createObjectURL(file);
    this.held.push(address);
    this.pictures.update((pictures) => new Map(pictures).set(imageId, address));
    return { imageId, refusal: null };
  };

  /** An upload that never lands, and says so in the host's words. */
  protected readonly refuse = (): Promise<UiRichImageUpload> =>
    Promise.resolve(this.refusal());

  /** The addresses made for picked files, let go of with the page. */
  private readonly held: string[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const address of this.held) URL.revokeObjectURL(address);
    });
  }

  private refusal(): UiRichImageUpload {
    return { imageId: null, refusal: this.copy().imageFailed };
  }

  private said(body: Bilingual): string {
    return body[this.samples.language()];
  }
}
