import { InjectionToken } from '@angular/core';
// TYPE-ONLY, and it must stay that way: this file is in the initial chunk,
// and a value import of firebase/firestore puts the whole SDK there. The
// instance is created lazily by `provideFirestoreDb()` in
// `@creativo/infrastructure/firebase/firestore`'s lazily imported adapter module.
import type { Firestore } from 'firebase/firestore';
/**
 * Provided only inside the lazy data scope's injector (see
 * `provideFirestoreDb()` in `@creativo/infrastructure/firebase/firestore`), never at
 * the root: only the Firestore bundles reach it, each built by its factory
 * in that injector's context. The scope creates the instance as it loads
 * (it is in the scope's `instances`), so a throw there fails the load
 * rather than a bundle (`provideLazyPort`).
 */
export const FIREBASE_FIRESTORE = new InjectionToken<Firestore>(
  'FIREBASE_FIRESTORE',
);
