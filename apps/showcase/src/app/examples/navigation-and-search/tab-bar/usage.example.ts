import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiTab, UiTabBar } from '@creativo/ui/navigation-and-search';
import type { UiIconName } from '@creativo/ui/foundations';

type Place = {
  readonly id: string;
  readonly icon: UiIconName;
  readonly word: string;
};

/** A client's three places, as the app's phone bar holds them. */
const PLACES: readonly Place[] = [
  { id: 'home', icon: 'tab.home', word: 'Home' },
  { id: 'visits', icon: 'tab.visits', word: 'Visits' },
  { id: 'profile', icon: 'tab.profile', word: 'Profile' },
];

@Component({
  selector: 'sc-ex-tab-bar-usage',
  imports: [UiTab, UiTabBar],
  styleUrl: './tab-bar.examples.css',
  template: `
    <div class="sc-tab-bar-phone">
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabBarUsageExample {
  protected readonly places = PLACES;
  protected readonly current = signal('home');
}
