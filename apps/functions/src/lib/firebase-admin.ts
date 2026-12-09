import type { App } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type { Storage } from 'firebase-admin/storage';

let app: App | undefined;
let firestore: Firestore | undefined;
let auth: Auth | undefined;
let bucket: AdminBucket | undefined;

/**
 * Lazy-loaded Firebase Admin SDK accessors: each subpath is required only on
 * first use so endpoints that never touch Auth, Storage or Firestore pay zero
 * parse/init cost at cold start or deploy discovery.
 */
function adminApp(): App {
  if (!app) {
    const { getApps, initializeApp } =
      require('firebase-admin/app') as typeof import('firebase-admin/app');
    app = getApps()[0] ?? initializeApp();
  }
  return app;
}

export function adminFirestore(): Firestore {
  if (!firestore) {
    const { getFirestore } =
      require('firebase-admin/firestore') as typeof import('firebase-admin/firestore');
    firestore = getFirestore(adminApp());
  }
  return firestore;
}

export function adminAuth(): Auth {
  if (!auth) {
    const { getAuth } =
      require('firebase-admin/auth') as typeof import('firebase-admin/auth');
    auth = getAuth(adminApp());
  }
  return auth;
}

/**
 * A Cloud Storage bucket as the Admin SDK hands it out — named through the
 * SDK's own `Storage.bucket` (a subpath of the existing `firebase-admin`;
 * its `@google-cloud/storage` is no dependency of ours, P3-RU-28).
 */
export type AdminBucket = ReturnType<Storage['bucket']>;

/**
 * The project's DEFAULT bucket (audit-hardening Phase 3, WS-D — the
 * erasure's object deletions): the one `FIREBASE_CONFIG` names, the
 * functions emulator's `${projectId}.appspot.com` — the bucket the seed and
 * the web write the avatars and the visit photos to.
 */
export function adminBucket(): AdminBucket {
  if (!bucket) {
    const { getStorage } =
      require('firebase-admin/storage') as typeof import('firebase-admin/storage');
    bucket = getStorage(adminApp()).bucket();
  }
  return bucket;
}
