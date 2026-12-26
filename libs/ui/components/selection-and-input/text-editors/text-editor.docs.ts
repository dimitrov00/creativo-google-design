import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/text-editor',
  title: 'Text editor',
  elements: ['ui-text-editor'],
  abstract:
    'Where staff write a description: headings, lists, quotes, links and pictures, kept as Markdown.',
  overview:
    'The editor takes Markdown in `uiMarkdown` and answers Markdown through `uiMarkdownChange`, the subset `RichTextSystem` reads, so the text is stored as it was typed and `ui-rich-text` later draws it the same way. The tools stand over the selected words, and a «/» at the start of a line or after a space opens a menu of blocks. The editor library is a chunk of its own, fetched when the first editor is drawn; until it answers, the surface is an empty page of the same size.',
  practices: [
    {
      rule: 'Store the Markdown it answers, untouched.',
      reason:
        'It is already the stored form: turning it into HTML or tidying it on the way breaks the promise that what was typed is what `ui-rich-text` draws.',
    },
    {
      rule: 'Name it with uiLabel, even under a visible heading.',
      reason:
        'The writing surface is an editable region no `<label>` can point at, so `uiLabel` is the only name a screen reader announces when the caret lands in it.',
    },
    {
      rule: 'Pass uiImageUpload only where a picture belongs.',
      reason:
        'Without it the editor offers no picture and refuses a picture file pasted or dropped in, so a field meant for words stays words.',
    },
    {
      rule: 'Import it from its own entry, never a barrel.',
      reason:
        'From `@creativo/ui/selection-and-input/text-editor`, only the screens that write a description load its toolbar, link row and styles; every other route stays without them.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A role’s description in the editor and, under it, the Markdown it answers as you type. Select words for the tools; type «/» on an empty line for the blocks.',
    },
    {
      id: 'pictures',
      title: 'Pictures',
      about:
        'With `uiImageUpload` the «/» menu offers a picture, and a picture file pasted or dropped in is taken too; `uiImageSource` turns the id the upload answered into an address. Here the upload stays in the browser.',
    },
    {
      id: 'states',
      title: 'States',
      about:
        '`uiInvalid` marks the field as owing something, and the counter at the foot turns once the Markdown passes `uiMaxChars`. `uiDisabled` locks the words and keeps them readable.',
    },
  ],
  keyboard: {
    about:
      'The text takes the keys a writer expects. While the «/» menu is open it takes the arrows, Return, Tab and Escape from the text; when nothing matches the words typed after the `/`, the keys are the text’s again.',
    keys: [
      {
        keys: ['/'],
        does: 'Open the menu of blocks; the words typed after it narrow the menu.',
      },
      {
        keys: ['↓', '↑'],
        does: 'Move to the next or the previous block in the menu, wrapping at the ends.',
      },
      {
        keys: ['Home', 'End'],
        does: 'Jump to the first or the last block in the menu.',
      },
      {
        keys: ['Return', 'Tab'],
        does: 'Put the chosen block in place of the typed command.',
      },
      {
        keys: ['Esc'],
        does: 'Close the menu and leave what was typed as text.',
      },
      {
        keys: ['⌘K', 'Ctrl K'],
        does: 'Open the link field for the selected words.',
      },
      {
        keys: ['⌘B', '⌘I'],
        does: 'Make the selected words bold or italic.',
      },
      { keys: ['⌘Z', '⇧⌘Z'], does: 'Undo or redo the last change.' },
    ],
  },
};
