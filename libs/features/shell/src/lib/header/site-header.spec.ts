import { EnvironmentProviders, Injectable } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  PROFILE_PORTS,
  STAFF_PERMISSIONS_PORTS,
} from '@creativo/infrastructure/port-tokens';
import {
  AuthClaims,
  AuthStage,
  Principal,
} from '@creativo/domains/identity/components';
import { UserId } from '@creativo/domains/foundation/primitives';
import { locationFixture } from '@creativo/domains/booking/testing';
import {
  memoryAppointmentReadPorts,
  memoryStaffPermissionsStreamPorts,
} from '@creativo/domains/scheduling/testing';
import {
  memoryAuthSessionPorts,
  memoryProfilePorts,
} from '@creativo/domains/identity/testing';
import {
  memoryAvatarPorts,
  memoryClockPorts,
} from '@creativo/domains/contracts/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { SiteHeaderComponent } from './site-header';

const ANONYMOUS_PRINCIPAL = Principal.anonymous();

/** An active session holding these claims — read as the session reads a token. */
function active(roles: readonly string[]): Principal {
  return Principal.fromClaims({
    userId: UserId.of('user_1'),
    claims: AuthClaims.fromToken({
      tenantId: 'tenant_1',
      stage: AuthStage.Active,
      roles,
    }),
  });
}

const bg: Translation = {
  landing: {
    nav: {
      login: 'Вход',
      menu: 'Меню',
      close: 'Затвори',
      primary: 'Навигация',
      account: 'Моят акаунт',
    },
    menu: {
      bookings: 'Моите резервации',
      rewards: 'Моите награди',
      staffDay: 'График',
      loyaltyAdmin: 'Лоялност',
    },
    hero: { cta: 'Запази час' },
    footer: {
      nav: {
        work: 'Нашата работа',
        team: 'Екип',
        services: 'Услуги',
        visit: 'Посети ни',
      },
    },
  },
};

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of(bg);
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

async function configure(
  /** Who is signed in — a guest unless said otherwise. */
  principal: Principal = ANONYMOUS_PRINCIPAL,
): Promise<ComponentFixture<SiteHeaderComponent>> {
  // `ThemeService` defaults to 'dark' whenever `<html data-theme>` isn't
  // explicitly stamped 'light' (the pre-paint boot script's job, absent in
  // this jsdom environment) — and dark mode always gets the white wordmark
  // regardless of solid/float, by the component's own documented rule.
  // Stamp 'light' so these assertions isolate the `uiOverHero` behavior
  // instead of tripping over that unrelated default.
  document.documentElement.setAttribute('data-theme', 'light');

  await TestBed.configureTestingModule({
    imports: [SiteHeaderComponent],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      // Which landing sections the menu links to (`SiteSectionsService`).
      { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      // The session (principal, name + channel for the identity portrait).
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({
          principals$: new BehaviorSubject<Principal>(principal),
        }),
      },
      // The menu's schedule row names the default location's shop day.
      {
        provide: LOCATION_LOAD_PORTS,
        useValue: memoryLocationLoadPorts(
          memoryProgramsWorld({ locations: [locationFixture()] }),
        ),
      },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
      // …and reads the injected clock for that day.
      { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      // The trigger's account circle reads its photo off the shared
      // session identity (no avatar uploaded).
      { provide: AVATAR_PORTS, useValue: memoryAvatarPorts() },
      {
        provide: PROFILE_PORTS,
        useValue: memoryProfilePorts(new Map()),
      },
      // The owner's cells, every default: the menu's «Анализи» row follows
      // the `ANALYTICS` capability (`StaffAccessService`).
      {
        provide: STAFF_PERMISSIONS_PORTS,
        useValue: memoryStaffPermissionsStreamPorts(),
      },
      // The menu's bookings row counts upcoming visits, and its
      // notifications row counts unread ones.
      {
        provide: INBOX_PORTS,
        useValue: memoryInboxPorts(new Map()),
      },
      {
        provide: APPOINTMENT_READ_PORTS,
        useValue: memoryAppointmentReadPorts([]),
      },
    ],
  }).compileComponents();

  return TestBed.createComponent(SiteHeaderComponent);
}

describe('SiteHeaderComponent', () => {
  it('floats transparent with the wordmark on-media by default (uiOverHero unset, no scroll)', async () => {
    const fixture = await configure();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const header = host.querySelector('[data-testid="site-header"]');
    expect(header?.getAttribute('data-view')).toBe('float');
    // The wordmark is the registry's `ui-logo` (currentColor path data);
    // its ink over the hero is the CSS's job, keyed on data-view.
    const logo = header?.querySelector('.cr-header__brand ui-logo');
    expect(logo?.querySelector('svg.ui-logo__mark path')).not.toBeNull();
    expect(header?.querySelector('.cr-header__brand img')).toBeNull();
    // Over the hero both bar buttons are glass on the media, said once on
    // their stack.
    for (const id of ['site-login-pill', 'nav-menu-trigger']) {
      const button = header?.querySelector(`[data-testid="${id}"]`);
      expect(button?.getAttribute('data-button-style')).toBe('glass');
      expect(button?.hasAttribute('data-on-media')).toBe(true);
    }
  });

  it('is permanently solid, wordmark in the bar ink, when uiOverHero is false, even unscrolled', async () => {
    const fixture = await configure();
    fixture.componentRef.setInput('uiOverHero', false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const header = host.querySelector('[data-testid="site-header"]');
    expect(header?.getAttribute('data-view')).toBe('solid');
    expect(
      header?.querySelector('.cr-header__brand ui-logo svg.ui-logo__mark'),
    ).not.toBeNull();
    // On the solid bar both buttons take the bar's look (≙ a ToolbarItem):
    // the gray chip, every glyph in one ink — never the accent wash.
    for (const id of ['site-login-pill', 'nav-menu-trigger']) {
      const button = header?.querySelector(`[data-testid="${id}"]`);
      expect(button?.getAttribute('data-ui-context')).toBe('topBar');
      expect(button?.getAttribute('data-button-style')).toBe('bordered');
      expect(button?.getAttribute('data-tint')).toBe('neutral');
      expect(button?.getAttribute('data-control-size')).toBe('regular');
      expect(button?.hasAttribute('data-on-media')).toBe(false);
    }
  });

  /*
   * Signed in, a public page's header holds the person's face, which leads
   * home (owner, 2026-12-21): no menu — the tab bar is the way around, and
   * «Профил» holds what the menu held. The face IS the button (≙ a toolbar
   * item with `.sharedBackgroundVisibility(.hidden)`).
   */
  describe('for a signed-in person', () => {
    async function settled(principal: Principal): Promise<HTMLElement> {
      const fixture = await configure(principal);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement;
    }

    it('draws the face, chromeless, named and leading to the person’s home — and no menu', async () => {
      const host = await settled(active(['client']));
      const face = host.querySelector<HTMLAnchorElement>(
        '[data-testid="site-home-face"]',
      );

      expect(face?.getAttribute('href')).toBe('/account');
      expect(face?.querySelector('ui-avatar')).not.toBeNull();
      expect(face?.getAttribute('data-shared-background')).toBe('hidden');
      expect(face?.textContent).toContain('Моят акаунт');
      expect(host.querySelector('[data-testid="nav-menu-trigger"]')).toBeNull();
      expect(host.querySelector('[data-testid="site-login-pill"]')).toBeNull();
      expect(host.querySelector('cr-site-menu')).toBeNull();
    });

    it('leads whoever works the book to the schedule, and a content manager to the programs', async () => {
      const barber = await settled(active(['barber']));
      expect(
        barber
          .querySelector('[data-testid="site-home-face"]')
          ?.getAttribute('href'),
      ).toBe('/staff/schedule');

      TestBed.resetTestingModule();
      const editor = await settled(active(['content_manager']));
      expect(
        editor
          .querySelector('[data-testid="site-home-face"]')
          ?.getAttribute('href'),
      ).toBe('/admin/programs');
    });
  });

  describe('for a visitor', () => {
    it('opens the visitor’s menu on the ☰, which wears the bar’s chrome', async () => {
      const fixture = await configure();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      const trigger = host.querySelector<HTMLButtonElement>(
        '[data-testid="nav-menu-trigger"]',
      )!;
      expect(trigger.querySelector('ui-avatar')).toBeNull();
      expect(trigger.hasAttribute('data-shared-background')).toBe(false);

      trigger.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('[data-testid="site-menu"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="site-home-face"]')).toBeNull();
    });
  });
});
