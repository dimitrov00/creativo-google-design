import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { appTabOf } from '@creativo/features/shared/shell/tabs';
import { ReadAsBannerComponent } from '@creativo/features/shared/shell/read-as';
import { E2eSignInHookService } from '@creativo/infrastructure/firebase-auth';
import { environment } from '../environments/environment';
import { AppChromeService } from './shell/app-chrome.service';
import { TabBar } from '@creativo/features/shared/shell/tab-bar';
import { SessionExpiryService } from './shell/session-expiry.service';

/** The touch listener's body: it only has to exist. */
const NO_OP = (): void => undefined;

@Component({
  selector: 'cr-root',
  imports: [RouterOutlet, ReadAsBannerComponent, TabBar],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);

  /** The tab section on screen, which puts the tab bar up; else `null`. */
  protected readonly tab = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => appTabOf(this.router.routerState.snapshot.root)),
    ),
    { initialValue: appTabOf(this.router.routerState.snapshot.root) },
  );

  // Instantiated for their construction side effects (data-theme/
  // data-density/lang sync, periodic session-liveness check) — the shell
  // never reads anything back from them, so these are bare `inject()`
  // calls rather than stored fields.
  constructor() {
    inject(AppChromeService);
    inject(SessionExpiryService);
    // iOS Safari shows `:active` on a tap only while a touch listener is
    // registered, so every press mirror would stay blank on an iPhone
    // without this one (docs/styling-conventions.md, «Mobile press
    // parity»). Passive and empty: it never delays a scroll. Never removed,
    // because the root component lives as long as the page.
    inject(DOCUMENT).addEventListener('touchstart', NO_OP, { passive: true });
    // The move to a new release (`AppUpdateService`) is watched only where
    // a service worker runs, and from a chunk of its own fetched once the
    // first screen is drawn: nothing about it belongs in a route's first
    // download.
    if (inject(SwUpdate, { optional: true })?.isEnabled === true) {
      const injector = inject(Injector);
      afterNextRender(() => {
        void import('./shell/app-update.service').then((loaded) =>
          injector.get(loaded.AppUpdateService),
        );
      });
    }
    // Never wired in production builds — this exposes a
    // `window.__e2eSignIn` hook the Playwright suites sign in through.
    // Keyed on the emulators, not on dev mode: the CSP smoke runs an
    // OPTIMISED build (`web:build:csp-smoke`, OR-31) against the emulators,
    // and only `environment.ts` turns them on — the production environment
    // never does, and the custom tokens the hook takes are minted by the
    // Auth emulator's own tooling.
    if (environment.emulators !== null) {
      inject(E2eSignInHookService);
    }
  }
}
