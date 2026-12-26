/**
 * Where the local emulators answer — every emulated service's address in one
 * struct, sourced from the dev `environment.ts`, never hardcoded in a
 * provider. A deployed build has none: its environment says `null`, and each
 * service provider connects to an emulator only when handed this struct whole.
 */
export type FirebaseEmulatorConfig = {
  readonly authUrl: string;
  readonly firestoreHost: string;
  readonly firestorePort: number;
  readonly functionsHost: string;
  readonly functionsPort: number;
  /** Consumed by `libs/infrastructure/firebase/storage`'s own provider — declared here so every emulated service reads one config shape. */
  readonly storageHost: string;
  readonly storagePort: number;
};
