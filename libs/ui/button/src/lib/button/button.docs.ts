import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/button',
  title: 'Button',
  elements: ['uiButton'],
  overview:
    'It renders on native `button[uiButton]` / `a[uiButton]` elements, so focus, keyboard and disabled semantics come for free.',
  anatomy: {
    example: 'anatomy',
    parts: [
      {
        target: 'ui-icon',
        label: 'Glyph',
        note: 'Optional. A ui-icon takes the label’s size and ink.',
      },
      {
        target: '.button__label',
        label: 'Label',
        note: 'A short verb phrase, centred in the button.',
      },
      {
        target: 'button',
        label: 'Container',
        note: 'The capsule: the fill, the tap target and the state layer.',
        below: true,
        at: 0.85,
      },
    ],
    heightOf: ['button'],
  },
  practices: [
    {
      rule: 'Let the button draw its own spinner.',
      reason:
        '`uiLoading` turns the button’s own ring in the label’s place, in the button’s ink and at the label’s width, and announces it through `aria-busy`. There is nothing to compose.',
    },
    {
      rule: 'Ask for a size, never a height.',
      reason:
        '`uiControlSize` is the 36 / 44 / 52 ladder every control shares.',
    },
    {
      rule: 'Leave the capsule alone.',
      reason:
        'Capsule is the default border shape; `roundedRectangle` is the one you ask for.',
    },
    {
      rule: 'Disable with the native attribute.',
      reason:
        'A `button[uiButton]` is a native button, so `disabled`, focus and the keyboard come with it.',
    },
  ],
  doDont: {
    do: 'Bind uiLoading and keep the label.',
    doExample: 'do-loading',
    dont: 'Compose a progress view into the label.',
    dontExample: 'dont-composed-spinner',
  },
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about: 'A native `button` or `a` wearing `uiButton`.',
    },
    {
      id: 'styles-and-sizes',
      title: 'Styles and sizes',
      about:
        'Every `uiButtonStyle` across the 36 / 44 / 52 ladder. The last row composes `uiRole="destructive"` exactly like `Button(role: .destructive)`. `glass` lives on the media canvas below.',
    },
    {
      id: 'glass-and-on-media',
      title: 'Glass and on media',
      about:
        '`uiButtonStyle="glass"` is iOS 26 Liquid Glass chrome over media. `uiBackdrop="media"`, on the button or anything around it, says a photograph is behind it: the prominent pill turns white-on-media. Glass also composes on a `uiMaterial` panel.',
      onMedia: true,
    },
    {
      id: 'states-and-shape',
      title: 'States and shape',
      about:
        '`uiLoading` turns the button’s own ring in the label’s place, in the button’s ink and at the label’s width, and announces it through `aria-busy`, so there is nothing to compose. Disabled is the native attribute. `uiButtonBorderShape` matches `.buttonBorderShape(_:)`: capsule is the default, so `roundedRectangle` is the one you ask for.',
    },
    {
      id: 'close-and-confirm',
      title: 'Close and confirm',
      about:
        'A `close` or `confirm` button with nothing inside draws its own label, as iOS 26’s `Button(role: .close)` and `Button(role: .confirm)` do: the ✕ or the ✓, named with the app’s word for it (`provideUiWords`, «Затвори» and «Готово» in the product). The place picks the label style, so a bar shows the glyph alone and content shows both. A caller who names the action, a `ui-label` with words and no glyph, keeps the name and takes the role’s glyph. `confirm` is the place’s primary action.',
    },
    {
      id: 'icon-only-and-full-width',
      title: 'Icon only and full width',
      about:
        'A button whose `ui-label` shows its glyph alone, `uiLabelStyle="iconOnly"` (≙ `.labelStyle(.iconOnly)`), is a square glyph box at the exact size tier, and the label’s title stays the button’s name; in a bar the label shows the glyph alone by itself. A button hugs its label, as SwiftUI’s do; `uiFrame uiFrameMaxWidth="infinity"` matches `.frame(maxWidth: .infinity)` and fills the row, the label centred. A sheet’s call to action needs neither: the bar gives it the large size.',
    },
    {
      id: 'a-face-in-a-bar',
      title: 'A face in a bar',
      about:
        '`uiSharedBackgroundVisibility="hidden"` matches a bar item’s `.sharedBackgroundVisibility(.hidden)`: an item whose content is its own surface, a signed-in face that is the button, draws none of the button’s chrome in any state — no fill, no edge, no frost, hovered, pressed or selected alike. The button keeps its box and target, its press and its focus ring. `automatic`, the default, draws the chrome its place asks for.',
    },
  ],
  contexts: {
    example: 'in-context',
    about:
      'With no style written, `uiButtonStyle` is `automatic`: the button takes the look its place gives it, as SwiftUI’s `.automatic` does. A top or bottom bar draws a gray chip, an action bar glass at the large size (≙ iOS 26’s `.buttonStyle(.glass)` on a bar that floats over content), a section header a small link, a list row a small chip, and plain content keeps the filled capsule. The action a place is for, marked `uiPrimaryAction` or `uiRole="confirm"`, takes the place’s primary look. A small button in a section header keeps its 44 target inside the column: an icon-only one grows it on the leading side only. An input written on the button, or a modifier set around it, wins; `uiBackdrop="media"` around it turns it white-on-media wherever it stands. The table is the button’s own (`button.context.ts`), with the knobs the context sheet sets there.',
  },
};
