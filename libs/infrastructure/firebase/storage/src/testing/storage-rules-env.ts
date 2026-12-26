import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  RulesTestEnvironment,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';

/**
 * The project the Storage emulator itself runs under (the root
 * `test:emulator` script's `--project`). Its rules runtime answers a
 * `firestore.get` from THIS project's Firestore data, whatever project the
 * client names — so the documents a Storage rule reads are seeded here.
 */
export const STORAGE_EMULATOR_PROJECT_ID = 'demo-creativo-test';

/**
 * The Storage-and-Firestore rules harness, for
 * the `storage.rules` suite (Phase 4 S-L-12): the root `storage.rules`
 * loaded into the Storage emulator on localhost:9199, and a Firestore
 * client on localhost:8080 under {@link STORAGE_EMULATOR_PROJECT_ID} to seed
 * the documents the rules read cross-service. No Firestore rules are
 * loaded — the Storage rules runtime reads Firestore as the owner, past any
 * Firestore rule, and this project's rules are not this suite's to replace.
 * The Storage emulator holds ONE ruleset for every bucket: the file loaded
 * is the same one `firebase.json` names, so nothing else changes. Shared
 * data, so a suite seeds run-unique ids and deletes exactly what it wrote —
 * never `clearFirestore()` / `clearStorage()`.
 */
export async function createStorageRulesTestEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: STORAGE_EMULATOR_PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
    },
    storage: {
      rules: loadStorageRules(),
      host: '127.0.0.1',
      port: 9199,
    },
  });
}

function loadStorageRules(): string {
  return readFileSync(
    join(__dirname, '../../../../../../storage.rules'),
    'utf8',
  );
}
