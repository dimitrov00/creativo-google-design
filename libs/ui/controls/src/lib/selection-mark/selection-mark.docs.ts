import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/selection-mark',
  title: 'Selection mark',
  elements: ['ui-selection-mark'],
  overview:
    'The round mark Photos puts in a picture’s corner while you choose pictures (≙ `checkmark.circle.fill` over a chosen item, an empty `circle` over the rest). It is the one mark for every picture that can be chosen: a service card’s cover, a gallery’s tile. A white ring holds it over any photograph; inside it a light film at rest, the accent and a white check when chosen.',
  practices: [
    {
      rule: 'Put the state on the control, not the mark.',
      reason:
        'The picture is the face of a button, and the button says the state to a reader: `aria-pressed`, or `role="checkbox"` with `aria-checked`. The mark is decoration and hidden from assistive technology.',
    },
    {
      rule: 'Name the mark only when it says something new.',
      reason:
        'An unavailable picture’s mark says why it cannot be chosen, which its button does not: give it `uiLabel` («Не се комбинира») and it becomes an image with that name.',
    },
    {
      rule: 'Show the empty ring only where the press chooses.',
      reason:
        'An empty ring promises that a press picks the picture. Where a press opens the picture instead, draw the mark only once it is chosen or unavailable.',
    },
    {
      rule: 'Seat it, never restyle it.',
      reason:
        'A media card’s `uiOverlayTrailing` slot places it, or a class of the caller’s own sets its position in a tile’s corner. Its size, ring and inks are the mark’s, the same on every picture.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'Its three states in a media card’s corner. At rest, an empty white ring over a light film. `uiSelected`, the accent disc and its white check inside the ring. `uiUnavailable`, a dimmed ring over the scrim holding `nosign`, named with the reason; a chosen picture shows the check whatever else is true.',
    },
    {
      id: 'choosing',
      title: 'Choosing pictures',
      about:
        'Each tile is a button with `role="checkbox"`, named by what its picture shows and carrying the state in `aria-checked`, the picture its face and the mark in its corner. Press one: the fill and the check fade in together on the regular rung, and the press stays the tile’s own state layer.',
    },
  ],
};
