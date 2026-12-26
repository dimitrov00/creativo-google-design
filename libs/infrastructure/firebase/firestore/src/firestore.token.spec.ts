import { Injector } from '@angular/core';
import { expect, it, vi } from 'vitest';
import { FIREBASE_FIRESTORE } from './index';

const { loadSdk } = vi.hoisted(() => ({ loadSdk: vi.fn(() => ({})) }));
vi.mock('firebase/firestore', () => loadSdk());

it('allows a lazy scope to supply Firestore without an SDK import or root instance', () => {
  const root = Injector.create({ providers: [] });
  const database = {};
  const scope = Injector.create({
    parent: root,
    providers: [{ provide: FIREBASE_FIRESTORE, useValue: database }],
  });
  expect(root.get(FIREBASE_FIRESTORE, null)).toBeNull();
  expect(scope.get(FIREBASE_FIRESTORE)).toBe(database);
  expect(loadSdk).not.toHaveBeenCalled();
});
