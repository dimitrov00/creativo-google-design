import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  UiOverlayDirective,
  UiRevealDirective,
  UiBackdropDirective,
} from '@creativo/ui/foundations';
import { UiStack, UiSectionHeader } from '@creativo/ui/layout-and-organization';

/**
 * Barber courses teaser — an evergreen invite, still no per-course cards
 * or inline enrollment flow here (same restraint as `cr-hiring-section`).
 * The CTA now routes to `/courses`, the live open/upcoming catalog page,
 * rather than linking straight out to Instagram — what's actually open
 * still runs hot/cold, but that page's own empty state handles "nothing
 * open right now" instead of this evergreen section pretending otherwise.
 */
@Component({
  selector: 'cr-courses-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiBackdropDirective,
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiIcon,
    UiOverlayDirective,
    UiRevealDirective,
    UiSectionHeader,
    UiStack,
  ],
  templateUrl: './courses-section.html',
  styleUrl: './courses-section.css',
  host: { class: 'cr-courses', 'data-testid': 'landing-courses' },
})
export class CoursesSectionComponent {}
