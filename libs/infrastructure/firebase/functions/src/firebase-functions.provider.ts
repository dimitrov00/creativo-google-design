import {
  InjectionToken,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import {
  Functions,
  connectFunctionsEmulator,
  getFunctions,
} from 'firebase/functions';

import {
  FIREBASE_APP,
  type FirebaseEmulatorConfig,
} from '@creativo/infrastructure/firebase/app';
export const FIREBASE_FUNCTIONS = new InjectionToken<Functions>(
  'FIREBASE_FUNCTIONS',
);

/**
 * The region the callables run in — the functions' `FUNCTIONS_REGION`
 * (`apps/functions/src/lib/region.ts`, ADR 2026-11-18, europe-west8); the
 * SDK otherwise dials its own default region, where nothing is deployed.
 * `tools/verify/csp/functions-region.spec.mjs` holds the copies equal.
 */
export const FUNCTIONS_REGION = 'europe-west8';

export function provideFirebaseFunctions(
  emulator: FirebaseEmulatorConfig | null,
) {
  return makeEnvironmentProviders([
    {
      provide: FIREBASE_FUNCTIONS,
      useFactory: () => {
        const functions = getFunctions(inject(FIREBASE_APP), FUNCTIONS_REGION);
        if (emulator !== null) {
          connectFunctionsEmulator(
            functions,
            emulator.functionsHost,
            emulator.functionsPort,
          );
        }
        return functions;
      },
    },
  ]);
}
