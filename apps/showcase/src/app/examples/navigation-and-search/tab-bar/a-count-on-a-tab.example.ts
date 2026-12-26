import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiTab, UiTabBar } from '@creativo/ui/navigation-and-search';
import type { UiIconName } from '@creativo/ui/foundations';

type Place = {
  readonly id: string;
  readonly icon: UiIconName;
  readonly word: string;
  readonly count: number;
};

/** The staff's three places; three requests wait under Analytics. */
const PLACES: readonly Place[] = [
  { id: 'schedule', icon: 'tab.schedule', word: 'Schedule', count: 0 },
  { id: 'analytics', icon: 'tab.analytics', word: 'Analytics', count: 3 },
  { id: 'profile', icon: 'tab.profile', word: 'Profile', count: 0 },
];

@Component({
  selector: 'sc-ex-tab-bar-a-count-on-a-tab',
  imports: [UiTab, UiTabBar],
  styleUrl: './tab-bar.examples.css',
  template: `
    <div class="sc-tab-bar-compact">
      <nav uiTabBar aria-label="Main navigation">
        @for (place of places; track place.id) {
          <a
            uiTab
            href=""
            [uiIcon]="place.icon"
            [uiSelected]="place.id === current()"
            [uiBadgeCount]="place.count"
            [attr.aria-current]="place.id === current() ? 'page' : null"
            [attr.aria-label]="
              place.count > 0
                ? 'Analytics, ' + place.count + ' to decide'
                : null
            "
            (click)="$event.preventDefault(); current.set(place.id)"
            >{{ place.word }}</a
          >
        }
      </nav>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabBarACountOnATabExample {
  protected readonly places = PLACES;
  protected readonly current = signal('schedule');
}
