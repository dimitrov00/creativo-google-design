import { TestBed } from '@angular/core/testing';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  FIREBASE_APP,
  type FirebaseEmulatorConfig,
} from '@creativo/infrastructure/firebase/app';
import {
  FIREBASE_FUNCTIONS,
  FUNCTIONS_REGION,
  provideFirebaseFunctions,
} from './firebase-functions.provider';

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn((app) => ({ app })),
  connectFunctionsEmulator: vi.fn(),
}));

const app = { name: 'demo' };
const emulator: FirebaseEmulatorConfig = {
  authUrl: 'http://localhost:9099',
  firestoreHost: 'localhost',
  firestorePort: 8080,
  functionsHost: '127.0.0.1',
  functionsPort: 5001,
  storageHost: 'localhost',
  storagePort: 9199,
};

beforeEach(() => {
  vi.clearAllMocks();
});

function load(config: FirebaseEmulatorConfig | null) {
  TestBed.configureTestingModule({
    providers: [
      { provide: FIREBASE_APP, useValue: app },
      provideFirebaseFunctions(config),
    ],
  });
  return TestBed.inject(FIREBASE_FUNCTIONS);
}

it('uses the deployed region and the configured app without emulator wiring', () => {
  const functions = load(null);
  expect(getFunctions).toHaveBeenCalledWith(app, FUNCTIONS_REGION);
  expect(functions.app).toBe(app);
  expect(connectFunctionsEmulator).not.toHaveBeenCalled();
});

it('connects once to the configured Functions endpoint', () => {
  const functions = load(emulator);
  expect(TestBed.inject(FIREBASE_FUNCTIONS)).toBe(functions);
  expect(connectFunctionsEmulator).toHaveBeenCalledExactlyOnceWith(
    functions,
    emulator.functionsHost,
    emulator.functionsPort,
  );
});
