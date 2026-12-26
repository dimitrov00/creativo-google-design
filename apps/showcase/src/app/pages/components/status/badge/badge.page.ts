import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  BADGE_LOOKS,
  type UiBadgeSize,
  type UiBadgeTone,
  UiBadge,
} from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiMediaCard } from '@creativo/ui/content';
import {
  UiFlow,
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
  UiIcon,
  type UiIconName,
  type UiBadgeProminence,
  UiBackdropDirective,
} from '@creativo/ui/foundations';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScContextTable } from '@creativo/showcase/shared/context-table';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface BadgeSample {
  readonly tone: UiBadgeTone;
  readonly label: string;
}

@Component({
  selector: 'cr-badge-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    UiButton,
    UiCard,
    UiBackdropDirective,
    ScCaption,
    ScDoDont,
    UiIcon,
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiBadge,
    UiFlow,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './badge.page.html',
  styleUrl: './badge.page.css',
})
export class BadgePage {
  /** The «In context» table: the element's own, read as it resolves. */
  protected readonly looks = BADGE_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-badge__glyph',
      label: 'Glyph',
      note: 'Optional, from uiIcon.',
    },
    { target: '.badge__label', label: 'Label' },
    {
      target: '.ui-badge',
      label: 'Capsule',
      note: 'Static: it states a status and is never pressed.',
      side: 'bottom',
      at: 0.8,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-badge', axis: 'block' },
  ];

  /** Every uiTone, each with the kind of status copy it exists for. */
  protected readonly samples: BadgeSample[] = [
    { tone: 'neutral', label: 'Draft' },
    { tone: 'accent', label: 'New' },
    { tone: 'success', label: 'Confirmed' },
    { tone: 'warning', label: 'Pending' },
    { tone: 'destructive', label: 'Cancelled' },
  ];

  /** The prominence ladder, shown on a COUNT — the case the axis exists for. */
  protected readonly prominences: readonly {
    readonly prominence: UiBadgeProminence;
    readonly note: string;
  }[] = [
    {
      prominence: 'decreased',
      note: 'no fill — informational, “1,234 photos”',
    },
    { prominence: 'standard', note: 'tinted fill (default)' },
    { prominence: 'increased', note: 'solid fill — act on it, the iOS badge' },
  ];

  /**
   * The photo rail's tiles: a short and a longer date, each capsule its own
   * width, each over a photo (the files of `apps/web/public/work`, which
   * this site's build copies to `/work`). Without one the tile was a black
   * block, and a white label over black says nothing of a label over a
   * photo.
   */
  protected readonly photoTiles: readonly {
    readonly date: string;
    readonly src: string;
  }[] = [
    { date: '7.08', src: '/work/fade-styling.jpg' },
    { date: '11.07', src: '/work/modern-cut.jpg' },
  ];

  /** The photo under «Over a photograph». */
  protected readonly photo = '/work/scissors-trim.jpg';

  /**
   * A status capsule trailing in a pressable row, as a list of bookings or
   * courses draws it: the three tones whose word steps under the row's
   * hover and press layer.
   */
  protected readonly statusRows: readonly {
    readonly title: string;
    readonly tone: UiBadgeTone;
    readonly label: string;
  }[] = [
    { title: 'Haircut', tone: 'success', label: 'Confirmed' },
    { title: 'Beard shaping', tone: 'warning', label: 'Pending' },
    { title: 'Haircut and beard', tone: 'destructive', label: 'Cancelled' },
  ];

  /**
   * Bookings counted by state, as a filter list draws them: the three
   * tones whose solid capsule stands above the row's hover and press layer.
   */
  protected readonly statusCounts: readonly {
    readonly title: string;
    readonly tone: UiBadgeTone;
    readonly count: number;
  }[] = [
    { title: 'Confirmed', tone: 'success', count: 12 },
    { title: 'Pending', tone: 'warning', count: 3 },
    { title: 'Cancelled', tone: 'destructive', count: 1 },
  ];

  /** The glyph grammar across tones and both size tiers. */
  protected readonly glyphs: readonly {
    readonly tone: UiBadgeTone;
    readonly size: UiBadgeSize;
    readonly icon: UiIconName;
    readonly label: string;
  }[] = [
    { tone: 'accent', size: 'regular', icon: 'loyalty.tier', label: 'Злато' },
    {
      tone: 'warning',
      size: 'regular',
      icon: 'loyalty.freeze',
      label: 'Пауза',
    },
    {
      tone: 'neutral',
      size: 'large',
      icon: 'service.variant.length',
      label: 'Дълга коса',
    },
  ];
}
