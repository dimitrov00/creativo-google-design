import { TestBed } from '@angular/core/testing';
import { initializeApp } from 'firebase/app';
import { expect, it, vi } from 'vitest';
import { FIREBASE_APP, provideFirebaseApp } from './firebase-app.provider';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn((options) => ({ options })),
}));

it('creates one Firebase app per injector on first use with the supplied options', () => {
  const options = { projectId: 'demo-creativo-test' };
  TestBed.configureTestingModule({ providers: [provideFirebaseApp(options)] });
  expect(initializeApp).not.toHaveBeenCalled();

  const app = TestBed.inject(FIREBASE_APP);
  expect(app.options).toBe(options);
  expect(TestBed.inject(FIREBASE_APP)).toBe(app);
  expect(initializeApp).toHaveBeenCalledTimes(1);
});
