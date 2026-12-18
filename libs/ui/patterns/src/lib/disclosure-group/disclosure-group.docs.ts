import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/disclosure-group',
  title: 'Disclosure group',
  elements: ['ui-disclosure-group'],
  overview:
    'The group is a list row that unfolds what it holds under itself. Its label is `uiLabel`; a glyph written `uiLeading` and a value written `uiTrailing` land in the row’s own slots, and the row ends in the unfold chevron, which turns up while the group is open. In a list the content opens inside the row’s segment, so the segment grows out of the row and folds back into it. `uiExpanded` is two-way: the group flips it on a press, and a caller may open or shut it.',
  practices: [
    {
      rule: 'Say in the trailing slot what the folded content comes to.',
      reason:
        'Shut, the row is all a reader sees: «2 discounts» or «None» tells them whether there is anything to unfold before they press.',
    },
    {
      rule: 'Use it for content that belongs to the row, not for a page of its own.',
      reason:
        'A row that opens a page is a router-link list row, which draws the push chevron; a disclosure group keeps the reader where they are and shows the detail in place.',
    },
    {
      rule: 'Disable it when there is nothing to unfold, and keep it.',
      reason:
        'A group that disappears when it is empty moves every row under it; a disabled one with «None» changes its words and moves nothing.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A group in a list, between two plain rows: a glyph, the label and the value it comes to, then the chevron. Press it and the content unfolds inside the same segment; press it again and it folds back.',
    },
    {
      id: 'a-label-of-its-own',
      title: 'A label of its own',
      about:
        'Matches `DisclosureGroup(isExpanded:content:label:)`: content written `uiDisclosureLabel` stands in the row’s label in place of `uiLabel`, here the name over a line that says what it is. A label that stacks lines wants `uiAlignment="leading"` (the list row’s own input): the row pads its lines as a stacked row does, and the value and the chevron stay centred on it. A value shown only while folded is the caller’s, and steps aside through the caller’s own class bound to `uiExpanded`.',
    },
    {
      id: 'rows-inside',
      title: 'Rows inside',
      about:
        'Matches a `DisclosureGroup` whose content is rows, in a `Form`: `ui-list-row` rows in the group unfold as further segments of the same run, under the label row and parted by the list’s seam, their words one step in so they read as the label’s. A field in them stands as it does in every row. The group finds the rows itself; content that is not rows unfolds inside the label’s segment.',
    },
    {
      id: 'states',
      title: 'States',
      about:
        'Open from the start (`uiExpanded`), disabled with nothing to unfold (`uiDisabled`), and outside a list, where it paints no segment and the row stands plain over its content.',
    },
  ],
  keyboard: {
    about:
      'The label row is a native button, so it answers the keys a button does. A shut group’s content is inert: Tab passes it by until the group is open.',
    keys: [
      {
        keys: ['Return', 'Space'],
        does: 'Open the group, or shut it when it is open.',
      },
      {
        keys: ['Tab'],
        does: 'Move into the open content, or past a shut group to what follows.',
      },
    ],
  },
};
