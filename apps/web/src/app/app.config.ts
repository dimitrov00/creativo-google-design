import { DOCUMENT } from '@angular/common';
import { provideUiScrollbarWidth } from '@creativo/ui/presentation';
import { provideHttpClient } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  Injector,
  inject,
  isDevMode,
  provideBrowserGlobalErrorListeners,
  provideEnvironmentInitializer,
} from '@angular/core';
import {
  ActivatedRouteSnapshot,
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withViewTransitions,
} from '@angular/router';
import { SwPush, provideServiceWorker } from '@angular/service-worker';
import { TranslocoService } from '@jsverse/transloco';

import {
  ANALYTICS_CACHE_PORTS,
  ANALYTICS_CALL_PORTS,
  REBOOK_TRIAL_CALL_PORTS,
  FEEDBACK_CALL_PORTS,
  BOOKING_LINK_CALL_PORTS,
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  CLIENT_PRIVACY_PORTS,
  IMPORT_CLIENTS_CALL_PORTS,
  CATALOG_EDIT_PORTS,
  CLOCK_PORTS,
  CONTACT_CHANGE_PORTS,
  DEPOSIT_REHEARSAL,
  DEFAULT_LOCATION_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  OTP_CHALLENGE_PORTS,
  PHOTO_CONSENT_PORTS,
  PUSH_BROWSER_PORTS,
  PROGRAM_IMAGE_CALL_PORTS,
  READ_AS_CALL_PORTS,
  READ_AS_SESSION_PORTS,
  ROLES_ADMIN_PORTS,
  STAFF_INVITE_PORTS,
  SERVICE_GALLERY_EDIT_PORTS,
  TEAM_ADMIN_PORTS,
  TIMER_PORTS,
} from '@creativo/infrastructure/ports';
import {
  CLIENT_ISSUE_REPORTER,
  ReportingErrorHandler,
} from '@creativo/infrastructure/diagnostics';
import { provideFlags } from '@creativo/infrastructure/ports/providers';
import {
  appCheckConfigOf,
  provideFirebaseApp,
  provideFirebaseAppCheck,
} from '@creativo/infrastructure/firebase/app';
import {
  FIREBASE_AUTH,
  provideFirebaseAuth,
  authSessionPorts,
  contactChangePorts,
  otpChallengePorts,
  staffInviteCallPorts,
  readAsSessionPorts,
} from '@creativo/infrastructure/firebase/auth';
import { callableGateway } from './providers/callable-gateway';
import {
  analyticsCallPorts,
  rebookTrialCallPorts,
  feedbackCallPorts,
  bookingLinkCallPorts,
  catalogEditPorts,
  clientPrivacyPorts,
  importClientsCallPorts,
  photoConsentPorts,
  programImageCallPorts,
  readAsCallPorts,
  rolesAdminPorts,
  serviceGalleryEditPorts,
  teamAdminPorts,
} from '@creativo/infrastructure/callables';
import { provideI18n } from '@creativo/infrastructure/i18n/angular';
import { provideShellUiWords } from '@creativo/features/shell/ui-words';
import { appRoutes } from '@creativo/features/routes';
import { AuthDeployment } from '@creativo/domains/identity/components';
import { TenantConfig } from '@creativo/domains/contracts/components';
import type { AuthDeploymentPorts } from '@creativo/domains/identity/ports';
import type { DefaultLocationPorts } from '@creativo/domains/catalog/ports';

import {
  localStorageAnalyticsCachePorts,
  browserClockPorts,
  browserIdPorts,
  browserPushPorts,
  browserTimerPorts,
} from '@creativo/infrastructure/browser';

import { ScheduleReuseStrategy } from './schedule-reuse.strategy';
import { providePageScroll } from './shell/page-scroll';
import { signOutForgetsPush } from './shell/sign-out-forgets-push';
import { environment } from '../environments/environment';
import { firebaseData } from './providers/firebase-data.scope';
import { provideEngagementAndStoragePorts } from './providers/engagement-and-storage.providers';
import { provideSchedulingAndOperationsPorts } from './providers/scheduling-and-operations.providers';

export { firebaseData };

/**
 * The path a snapshot resolves to, WITHOUT its query parameters.
 * Comparing resolved paths skips same-screen query-param syncs while still
 * animating parameterised route transitions (`/visit/1` -> `/visit/2`).
 */
export function pathOf(snapshot: ActivatedRouteSnapshot): string {
  return snapshot.pathFromRoot
    .flatMap((route) => route.url)
    .map((segment) => segment.path)
    .join('/');
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(),
    ...provideI18n(),
    // The design system's own words (a bare close or confirm button's name).
    provideShellUiWords(),
    provideRouter(
      appRoutes,
      withComponentInputBinding(),
      withViewTransitions({
        onViewTransitionCreated: ({ transition, from, to }) => {
          const document = inject(DOCUMENT);
          const prefersReducedMotion = document.defaultView?.matchMedia(
            '(prefers-reduced-motion: reduce)',
          ).matches;
          if (prefersReducedMotion || pathOf(from) === pathOf(to)) {
            transition.skipTransition();
          }
        },
      }),
    ),
    ScheduleReuseStrategy,
    { provide: RouteReuseStrategy, useExisting: ScheduleReuseStrategy },
    // A new page opens at its top; back returns to where you were.
    providePageScroll(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode() && environment.emulators === null,
      registrationStrategy: 'registerWhenStable:30000',
    }),

    // ── Client issue sink (OR-34) & scrollbar observer ──
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideEnvironmentInitializer(() => {
      const injector = inject(Injector);
      inject(CLIENT_ISSUE_REPORTER).connect(() => injector.get(GATEWAY_PORTS));
    }),
    provideUiScrollbarWidth(),

    // ── Eager Firebase SDK singletons (Firestore & Storage stay lazy in `firebaseData`) ──
    provideFirebaseApp(environment.firebase),
    provideFirebaseAppCheck(appCheckConfigOf(environment)),
    provideFirebaseAuth(environment.emulators),

    // ── Deployment config ──
    {
      provide: AUTH_DEPLOYMENT_PORTS,
      useValue: {
        authDeployment: AuthDeployment.DEFAULT,
      } satisfies AuthDeploymentPorts,
    },
    provideFlags(environment.featureFlags),

    // ── Eager browser, session & callable port bindings ──
    { provide: CLOCK_PORTS, useFactory: browserClockPorts },
    { provide: ID_PORTS, useFactory: browserIdPorts },
    { provide: TIMER_PORTS, useFactory: browserTimerPorts },
    {
      provide: DEFAULT_LOCATION_PORTS,
      useValue: {
        defaultLocationId: TenantConfig.DEFAULT.defaultLocationId,
      } satisfies DefaultLocationPorts,
    },
    {
      provide: AUTH_SESSION_PORTS,
      useFactory: () =>
        signOutForgetsPush(
          authSessionPorts(inject(FIREBASE_AUTH)),
          inject(Injector),
        ),
    },
    {
      // This device's push, through the service worker (off until the
      // build carries a VAPID key, and wherever the worker does not run).
      provide: PUSH_BROWSER_PORTS,
      useFactory: () => {
        const transloco = inject(TranslocoService);
        return browserPushPorts(
          inject(SwPush, { optional: true }),
          environment.push.vapidPublicKey,
          () => transloco.getActiveLang(),
        );
      },
    },
    {
      provide: GATEWAY_PORTS,
      useFactory: callableGateway,
    },
    {
      provide: OTP_CHALLENGE_PORTS,
      useFactory: () =>
        otpChallengePorts(
          inject(FIREBASE_AUTH),
          inject(GATEWAY_PORTS),
          inject(DOCUMENT),
        ),
    },
    ...(environment.emulators === null
      ? []
      : [
          {
            provide: DEPOSIT_REHEARSAL,
            useValue: true,
          },
          {
            provide: CONTACT_CHANGE_PORTS,
            useFactory: () =>
              contactChangePorts(inject(FIREBASE_AUTH), inject(GATEWAY_PORTS)),
          },
        ]),
    {
      provide: IMPORT_CLIENTS_CALL_PORTS,
      useFactory: () => importClientsCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: CLIENT_PRIVACY_PORTS,
      useFactory: () => clientPrivacyPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: ROLES_ADMIN_PORTS,
      useFactory: () => rolesAdminPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: STAFF_INVITE_PORTS,
      useFactory: () =>
        staffInviteCallPorts(inject(FIREBASE_AUTH), inject(GATEWAY_PORTS)),
    },
    {
      provide: READ_AS_CALL_PORTS,
      useFactory: () => readAsCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: READ_AS_SESSION_PORTS,
      useFactory: () => readAsSessionPorts(inject(FIREBASE_AUTH)),
    },
    {
      provide: TEAM_ADMIN_PORTS,
      useFactory: () => teamAdminPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: PROGRAM_IMAGE_CALL_PORTS,
      useFactory: () => programImageCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: CATALOG_EDIT_PORTS,
      useFactory: () => catalogEditPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: SERVICE_GALLERY_EDIT_PORTS,
      useFactory: () => serviceGalleryEditPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: PHOTO_CONSENT_PORTS,
      useFactory: () => photoConsentPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: ANALYTICS_CALL_PORTS,
      useFactory: () => analyticsCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: REBOOK_TRIAL_CALL_PORTS,
      useFactory: () => rebookTrialCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: FEEDBACK_CALL_PORTS,
      useFactory: () => feedbackCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: BOOKING_LINK_CALL_PORTS,
      useFactory: () => bookingLinkCallPorts(inject(GATEWAY_PORTS)),
    },
    {
      provide: ANALYTICS_CACHE_PORTS,
      useFactory: localStorageAnalyticsCachePorts,
    },

    // ── Lazy Firestore & Storage port bindings (`firebaseData`) ──
    ...provideSchedulingAndOperationsPorts(),
    ...provideEngagementAndStoragePorts(),
  ],
};
