import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiSkeleton, UiGauge } from '@creativo/ui/status';
import { UiAvatar, UiSparkBars, UiSparkLine } from '@creativo/ui/content';
import {
  UiForegroundStyleDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiWeightDirective,
  UiIcon,
} from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';

import { UiCard } from '@creativo/ui/layout-and-organization';
import type { AnalyticsPageVm } from '../analytics-home.vm';
import { AnalyticsTrendGlyph } from '../analytics.vm';

/**
 * ONE PAGE OF THE CAROUSEL — a period's bento (staff-analytics-v3, «The home
 * screen» 4): the takings card across the width, four half cards under it
 * (working time, tips, rebooked, no-shows) and, on the shop scope, the team
 * across the width. Each card is a word, a figure, a line under it and one
 * tiny graph, and each opens its own screen
 * (`/staff/analytics/<card>?span&from&to&barber`) on this page's period.
 * Without its report the page draws the cards' bones: each card's own
 * frame with its words hidden (a tile with its graph), so the figures land
 * on the layout they keep.
 */
@Component({
  selector: 'lib-analytics-bento',
  imports: [
    RouterLink,
    UiAvatar,
    UiCard,
    UiForegroundStyleDirective,
    UiGauge,
    UiIcon,
    UiInteractiveDirective,
    UiPaddingDirective,
    UiSkeleton,
    UiSparkBars,
    UiSparkLine,
    UiTextDirective,
    UiWeightDirective,
  ],
  templateUrl: './analytics-bento.html',
  styleUrl: './analytics-bento.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsBento {
  readonly page = input.required<AnalyticsPageVm>();
  protected readonly TrendGlyph = AnalyticsTrendGlyph;
}
