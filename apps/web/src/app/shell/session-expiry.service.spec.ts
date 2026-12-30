import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import type { Principal } from '@creativo/domains/identity/components';
import { principalFixture } from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import { AUTH_SESSION_PORTS } from '@creativo/infrastructure/ports';
import { SessionExpiryService } from './session-expiry.service';

function harness() {
  const principal = signal<Principal>(
    principalFixture.client(UserId.of('old')),
  );
  const sessionDenied = signal(false);
  const signOut = vi.fn(async () => Result.ok(undefined));
  const navigateByUrl = vi.fn(async () => true);
  TestBed.configureTestingModule({
    providers: [
      { provide: AccountStateService, useValue: { principal, sessionDenied } },
      { provide: AUTH_SESSION_PORTS, useValue: { signOut } },
      { provide: Router, useValue: { navigateByUrl, url: '/account' } },
    ],
  });
  TestBed.inject(SessionExpiryService);
  TestBed.tick();
  return { principal, sessionDenied, signOut, navigateByUrl };
}

describe('SessionExpiryService', () => {
  it('signs out immediately when access to the signed-in profile is revoked', async () => {
    const { sessionDenied, signOut, navigateByUrl } = harness();
    expect(signOut).not.toHaveBeenCalled();
    sessionDenied.set(true);
    TestBed.tick();
    await Promise.resolve();
    expect(signOut).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledWith('/auth');
  });

  it('does not redirect a new session when an earlier sign-out finishes', async () => {
    const { principal, sessionDenied, signOut, navigateByUrl } = harness();
    sessionDenied.set(true);
    TestBed.tick();
    sessionDenied.set(false);
    principal.set(principalFixture.client(UserId.of('next')));
    TestBed.tick();
    await Promise.resolve();
    expect(signOut).toHaveBeenCalledOnce();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });
});
