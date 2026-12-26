import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { DesignSystemPreferences } from '../../design-system-preferences.service';
import { ScJourneyStrip } from '../../screens/journey-strip';
import {
  JOURNEYS,
  type Journey,
  journeyOf,
  journeyPath,
} from '../../screens/journeys';
import { ScreenChoice } from '../../screens/screen-choice';
import { ScScreenSettings } from '../../screens/screen-settings';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScSection } from '@creativo/showcase/shared/section';

/** The look a Journeys page was opened with, from its address. */
function lookOf(
  route: ActivatedRoute,
  samples: SampleLanguage,
  preferences: DesignSystemPreferences,
) {
  const query = toSignal(route.queryParams, {
    initialValue: route.snapshot.queryParams,
  });
  return computed(() =>
    ScreenChoice.fromQuery(query(), samples.language(), preferences.theme()),
  );
}

/**
 * Every journey of the app (`screens/journeys.ts`): what people do across
 * screens, a row of phones each, the shop changing from step to step.
 */
@Component({
  selector: 'sc-journeys-page',
  imports: [RouterLink, ScJourneyStrip, ScPage, ScScreenSettings, ScSection],
  template: `
    <sc-page scTitle="Journeys" [scWide]="true">
      <ng-container scLede>
        What people do across the app, step by step. Each step is a phone opened
        after the steps before it: a visit booked in one is on the next, saved
        by the server’s own code over the shop held in memory.
      </ng-container>

      <sc-screen-settings
        [scChoice]="choice()"
        [scLookOnly]="true"
        (scChoiceChange)="choose($event)"
      />

      @for (journey of journeys; track journey.slug) {
        <sc-section [scTitle]="journey.name">
          <ng-container scAbout>
            {{ journey.summary }}
            <a [routerLink]="pathOf(journey)" [queryParams]="query()"
              >See it larger</a
            >
          </ng-container>
          <sc-journey-strip
            [scJourney]="journey"
            [scChoice]="choice()"
            [scScale]="0.45"
          />
        </sc-section>
      }
    </sc-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JourneysPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly journeys = JOURNEYS;
  protected readonly choice = lookOf(
    this.route,
    inject(SampleLanguage),
    inject(DesignSystemPreferences),
  );
  protected readonly query = computed(() =>
    ScreenChoice.toQuery(this.choice()),
  );

  protected pathOf(journey: Journey): string {
    return journeyPath(journey.slug);
  }

  protected choose(choice: ScreenChoice): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: ScreenChoice.toQuery(choice),
      replaceUrl: true,
    });
  }
}

/**
 * One journey, larger: its steps as a row of phones, each with what it
 * shows. Every phone is the live app, so a step can be tapped through.
 */
@Component({
  selector: 'sc-journey-page',
  imports: [ScJourneyStrip, ScPage, ScScreenSettings],
  template: `
    <sc-page [scTitle]="journey.name" [scWide]="true">
      <sc-screen-settings
        [scChoice]="choice()"
        [scLookOnly]="true"
        (scChoiceChange)="choose($event)"
      />

      <sc-journey-strip
        class="sc-journey-page__strip"
        [scJourney]="journey"
        [scChoice]="choice()"
        [scScale]="0.7"
        [scLazy]="false"
      />
    </sc-page>
  `,
  styles: `
    .sc-journey-page__strip {
      display: block;
      margin-block-start: 1.5rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JourneyPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** The journey this route was made for (`app.routes.ts`, one route per journey). */
  protected readonly journey: Journey = journeyNamed(
    this.route.snapshot.data['journey'],
  );

  protected readonly choice = lookOf(
    this.route,
    inject(SampleLanguage),
    inject(DesignSystemPreferences),
  );

  protected choose(choice: ScreenChoice): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: ScreenChoice.toQuery(choice),
      replaceUrl: true,
    });
  }
}

function journeyNamed(slug: unknown): Journey {
  const journey = typeof slug === 'string' ? journeyOf(slug) : null;
  if (journey === null) {
    throw new Error(`no journey is registered as ${String(slug)}`);
  }
  return journey;
}
