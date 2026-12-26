import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { EnvironmentProviders, Injectable } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import {
  AUTH_SESSION_PORTS,
  PROFILE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { FIREBASE_AUTH } from '@creativo/infrastructure/firebase-app';
import {
  memoryAuthSessionPorts,
  memoryProfilePorts,
} from '@creativo/domains/identity/testing';
import { App } from './app';

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      fallbackLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        ...provideTestI18n(),
        // Nobody signed in: the session double's anonymous principal.
        { provide: AUTH_SESSION_PORTS, useValue: memoryAuthSessionPorts() },
        // No account signed in: an empty profile store.
        { provide: PROFILE_PORTS, useValue: memoryProfilePorts(new Map()) },
        // E2eSignInHookService (wired while the emulators are on — the
        // default environment this spec builds with) injects FIREBASE_AUTH
        // just to stash a window hook — never called in this spec, so an
        // opaque stand-in is enough.
        { provide: FIREBASE_AUTH, useValue: {} },
      ],
    }).compileComponents();
  });

  it('mounts the router outlet', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('router-outlet')).not.toBeNull();
  });

  it('registers a passive touchstart listener on the document', () => {
    // iOS Safari shows `:active` on a tap only while one is registered.
    const listen = vi.spyOn(document, 'addEventListener');
    try {
      TestBed.createComponent(App);
      expect(listen).toHaveBeenCalledWith('touchstart', expect.any(Function), {
        passive: true,
      });
    } finally {
      listen.mockRestore();
    }
  });
});
