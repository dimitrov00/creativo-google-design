import { DOCUMENT } from '@angular/common';
import {
  ApplicationConfig,
  computed,
  provideBrowserGlobalErrorListeners,
  isDevMode,
  inject,
  provideAppInitializer,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { provideUiWords } from '@creativo/ui/environment';
import { provideUiIcons } from '@creativo/ui/icons';
import { appRoutes } from './app.routes';
import { pageIconOverrides } from './catalog/page-icons';
import { SampleLanguage } from './catalog/sample-language.service';
import { ScTitleStrategy } from './shell/title-strategy';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      appRoutes,
      // A section heading is its own link (`sc-section`), and the «On this
      // page» rail jumps to them: the router scrolls to a fragment, and a
      // new page opens at its top.
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
      // Developer Preview as of Angular 22 (withViewTransitions has not
      // stabilized) — adopted as progressive enhancement only: every browser
      // without View Transitions support just keeps navigating with no
      // transition at all, and onViewTransitionCreated below opts out
      // per the same prefers-reduced-motion check ThemeService already
      // uses for prefers-color-scheme.
      withViewTransitions({
        onViewTransitionCreated: ({ transition }) => {
          const document = inject(DOCUMENT);
          const prefersReducedMotion = document.defaultView?.matchMedia(
            '(prefers-reduced-motion: reduce)',
          ).matches;
          if (prefersReducedMotion) {
            transition.skipTransition();
          }
        },
      }),
    ),
    { provide: TitleStrategy, useExisting: ScTitleStrategy },
    // The pages' own marks: artwork only this site draws, handed to the
    // icon registry here so the product does not ship it.
    provideUiIcons(pageIconOverrides()),
    // The samples' two languages: the pairs are read before the first page
    // is drawn, so a sample never shows in one language and then the other.
    provideAppInitializer(() => inject(SampleLanguage).start()),
    // The design system's own words (a bare close or confirm button's
    // name, a dismissible notice's ✕), in the samples' language, as an app
    // hands over its own.
    provideUiWords(() => {
      const language = inject(SampleLanguage);
      return computed(() => ({
        close: language.say('Затвори', 'Close'),
        confirm: language.say('Готово', 'Done'),
        dismiss: language.say('Скрий', 'Dismiss'),
      }));
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
