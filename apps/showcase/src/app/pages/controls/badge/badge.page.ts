import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type {
  UiBadgeProminence,
  UiBadgeSize,
  UiBadgeTone,
} from '@creativo/ui/controls';
import { UiBadge, UiMediaCard } from '@creativo/ui/controls';
import { UiFlow, UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

interface BadgeSample {
  readonly tone: UiBadgeTone;
  readonly label: string;
}

@Component({
  selector: 'cr-badge-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
    UiMediaCard,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './badge.page.html',
  styleUrl: './badge.page.css',
})
export class BadgePage {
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

  /** The photo rail's dates: a short and a longer label, each capsule its own width. */
  protected readonly photoDates: readonly string[] = ['7.08', '11.07'];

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
