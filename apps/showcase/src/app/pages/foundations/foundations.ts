import type { ScTokenPreview } from '@creativo/showcase/shared/token-table';

/** One rule of a foundation: the rule, then its reason (backticks are code). */
export interface FoundationPractice {
  readonly lead: string;
  readonly text: string;
}

/** One family of tokens, as a specification table. */
export interface FoundationTable {
  readonly title: string;
  readonly about: string;
  readonly group: string;
  readonly preview: ScTokenPreview;
  /** Keep only tokens whose name contains this. */
  readonly only?: string;
}

export interface Foundation {
  readonly id: string;
  readonly practices: readonly FoundationPractice[];
  readonly tables: readonly FoundationTable[];
}

/**
 * The Foundations pages, as data: each page's rules and the token families
 * it specifies. The rules restate `docs/styling-conventions.md` and
 * `docs/accessibility-conventions.md`, which stay the source: change a rule
 * there first. The values in the tables are never written here; they are
 * read from the token stylesheets (`pnpm showcase:tokens`).
 */
export const FOUNDATIONS: readonly Foundation[] = [
  {
    id: 'color',
    practices: [
      {
        lead: 'Use the semantic tokens, never a raw value.',
        text: 'Colour comes only from `--sys-color-*`, plus `currentColor`, `transparent` and `inherit`. Feature styles hold no hex, no `rgb()` and no `color-mix()` blend of their own.',
      },
      {
        lead: 'Keep one orange.',
        text: 'Everything seen as colour (a fill, a wash, a ring, a track, a dot, a disc, a glyph) is `--sys-color-accent`, the same value in both themes. There is no darker or lighter cut of it.',
      },
      {
        lead: 'Set words in ink.',
        text: 'Words are primary ink, or secondary where they are quiet. A small word is never tinted. When it has to feel orange it gets an orange thing: a glyph or a dot before it, a wash capsule behind it, an accent underline under a link.',
      },
      {
        lead: 'Let only a display figure be the accent.',
        text: 'A figure of 24px or more, or 18.66px at weight 700 or more, may itself be the accent: on a white or elevated surface in light, on any opaque surface in dark. Never on a grey segment, a fill or a wash.',
      },
      {
        lead: 'Paint a field with the translucent fill.',
        text: 'A field is `--sys-color-fill`, never an opaque surface colour, so it reads one step lifted on any ground.',
      },
    ],
    tables: [
      {
        title: 'Colours',
        about:
          'Every semantic colour, drawn as each theme resolves it. A value that reads `same` is not declared again by the dark theme.',
        group: 'color',
        preview: 'swatch',
      },
      {
        title: 'Alphas',
        about:
          'The strengths a tone is washed at. A tone wash is the tone at `--sys-alpha-tint`.',
        group: 'alpha',
        preview: 'value',
      },
      {
        title: 'Tone ink',
        about:
          'How much of its tone the word of a green, amber or red status capsule keeps on its wash; the rest is the primary ink. `-highlighted` is the share while a pressable surface around the capsule is hovered or pressed: less of the tone in dark, where the layer would take the word under 4.5:1, and the same in light.',
        group: 'tone',
        preview: 'value',
      },
      {
        title: 'State layers',
        about:
          'Hover and press are an overlay of `currentColor` at these strengths, on every pressable surface. `-hover-lifted` is the hover of a card that lifts: nothing in light, where the lift says it, and the shared hover in dark, where nothing lifts.',
        group: 'state',
        preview: 'value',
      },
    ],
  },
  {
    id: 'typography',
    practices: [
      {
        lead: 'Give text a role, and at most a modifier.',
        text: 'Text takes `uiText uiFont="title"`, then `uiWeight` and `uiForegroundStyle` only when the role’s own weight or ink is not the answer.',
      },
      {
        lead: 'Keep a role’s metrics in its token.',
        text: 'Family, weight, size and line height live only in the `--sys-font-*` tokens, and tracking in `--sys-tracking-*`. Fluid sizing lives inside a role’s token, never at the call site.',
      },
      {
        lead: 'Let every number line up.',
        text: 'Tabular figures are the default. A stylesheet that writes its own `font:` shorthand says `font-variant-numeric: tabular-nums` after it, because the shorthand resets it.',
      },
      {
        lead: 'Name roles as SwiftUI does.',
        text: 'Roles run from `caption` to `largeTitle`. Numbered names exist only where SwiftUI has them: `title2` and `title3`.',
      },
    ],
    tables: [
      {
        title: 'Text roles',
        about:
          'Each role as one `font` value: weight, size, line height and family.',
        group: 'font',
        preview: 'text',
      },
      {
        title: 'Tracking',
        about: 'The letter spacing the display roles and the small roles take.',
        group: 'tracking',
        preview: 'value',
      },
    ],
  },
  {
    id: 'layout',
    practices: [
      {
        lead: 'Take every gap from the spacing scale.',
        text: 'Spacing is `--sys-space-*`, named as SwiftUI names it (none, tight, compact, regular, comfortable, loose, spacious), never sm, md and lg or bare numbers. The scale follows the density.',
      },
      {
        lead: 'Design at three widths.',
        text: 'The breakpoints are 640, 760 and 1024 px. 640 is the app column (`--sys-container-content`), 760 is where a sheet stops being a phone’s bottom sheet, and 1024 opens the admin’s wide grid.',
      },
      {
        lead: 'Prefer a container query.',
        text: 'When a component answers to its container rather than the viewport, it asks its container.',
      },
      {
        lead: 'Stack page-level surfaces with the layer tokens.',
        text: 'The shell, header, banner, overlay, alert and popover tiers use `--sys-layer-*`. A single-digit `z-index` is for the inside of one component’s own stacking context, with `isolation: isolate`.',
      },
    ],
    tables: [
      {
        title: 'Spacing',
        about:
          'The spacing scale. The last column is what the browser resolves now: change the density in the bar and it follows.',
        group: 'space',
        preview: 'length',
      },
      {
        title: 'Density',
        about:
          'One multiplier under the whole spacing scale, set by `data-density` on the root.',
        group: 'density',
        preview: 'value',
      },
      {
        title: 'Container widths',
        about: 'The widths a column, a drawer, a sheet and an alert take.',
        group: 'container',
        preview: 'value',
      },
      {
        title: 'Layers',
        about: 'The order page-level surfaces stack in, lowest first.',
        group: 'layer',
        preview: 'value',
      },
    ],
  },
  {
    id: 'shape',
    practices: [
      {
        lead: 'Size controls on the 36 / 44 / 52 ladder.',
        text: 'A control is `--control-size-small`, `regular` or `large`, asked for with `uiControlSize`. 44 is the tap target.',
      },
      {
        lead: 'Use the capsule token for pills and circles.',
        text: 'A pill or a circle is `--control-radius-capsule`, never a raw `9999px`, and never `50%` on an element locked square.',
      },
      {
        lead: 'Draw marks with the stroke tokens.',
        text: 'A drawn mark is `--sys-stroke-mark` or `--sys-stroke-emphasis` wide.',
      },
      {
        lead: 'Separate with a divider.',
        text: 'A hairline between two pieces of content is `ui-divider` on `--sys-color-separator`, never a border.',
      },
    ],
    tables: [
      {
        title: 'Control sizes',
        about: 'The heights controls take, resolved at the current density.',
        group: 'size',
        preview: 'length',
      },
      {
        title: 'Corner radii',
        about: 'The corners a control, a card and a hero surface take.',
        group: 'radius',
        preview: 'corner',
      },
      {
        title: 'Corner shape',
        about:
          'The curve every ladder corner takes: a squircle where the browser draws one, round elsewhere.',
        group: 'corner',
        preview: 'value',
      },
      {
        title: 'Strokes',
        about: 'The weights of a drawn mark.',
        group: 'stroke',
        preview: 'length',
      },
    ],
  },
  {
    id: 'materials',
    practices: [
      {
        lead: 'Keep materials for chrome.',
        text: '`uiMaterial` is glass in three weights (thin, regular, thick). It is for sheets, toolbars and bars over media, never for a field or a card.',
      },
      {
        lead: 'Read a token’s use off its name.',
        text: 'A token name encodes its contract: `--sys-elevation-raised-drop` is only ever used inside `drop-shadow()`.',
      },
    ],
    tables: [
      {
        title: 'Materials',
        about:
          'How much each weight of glass blurs and saturates what is behind it.',
        group: 'material',
        preview: 'value',
      },
      {
        title: 'Elevation',
        about:
          'The shadows that lift a surface off the page. The two `interactive` tokens are an interactive card’s, at rest and lifted: none in the dark theme, where hover and press are a tint.',
        group: 'elevation',
        preview: 'shadow',
      },
    ],
  },
  {
    id: 'motion',
    practices: [
      {
        lead: 'Take durations and easings from the tokens.',
        text: 'Controls move at `instant` (150 ms), `regular` (200) or `deliberate` (300). `slow`, `slowest` and `cinematic` are only for marketing-scale reveals. A raw `ms` value or an inline `cubic-bezier()` has no place outside the token files.',
      },
      {
        lead: 'Use a spring for a part that moves.',
        text: 'A spring moves a part by `translate` or `transform`, never by a layout property. Colour and opacity keep the ease curves.',
      },
      {
        lead: 'Leave reduced motion to the system.',
        text: 'One global rule cuts every transition and animation to 1 ms when the person asks for less motion. A component adds a `prefers-reduced-motion` block only to bring back motion that carries meaning, marked `data-motion-essential`.',
      },
    ],
    tables: [
      {
        title: 'Durations',
        about: 'How long a change takes. Press Play to see each one.',
        group: 'motion',
        preview: 'motion',
        only: '-duration-',
      },
      {
        title: 'Easings',
        about: 'How a change is paced, each played over the same duration.',
        group: 'motion',
        preview: 'motion',
        only: '-ease-',
      },
      {
        title: 'Springs',
        about:
          'SwiftUI’s smooth and snappy springs, each a duration and a curve in one value.',
        group: 'motion',
        preview: 'motion',
        only: '-spring-',
      },
    ],
  },
  {
    id: 'icons',
    practices: [
      {
        lead: 'Name the intent, never the glyph.',
        text: 'A call site says `sheet.close` or `location.directions`, not `close` or `near_me`. Two intents may share a glyph today and part later by changing one line of the vocabulary.',
      },
      {
        lead: 'Add a key for a new intent.',
        text: 'A new intent gets its own key even when its glyph is already in the table. Sharing one key across unrelated intents is the coupling the registry exists to prevent.',
      },
      {
        lead: 'Draw every icon with ui-icon.',
        text: 'Icons are `ui-icon` over the registry, as inline SVG. No stylesheet summons an icon font.',
      },
    ],
    tables: [],
  },
  {
    id: 'accessibility',
    practices: [
      {
        lead: 'Style with data attributes, speak with ARIA.',
        text: 'A `data-*` attribute is a styling hook with no meaning to assistive technology. `aria-*` and the element’s own semantics carry everything a reader hears.',
      },
      {
        lead: 'Pair a styling hook with its ARIA attribute when it means something.',
        text: '`data-invalid` goes with `aria-invalid`, both driven by one signal. `ui-text-field` is the template to copy.',
      },
      {
        lead: 'Show focus on keyboard focus only.',
        text: 'Focus is always `:focus-visible`, never a bare `:focus`. The ring is `--sys-color-ring`: ink, not a hue.',
      },
      {
        lead: 'Name a control by the words it prints.',
        text: 'A pressable card, row or tile that prints words carries no `aria-label` over them: its words, in reading order, are its name.',
      },
      {
        lead: 'Keep words at 4.6:1 or better.',
        text: 'Words meet 4.5:1 with a margin. This is why small words stay in ink: the raw accent as small type is 3.04:1 on white.',
      },
      {
        lead: 'Tell a busy button from a disabled one.',
        text: 'A button at work keeps its label’s box, draws its ring, takes no pointer and says why with `aria-busy`. `aria-busy` alone does not block activation, so it is paired with a guard.',
      },
    ],
    tables: [
      {
        title: 'Focus',
        about: 'The one ring every control shares, and the glow a field takes.',
        group: 'focus',
        preview: 'length',
      },
    ],
  },
];
