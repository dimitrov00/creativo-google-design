import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/rich-text',
  title: 'Rich text',
  elements: ['ui-rich-text'],
  abstract:
    'A staff-written description, drawn: headings, paragraphs, lists, quotes, links and pictures in the system’s own type.',
  overview:
    '`ui-rich-text` draws the flat block list `RichTextSystem.parse` makes from the stored Markdown, with ordinary elements: it reads no HTML and decides nothing. A link to another site opens beside the page; a site path, a mail or a call does not. A picture is named by its id, and its frame holds its place from the start.',
  practices: [
    {
      rule: 'Parse the Markdown once, in a computed().',
      reason:
        'The element takes blocks, not text: a `computed()` over the stored Markdown parses it once per change, where a call in the template would parse it again on every check of the view.',
    },
    {
      rule: 'Set uiHeadingLevel from the title above it.',
      reason:
        'The body’s two heading levels sit one under the host’s own title, 2 under a page’s `h1` and 3 under a sheet’s `h2`, so the outline a screen reader walks stays whole.',
    },
    {
      rule: 'Name a picture by the id its upload answered.',
      reason:
        'The id carries the picture’s size, so its frame is the right shape before the file arrives and the words under it never jump.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A role’s description under the page’s title: headings, emphasis, both kinds of list, a quote and a link, all from one Markdown string.',
    },
    {
      id: 'pictures',
      title: 'Pictures',
      about:
        'The same picture with an address and with none yet: the frame keeps its shape either way, from the size the id carries.',
    },
  ],
};
