import { DOCUMENT } from '@angular/common';
import { inject, makeEnvironmentProviders } from '@angular/core';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import {
  FIREBASE_APP,
  type FirebaseEmulatorConfig,
} from '@creativo/infrastructure/firebase/app';
import { FIREBASE_FIRESTORE } from '../firestore.token';
import { reloadWhenRestoredFromPageCache } from './page-cache-restore';

/**
 * The app's one Firestore instance. Reached only through
 * `loadFirestoreAdapters()`: the web app passes it to its lazy data scope,
 * whose injector creates the instance once, on the first data-port call —
 * never at boot, and never in the initial chunk.
 */
export function provideFirestoreDb(emulator: FirebaseEmulatorConfig | null) {
  return makeEnvironmentProviders([
    {
      provide: FIREBASE_FIRESTORE,
      useFactory: () => {
        // Persistent IndexedDB cache, NOT the default memory cache. The
        // default is memory with EAGER GC: every listener teardown discards
        // its docs and resume tokens, so each remount of a page re-bills its
        // whole result set. Persistent cache serves unchanged docs locally
        // and resumes listeners from tokens — the single biggest read-cost
        // lever in the app (~150-200k reads/month at current scale). The
        // multi-tab manager keeps two open tabs from fighting over the
        // IndexedDB lease; where IndexedDB is unavailable (private mode) the
        // SDK falls back to memory on its own.
        const firestore = initializeFirestore(inject(FIREBASE_APP), {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
        if (emulator !== null) {
          connectFirestoreEmulator(
            firestore,
            emulator.firestoreHost,
            emulator.firestorePort,
          );
        }
        // Leaving the page ends this instance: the SDK's `pagehide` hook marks
        // its client dead and then hands its lease back with an IndexedDB
        // write. On WebKit that write must not start. A page frozen for the
        // back/forward cache never finishes it, its lock on the lease stores
        // outlives the page, and every later page of the origin gets nothing
        // from Firestore until the tab is closed. Seen on desktop Safari 27.2;
        // upstream: https://github.com/firebase/firebase-js-sdk/issues/10469
        // The SDK skips the write only for Safari 14–16 and, by an accident of
        // their user agent, iPhones. patches/@firebase__firestore@4.21.0.patch
        // widens that to every WebKit browser, exactly as the pending fix does:
        // https://github.com/firebase/firebase-js-sdk/pull/10545
        // Delete the patch once a Firebase release carries that fix. Patched
        // or not, a page that comes back from the cache has a dead instance,
        // so it reloads for a fresh one.
        const view = inject(DOCUMENT).defaultView;
        if (view !== null) reloadWhenRestoredFromPageCache(view);
        return firestore;
      },
    },
  ]);
}
