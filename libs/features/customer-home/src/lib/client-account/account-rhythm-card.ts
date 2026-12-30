import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { map, of } from 'rxjs';
import { StreakQualifier } from '@creativo/domains/loyalty/components';
import { CATALOG_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiIcon,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import {
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import {
  UiModalSheet,
  UiSheetGrabber,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiStreakTrack } from '@creativo/ui/loyalty';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiSkeleton } from '@creativo/ui/status';
import { RhythmStages } from './rhythm-stages';
import { RhythmSymbol } from './rhythm-symbol';
import { rhythmSelection } from './client-rhythm.presenter';
import type { ClientRhythmVm } from './client-rhythm.vm';

/** Loyalty owns the rhythm summary and its contextual guide. */
@Component({
  selector: 'lib-account-rhythm-card',
  imports: [
    RhythmStages,
    RhythmSymbol,
    TranslocoDirective,
    UiButton,
    UiCard,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiForegroundStyleDirective,
    UiModalSheet,
    UiSheetGrabber,
    UiSheetHeadline,
    UiSectionHeader,
    UiSkeleton,
    UiStack,
    UiStreakTrack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  templateUrl: './account-rhythm-card.html',
  styleUrl: './account-rhythm-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountRhythmCard {
  readonly rhythm = input.required<ClientRhythmVm>();
  readonly title = input.required<string>();

  /** Mount the sheet on request and retain it through the exit transition. */
  protected readonly shown = signal(false);
  protected readonly closing = signal(false);
  protected readonly open = computed(() => this.shown() && !this.closing());
  protected readonly StreakQualifier = StreakQualifier;
  private readonly catalog = inject(CATALOG_PORTS, { optional: true });

  /** Only a restricted rule needs public service names. Observe just its kind
   * while the sheet is mounted. No extra reads before opening or for all visits. */
  protected readonly selected = computed(() => {
    if (!this.shown()) return undefined;
    const qualifier = this.rhythm().qualifier;
    return qualifier?.streakQualifier === StreakQualifier.AnyVisit
      ? undefined
      : (qualifier ?? undefined);
  });
  protected readonly names = rxResource({
    params: this.selected,
    stream: ({ params }) => {
      if (!this.catalog) return of(null);
      const lang = this.rhythm().lang;
      if (params.streakQualifier === StreakQualifier.Services) {
        return this.catalog
          .observeServices()
          .pipe(
            map((result) =>
              result.ok
                ? rhythmSelection(
                    params.qualifierServiceIds,
                    result.value,
                    lang,
                  )
                : null,
            ),
          );
      }
      return this.catalog
        .observeCategories()
        .pipe(
          map((result) =>
            result.ok
              ? rhythmSelection(params.qualifierCategoryIds, result.value, lang)
              : null,
          ),
        );
    },
  });

  protected present(): void {
    this.closing.set(false);
    this.shown.set(true);
  }

  protected finishClose(): void {
    this.shown.set(false);
    this.closing.set(false);
  }

  protected dismiss(): void {
    if (!this.open()) return;
    this.closing.set(true);
  }
}
