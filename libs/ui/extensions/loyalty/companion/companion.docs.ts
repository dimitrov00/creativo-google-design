import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/companion',
  title: 'Companion',
  elements: ['uiCompanion'],
  overview:
    '`button[uiCompanion]` is Pip: a small flat character who looks over the top edge of a panel and reacts when a person does. He is drawn in the accent with white marks and has one job, to point at the line in the panel below him. `ui-companion` is the same drawing without the button.',
  anatomy: {
    example: 'anatomy',
    parts: [
      {
        target: '.ui-companion__hair',
        label: 'Hair',
        note: 'The only part that changes between looks.',
        at: 0.3,
      },
      {
        target: '.ui-companion__face',
        label: 'Face',
        note: 'White marks. The eyes follow the pointer and the scroll.',
      },
      {
        target: '.ui-companion__hands',
        label: 'Hands',
        note: 'Over the edge, cut out of the panel by a ring in its colour.',
        below: true,
      },
    ],
  },
  practices: [
    {
      rule: 'Give him an edge to look over.',
      reason:
        'His host ends exactly at the panel’s top edge, so nothing stands between the two. Give the ledge, his one custom property, the panel’s colour and the ring round his hands disappears into it.',
    },
    {
      rule: 'Let the panel talk.',
      reason:
        'What he says is text in the panel, never a bubble drawn on him. The first line is the most useful one, because many people never tap.',
    },
    {
      rule: 'Name the button for the tap.',
      reason:
        'The drawing is hidden from assistive technology. Give `button[uiCompanion]` an `aria-label` that says what a tap brings, and announce the new line in a polite live region.',
    },
    {
      rule: 'Use one on a page.',
      reason:
        'He is the page’s one large orange object. A pass card or a reward moment beside him competes for the same place.',
    },
    {
      rule: 'Leave the motion to him.',
      reason:
        'He rises once, blinks twice and rests, all within five seconds. After that he moves only when the pointer, the scroll or a tap does, so there is nothing to pause. With reduced motion he stays still and still changes his face on a tap.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'Tap him for the next line. His eyes follow your pointer and glance along as the page scrolls.',
    },
    {
      id: 'looks',
      title: 'Looks',
      about:
        '`uiLook` says how far his grooming has come. The face stays the same, so he is always the same character. Tap him to try the next one.',
    },
    {
      id: 'in-a-list',
      title: 'In a list',
      about:
        '`uiThumbnail` draws a still bust with no hands, for the leading slot of a row. The row’s words name the look, so the drawing is hidden.',
    },
  ],
};
