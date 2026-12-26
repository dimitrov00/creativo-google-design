import { EnvironmentProviders, Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import { FinishProfileRow } from './finish-profile-row';
import { OnboardingStepHint } from './onboarding-link';
import { SessionIdentityService } from './session-identity.service';

type Completion = { readonly done: number; readonly total: number } | null;

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg'],
      defaultLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

function render(completion: Completion): HTMLElement {
  TestBed.configureTestingModule({
    imports: [FinishProfileRow],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      {
        provide: SessionIdentityService,
        useValue: {
          completion: signal(completion),
          nextOpenStep: signal(OnboardingStepHint.Birthday),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(FinishProfileRow);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('FinishProfileRow', () => {
  it('is one link to the step still open: the bare ring, the title, how far along', () => {
    const row = render({ done: 2, total: 4 }).querySelector<HTMLAnchorElement>(
      'a[data-testid="finish-profile"]',
    );
    expect(row?.getAttribute('href')).toBe(
      '/onboarding?phase=personalize&step=birthday',
    );
    // The list row draws both lines: this one sets no type of its own.
    expect(row?.querySelector('[uiSubtitle]')?.textContent).toContain(
      'account.completion.progress',
    );
    expect(row?.querySelector('[uiText]')).toBeNull();
    const ring = row?.querySelector<HTMLElement>('ui-progress-ring');
    expect(ring?.style.getPropertyValue('--ui-progress-ring-value')).toBe(
      '0.5',
    );
    // It leads the row itself (owner, 2026-12-22: no square round it), and
    // the words say what it draws, so it is hidden from a reader.
    expect(ring?.parentElement).toBe(row);
    expect(ring?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws nothing while the answer loads and once the profile is complete', () => {
    expect(render(null).childElementCount).toBe(0);
  });
});
