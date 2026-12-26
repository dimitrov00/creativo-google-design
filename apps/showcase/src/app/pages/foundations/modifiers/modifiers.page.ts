import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  type UiIconName,
  UiFontDirective,
  type UiFontStyle,
  type UiFontWeight,
  type UiForegroundStyle,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiMaterialDirective,
  type UiMaterialTier,
  UiMultilineTextAlignmentDirective,
  UiOverlayDirective,
  type UiOverlayStyle,
  UiPaddingDirective,
  type UiPaddingScale,
  UiRadiusDirective,
  type UiRadiusScale,
  UiRevealDirective,
  type UiRevealTransition,
  type UiTextAlignment,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiFlow,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import {
  UiInteractiveDirective,
  UiLinkDirective,
  UiReorderHandle,
  UiReorderList,
  type UiReorderMove,
} from '@creativo/ui/inputs';

import { placeOf } from '@creativo/showcase/catalog/navigation';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/**
 * A table's rows, in the order written, each key still typed as the
 * table's own. Every table below is a `Record` over one of the
 * directives' own value types, so a value a directive gains is a key the
 * table lacks: the page fails to compile until it shows it.
 */
function rowsOf<K extends string, V>(
  table: Readonly<Record<K, V>>,
): readonly (readonly [K, V])[] {
  return Object.entries(table) as [K, V][];
}

/** A value's name as a caption: `semibold` reads «Semibold». */
const titled = (name: string): string =>
  name.charAt(0).toUpperCase() + name.slice(1);

/** Every type role, largest first, with its name as a caption prints it. */
const FONTS: Readonly<Record<UiFontStyle, string>> = {
  display: 'Display',
  extraLargeTitle: 'Extra large title',
  largeTitle: 'Large title',
  title: 'Title',
  title2: 'Title 2',
  title3: 'Title 3',
  headline: 'Headline',
  body: 'Body',
  callout: 'Callout',
  subheadline: 'Subheadline',
  footnote: 'Footnote',
  caption: 'Caption',
  eyebrow: 'Eyebrow',
};

/** Every weight, with the figure `modifiers.css` writes for it. */
const WEIGHTS: Readonly<Record<UiFontWeight, number>> = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

/**
 * One ink style, shown the way the accent law lets it be worn: by words in
 * body type, by a glyph beside ink words (`icon`), or by a display figure
 * (`display`).
 */
interface InkSample {
  readonly words: string;
  readonly icon: UiIconName | null;
  readonly display: boolean;
}

const INKS: Readonly<Record<UiForegroundStyle, InkSample>> = {
  primary: { words: 'Haircut', icon: null, display: false },
  secondary: { words: 'Haircut', icon: null, display: false },
  tertiary: { words: 'Haircut', icon: 'service.placeholder', display: false },
  // The orange belongs to the glyph; the word beside it stays ink.
  accent: { words: 'Gold', icon: 'loyalty.tier', display: false },
  destructive: {
    words: 'That time is already taken.',
    icon: null,
    display: false,
  },
  success: { words: 'Confirmed', icon: null, display: false },
  // A state's glyph in the warning ink; its word keeps the primary ink.
  warning: { words: 'No-show', icon: 'visit.noShow', display: false },
  // Money taken off, as a display figure.
  promo: { words: '−20%', icon: null, display: true },
};

/** Every text alignment, with the logical `text-align` it writes. */
const ALIGNMENTS: Readonly<Record<UiTextAlignment, string>> = {
  leading: 'start',
  center: 'center',
  trailing: 'end',
};

/** Every padding step, with the spacing token behind it. */
const PADDINGS: Readonly<Record<UiPaddingScale, string>> = {
  none: '--sys-space-none',
  tight: '--sys-space-tight',
  compact: '--sys-space-compact',
  regular: '--sys-space-regular',
  comfortable: '--sys-space-comfortable',
  loose: '--sys-space-loose',
  spacious: '--sys-space-spacious',
};

/** Every radius, with the radius token behind it. */
const RADII: Readonly<Record<UiRadiusScale, string>> = {
  subtle: '--control-radius-subtle',
  regular: '--control-radius-regular',
  prominent: '--control-radius-prominent',
  hero: '--control-radius-hero',
  capsule: '--control-radius-capsule',
};

/** Every material tier, with the blur token behind it. */
const MATERIALS: Readonly<Record<UiMaterialTier, string>> = {
  thin: '--sys-material-thin-blur',
  regular: '--sys-material-regular-blur',
  thick: '--sys-material-thick-blur',
};

/** Every overlay style, with what it draws. */
const OVERLAYS: Readonly<Record<UiOverlayStyle, string>> = {
  plain: 'Bare layer',
  ring: 'Hairline ring',
  'scrim-media': 'Bottom scrim',
  vignette: 'Vignette',
};

/** Every entrance, with its name as a caption prints it. */
const REVEALS: Readonly<Record<UiRevealTransition, string>> = {
  'fade-up': 'Fade up',
  fade: 'Fade',
};

/** One row of the reorder sample. */
interface Course {
  readonly id: string;
  readonly title: string;
}

/** `list` with the item at `from` moved to `to`. */
function moved<T>(
  list: readonly T[],
  { from, to }: UiReorderMove,
): readonly T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return list;
  next.splice(to, 0, item);
  return next;
}

/**
 * The Modifiers page: the directives of `@creativo/ui/foundations`, each drawn
 * on plain elements. Their API tables are the page frame's, read from the
 * catalogue entry.
 */
@Component({
  selector: 'cr-modifiers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiFlow,
    UiFontDirective,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiLinkDirective,
    UiListGroup,
    UiListRow,
    UiMaterialDirective,
    UiMultilineTextAlignmentDirective,
    UiOverlayDirective,
    UiPaddingDirective,
    UiRadiusDirective,
    UiReorderHandle,
    UiReorderList,
    UiRevealDirective,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
  ],
  templateUrl: './modifiers.page.html',
  styleUrl: './modifiers.page.css',
  // The sample links lead to the product's own pages, which this site does
  // not have: a press on one is held here, so the sample stays the markup a
  // page would write.
  host: { '(click)': 'held($event)' },
})
export class ModifiersPage {
  /** The page's mark, drawn on the plate as every foundation page draws its own. */
  protected readonly mark =
    placeOf('/foundations/modifiers')?.entry.icon ?? null;

  protected readonly fonts = rowsOf(FONTS).map(([role, caption]) => ({
    role,
    caption,
  }));

  protected readonly weights = rowsOf(WEIGHTS).map(([name, figure]) => ({
    name,
    caption: `${titled(name)}, ${figure}`,
    code: `uiWeight="${name}"`,
  }));

  protected readonly inks = rowsOf(INKS).map(([style, sample]) => ({
    style,
    caption: titled(style),
    code: `uiForegroundStyle="${style}"`,
    ...sample,
  }));

  protected readonly alignments = rowsOf(ALIGNMENTS).map(([name, align]) => ({
    name,
    caption: titled(name),
    code: `uiMultilineTextAlignment="${name}" · text-align: ${align}`,
  }));

  protected readonly paddings = rowsOf(PADDINGS).map(([name, token]) => ({
    name,
    caption: titled(name),
    code: `uiPadding="${name}" · ${token}`,
  }));

  protected readonly radii = rowsOf(RADII).map(([name, token]) => ({
    name,
    caption: titled(name),
    code: `uiRadius="${name}" · ${token}`,
  }));

  protected readonly materials = rowsOf(MATERIALS).map(([name, token]) => ({
    name,
    caption: titled(name),
    code: `uiMaterial="${name}" · ${token}`,
  }));

  protected readonly overlays = rowsOf(OVERLAYS).map(([name, caption]) => ({
    name,
    caption,
    code: `uiOverlay="${name}"`,
  }));

  protected readonly reveals = rowsOf(REVEALS).map(([name, caption]) => ({
    name,
    caption,
    code: `uiReveal="${name}" uiRevealTrigger="mount"`,
  }));

  /** Each replay keys fresh elements, so the entrance plays again. */
  protected readonly revealRun = signal(0);

  /** How many times the inline «Edit» was pressed. */
  protected readonly edits = signal(0);

  /** The reorder sample: the page owns the order and the list reports moves. */
  protected readonly courses = signal<readonly Course[]>([
    { id: 'fundamentals', title: 'Barbering fundamentals' },
    { id: 'fade', title: 'Fade masterclass' },
    { id: 'beard', title: 'Beard and razor' },
  ]);
  /** `order = ['fundamentals', 'fade', 'beard']`: the ids, read as code. */
  protected readonly order = computed(
    () =>
      `order = [${this.courses()
        .map((course) => `'${course.id}'`)
        .join(', ')}]`,
  );

  /** The keys the reorder handle answers to (`reorder.directive.ts`). */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Move to the next handle. A handle is a button, so each one is a tab stop.',
    },
    {
      keys: ['↑'],
      does: 'On a handle, move its item one place up. Focus stays on the handle.',
    },
    {
      keys: ['↓'],
      does: 'On a handle, move its item one place down. Focus stays on the handle.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Press the handle. The press reaches the owner as a click, where it may open a menu of places.',
    },
  ];

  protected move(change: UiReorderMove): void {
    this.courses.update((list) => moved(list, change));
  }

  protected held(event: Event): void {
    const target = event.target;
    if (target instanceof Element && target.closest('a[data-link]') !== null) {
      event.preventDefault();
    }
  }
}
