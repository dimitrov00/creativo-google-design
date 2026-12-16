import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/label',
  title: 'Label',
  elements: ['ui-label'],
  overview:
    'A title and the glyph that goes with it, as one thing (≙ `Label`). It decides which of the two it shows from where it stands: in a bar the glyph alone, in an alert the title alone, everywhere else both. The title is always there for a reader, so a button whose label shows its glyph alone keeps its name without an `aria-label`.',
  practices: [
    {
      rule: 'Give every glyph a title.',
      reason:
        'The title is the control’s name. Where the label shows its glyph alone the title is hidden from the eye and kept for a reader, so an icon-only button needs no `aria-label` and never loses its name.',
    },
    {
      rule: 'Let the place choose what shows.',
      reason:
        'A bar shows the glyph alone and an alert the title alone, by themselves. Ask with `uiLabelStyle` only where the place would show both and the room says otherwise: a glyph button in a floating bar, a list row or plain content.',
    },
    {
      rule: 'Name the glyph by its intent.',
      reason:
        '`uiIcon` takes a key of the icon vocabulary, the same as `ui-icon`. A glyph that needs more than a key, a size of its own or a face, is projected with `uiLabelIcon`.',
    },
    {
      rule: 'Keep it in its button.',
      reason:
        'The label is the button’s content, as in SwiftUI. The button reads it: when the label shows its glyph alone, the button draws the square glyph box.',
    },
  ],
  doDont: {
    do: 'Name an icon-only button with its label’s title.',
    doExample: 'do-title',
    dont: 'Leave the title out and name the button with an aria-label.',
    dontExample: 'dont-aria-label',
  },
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A glyph by its key and a title, as `Label("Запази час", systemImage:)`. In plain content it shows both.',
    },
    {
      id: 'label-styles',
      title: 'Label styles',
      about:
        '`uiLabelStyle` matches `.labelStyle(_:)`: `titleAndIcon`, `iconOnly` and `titleOnly`. `automatic`, the default, asks the place. Set on an element around the labels, `[uiLabelStyle]` reaches every label inside, and a label’s own input wins over it.',
    },
    {
      id: 'in-a-button',
      title: 'In a button',
      about:
        'A button whose label shows its glyph alone draws the square glyph box at its size, and its title stays the button’s name. A glyph with a size of its own, or a face, is projected with `uiLabelIcon`.',
    },
    {
      id: 'first-line',
      title: 'A title that wraps',
      about:
        '`uiAlignment` is the alignment of the label style’s row (≙ `HStack(alignment:)` in a `LabelStyle`). `center`, the default, centres the glyph on the whole title. `firstTextBaseline` keeps it on the first line, at the seat a glyph takes in running text, and the lines after it hang under the title: an address in a sheet keeps its pin up top. The label says it; no place sets it.',
    },
  ],
  contexts: {
    example: 'in-context',
    about:
      'With no style written, a label takes the style its place gives it, as SwiftUI’s `.automatic` does: a bar (`ui-toolbar`, a sheet’s header) shows the glyph alone and keeps the title for a reader, an alert shows the title alone, and every other place both. `uiLabelStyle` on the label, or set around it, wins; a menu, an alert and the tab bar clear a style set above them. The table is the label’s own (`label.context.ts`).',
  },
};
