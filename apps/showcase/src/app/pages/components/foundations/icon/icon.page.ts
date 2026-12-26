import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  UiIcon,
  UiLogo,
  type UiImageScale,
  type UiIconName,
  UiForegroundStyleDirective,
  UiTextDirective,
  type UiFontStyle,
  type UiForegroundStyle,
} from '@creativo/ui/foundations';

import { UiFlow, UiStack } from '@creativo/ui/layout-and-organization';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface IconScaleSample {
  readonly scale: UiImageScale;
  readonly px: number;
}

/** A line of words in one type role, and the ink it reads in. */
interface InheritSample {
  readonly font: UiFontStyle;
  readonly ink?: UiForegroundStyle;
}

@Component({
  selector: 'cr-icon-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiFlow,
    UiForegroundStyleDirective,
    UiIcon,
    UiLogo,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './icon.page.html',
  styleUrl: './icon.page.css',
})
export class IconPage {
  /** A cross-domain sampler of the closed semantic vocabulary (icon-registry.ts). */
  protected readonly names: UiIconName[] = [
    'appointment.book',
    'appointment.launch',
    'party.addGuest',
    'party.removeGuest',
    'booking.bag',
    'booking.slot',
    'booking.anyBarber',
    'booking.blocked',
    'account.reservations',
    'account.rewards',
    'auth.locked',
    'nav.team',
    'nav.services',
    'nav.explore',
    'sheet.close',
    'location.place',
    'location.call',
    'location.directions',
    'service.duration',
    'service.variants',
    'prefs.theme.light',
    'prefs.theme.dark',
    'rating.star',
    'media.play',
    'media.gallery',
    // An ALIAS — resolves to layout.grid's artwork, keeps its own intent.
    'gallery.grid',
    // A VECTOR entry — brand marks Material Symbols does not carry.
    'social.instagram',
  ];

  /** The fixed ladder — absolute rem steps, never font-derived fractions. */
  protected readonly scales: IconScaleSample[] = [
    { scale: 'small', px: 16 },
    { scale: 'medium', px: 20 },
    { scale: 'large', px: 24 },
  ];

  /**
   * Unscaled glyphs ride the surrounding font (1em), and its ink. The
   * caption says its quiet ink itself: a type role sets no colour (R9, as
   * `.font(.caption)` leaves the foreground alone).
   */
  protected readonly inheritFonts: readonly InheritSample[] = [
    { font: 'caption', ink: 'secondary' },
    { font: 'body' },
    { font: 'title2' },
  ];
}
