import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiCard, UiStreakTrack } from '@creativo/ui/patterns';
import type { ClientRhythmVm } from './client-rhythm.vm';

/**
 * Deferred Home card for the client's visit rhythm (`<ui-streak-track>`):
 * fetched on demand when the client has an active rhythm streak, keeping
 * `ui-streak-track` out of `/account`'s initial chunk.
 */
@Component({
  selector: 'lib-account-rhythm-card',
  imports: [
    RouterLink,
    UiCard,
    UiForegroundStyleDirective,
    UiIcon,
    UiStack,
    UiStreakTrack,
    UiTextDirective,
  ],
  template: `
    @let r = rhythm();
    <a
      uiCard
      uiPadding="comfortable"
      [uiInteractive]="true"
      routerLink="/account/loyalty"
      class="account-rhythm"
      data-testid="account-rhythm"
    >
      <ui-stack uiSpacing="regular">
        <div class="account-rhythm__head">
          <div class="account-rhythm__title">
            <span uiText uiFont="subheadline" uiForegroundStyle="secondary">
              {{ title() }}
            </span>
            <p class="account-rhythm__figure">
              <span uiText uiFont="title2" class="account-rhythm__count">
                {{ r.count }}
              </span>
              <span uiText uiFont="callout" uiForegroundStyle="secondary">
                {{ r.unit }}
              </span>
            </p>
          </div>
          <ui-icon
            class="account-rhythm__chevron"
            uiName="nav.disclosure"
            uiForegroundStyle="tertiary"
            aria-hidden="true"
          />
        </div>
        <ui-streak-track
          uiControlSize="regular"
          uiCountHidden
          uiProtectedIcon="loyalty.freeze"
          [uiPeriods]="r.periods"
          [uiCount]="r.count"
          [uiCountLabel]="r.unit"
          [uiLabel]="r.trackName"
          [uiFrozen]="r.frozen"
          data-testid="account-rhythm-track"
        />
        <div class="account-rhythm__foot">
          <span uiText uiFont="footnote" uiForegroundStyle="secondary">
            {{ r.stateLine }}
          </span>
          @if (r.bestLabel; as best) {
            <span uiText uiFont="footnote" uiForegroundStyle="secondary">
              {{ best }}
            </span>
          }
        </div>
      </ui-stack>
    </a>
  `,
  styleUrl: './account-rhythm-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountRhythmCard {
  readonly rhythm = input.required<ClientRhythmVm>();
  readonly title = input.required<string>();
}
