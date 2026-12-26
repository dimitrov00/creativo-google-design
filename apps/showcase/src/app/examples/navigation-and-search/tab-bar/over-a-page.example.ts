import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiTab, UiTabBar } from '@creativo/ui/navigation-and-search';
import type { UiIconName } from '@creativo/ui/foundations';

type Place = {
  readonly id: string;
  readonly icon: UiIconName;
  readonly word: string;
};

const PLACES: readonly Place[] = [
  { id: 'home', icon: 'tab.home', word: 'Home' },
  { id: 'visits', icon: 'tab.visits', word: 'Visits' },
  { id: 'profile', icon: 'tab.profile', word: 'Profile' },
];

/** Twelve rows of a page, every third one tinted, for the glass to blur. */
const ROWS = Array.from({ length: 12 }, (_, index) => index);

@Component({
  selector: 'sc-ex-tab-bar-over-a-page',
  imports: [UiTab, UiTabBar],
  styleUrl: './tab-bar.examples.css',
  template: `
    <div class="sc-tab-bar-page">
      <div class="sc-tab-bar-page__rows" aria-hidden="true">
        @for (row of rows; track row) {
          <div class="sc-tab-bar-page__row"></div>
        }
      </div>
      <div class="sc-tab-bar-page__bar">
        <nav uiTabBar aria-label="Main navigation">
          @for (place of places; track place.id) {
            <a
              uiTab
              href=""
              [uiIcon]="place.icon"
              [uiSelected]="place.id === current()"
              [attr.aria-current]="place.id === current() ? 'page' : null"
              (click)="$event.preventDefault(); current.set(place.id)"
              >{{ place.word }}</a
            >
          }
        </nav>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabBarOverAPageExample {
  protected readonly places = PLACES;
  protected readonly rows = ROWS;
  protected readonly current = signal('visits');
}
