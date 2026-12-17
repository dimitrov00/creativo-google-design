import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/line-limit',
  title: 'Line limit',
  elements: ['uiLineLimit'],
  abstract:
    'Lets one piece of text wrap to a set number of lines, then end in an ellipsis.',
  overview:
    '`uiLineLimit` sits on one piece of a caller’s own text. The text wraps up to that many lines, and the last one it shows ends in an ellipsis; a word longer than the line breaks inside itself rather than run out of the box. One line never wraps: it is cut at its tail, mid-word if it must. With no count it writes nothing, and the text wraps freely. `uiText` carries it.',
  practices: [
    {
      rule: 'Write it where the words matter more than the room.',
      reason:
        'A service name cut after one line can spend the row on «Безплатно оформяне на…». Two lines keep the words that tell one service from another, and the ellipsis still bounds the row.',
    },
    {
      rule: 'Leave a list row’s label to the row.',
      reason:
        'A row’s label is one ellipsizing line by its own recipe. The limit is for text the caller lays out itself.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'The same name in the same narrow column with a limit of one line, of two, and with none: one line ends early, two keep the words, none lets it wrap.',
    },
    {
      id: 'one-line-at-its-tail',
      title: 'One line, at its tail',
      about:
        'At one line the text never wraps and is cut where the box ends, mid-word if it must, as `.lineLimit(1)` cuts with the default `.truncationMode(.tail)`: «Мария Иванова-Пет…». Two lines or more wrap between words and end the last one in the ellipsis.',
    },
  ],
};
