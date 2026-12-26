import { DOCUMENT } from '@angular/common';
import { Injector } from '@angular/core';
import { signInWithCustomToken } from 'firebase/auth';
import { expect, it, vi } from 'vitest';
import { FIREBASE_AUTH } from '../firebase-auth.provider';
import { E2eSignInHookService } from './e2e-sign-in-hook.service';

vi.mock(import('firebase/auth'), async (original) => ({
  ...(await original()),
  signInWithCustomToken: vi.fn(),
}));

it('only installs the emulator sign-in hook when the app requests it', async () => {
  const view: { __e2eSignIn?: (token: string) => Promise<void> } = {};
  const auth = {};
  const injector = Injector.create({
    providers: [
      E2eSignInHookService,
      { provide: FIREBASE_AUTH, useValue: auth },
      { provide: DOCUMENT, useValue: { defaultView: view } },
    ],
  });
  expect(view.__e2eSignIn).toBeUndefined();
  injector.get(E2eSignInHookService);
  expect(view.__e2eSignIn).toBeDefined();
  await view.__e2eSignIn?.('demo-token');
  expect(signInWithCustomToken).toHaveBeenCalledWith(auth, 'demo-token');
});
