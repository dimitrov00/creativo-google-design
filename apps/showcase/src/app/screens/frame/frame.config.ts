import { provideHttpClient } from '@angular/common/http';
import {
  type ApplicationConfig,
  type EnvironmentProviders,
  type Provider,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { appRoutes } from '@creativo/features/routes';
import { provideI18n } from '@creativo/infrastructure/i18n/angular';
import { provideUiScrollbarWidth } from '@creativo/ui/presentation';
import { provideShellUiWords } from '@creativo/features/shell/ui-words';
import type { FrameSettings } from '../world/frame-settings';
import { framePorts } from './frame-ports';
import type { FrameShop } from './frame-shop';
import { FRAME_SETTINGS } from './frame-settings.token';

/**
 * The app as `apps/web` configures it, minus what a phone frame has no use
 * for (the service worker, Firebase, the issue sink): the SAME route table,
 * so its guards, redirects and route inputs are the product's, under a hash
 * location (`/frame?…#/staff/schedule`) so a link inside the page
 * (`/account`) moves the frame and never the showcase around it.
 */
export function frameConfig(
  settings: FrameSettings,
  shop: FrameShop,
): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideHttpClient(),
      ...provideI18n(),
      provideRouter(appRoutes, withHashLocation(), withComponentInputBinding()),
      ...frameWorld(settings, shop),
    ],
  };
}

/**
 * What a screen needs beyond the router and the words: the world of
 * `settings` over its opened shop, and the services the app's root
 * provides. `screens.spec.ts` boots the routes over exactly this.
 */
export function frameWorld(
  settings: FrameSettings,
  shop: FrameShop,
): (Provider | EnvironmentProviders)[] {
  return [
    provideUiScrollbarWidth(),
    provideShellUiWords(),
    { provide: FRAME_SETTINGS, useValue: settings },
    ...framePorts(settings, shop),
  ];
}
