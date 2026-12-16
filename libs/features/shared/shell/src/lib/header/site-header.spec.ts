import { EnvironmentProviders, Injectable } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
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
import { AuthClaims, AuthStage, Principal } from '@core/components';
import { UserId } from '@core/primitives';
import {
  locationFixture,
  memoryAppointmentReadPorts,
  memoryAuthSessionPorts,
  memoryAvatarPorts,
  memoryCatalogReadPorts,
  memoryClockPorts,
  memoryDefaultLocationPorts,
  memoryInboxPorts,
  memoryLocationLoadPorts,
  memoryProfilePorts,
  memoryStaffPermissionsStreamPorts,
  memoryProgramsWorld,
} from '@core/testing';
import { SiteMenuComponent } from '../menu/site-menu';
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

  /**
   * Signed in, the account face IS the trigger (≙ a toolbar item with
   * `.sharedBackgroundVisibility(.hidden)`): the button draws no chrome of
   * its own while the face shows. A guest's ☰ and the open menu's ✕ wear
   * the bar's chrome.
   */
  describe('the trigger’s shared chrome', () => {
    async function trigger(
      fixture: ComponentFixture<SiteHeaderComponent>,
    ): Promise<HTMLButtonElement> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      const button = host.querySelector<HTMLButtonElement>(
        '[data-testid="nav-menu-trigger"]',
      );
      if (!button) throw new Error('the header draws no menu trigger');
      return button;
    }

    it('drops it while the signed-in face is the button, and wears it again for the ✕', async () => {
      const fixture = await configure(active(['client']));
      const button = await trigger(fixture);

      expect(button.querySelector('ui-avatar')).not.toBeNull();
      expect(button.getAttribute('data-shared-background')).toBe('hidden');

      button.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(button.querySelector('ui-avatar')).toBeNull();
      expect(button.hasAttribute('data-shared-background')).toBe(false);
    });

    it('keeps it for a guest’s menu glyph', async () => {
      const button = await trigger(await configure());

      expect(button.querySelector('ui-avatar')).toBeNull();
      expect(button.hasAttribute('data-shared-background')).toBe(false);
    });
  });

  /**
   * The header owns the menu and hands it the session's three flags off the
   * one shared identity read model — `isAuthed`, `isStaffMember` and, since
   * client-card revision 3 (§3.17), `isAdmin`: the admin pair the menu's
   * «Лоялност» entry follows.
   */
  describe('what it hands the menu', () => {
    async function settled(fixture: ComponentFixture<SiteHeaderComponent>) {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.debugElement.query(By.directive(SiteMenuComponent))
        .componentInstance as SiteMenuComponent;
    }

    it('flags the admin pair for the menu — an admin is staff too', async () => {
      const menu = await settled(await configure(active(['admin'])));

      expect(menu.isAuthed()).toBe(true);
      expect(menu.isStaffMember()).toBe(true);
      expect(menu.isAdmin()).toBe(true);
      expect(menu.readsAnalytics()).toBe(true);
      // The owner reaches the team.
      expect(menu.opensTeam()).toBe(true);
    });

    it('keeps a barber out of the pair', async () => {
      const menu = await settled(await configure(active(['barber'])));

      expect(menu.isAuthed()).toBe(true);
      expect(menu.isStaffMember()).toBe(true);
      expect(menu.isAdmin()).toBe(false);
      // A barber reads their own analytics.
      expect(menu.readsAnalytics()).toBe(true);
      // …and edits their own profile only: the Team page is not theirs.
      expect(menu.opensTeam()).toBe(false);
    });

    it('keeps a receptionist away from the analytics row', async () => {
      const menu = await settled(await configure(active(['receptionist'])));
      expect(menu.isStaffMember()).toBe(true);
      expect(menu.readsAnalytics()).toBe(false);
    });

    it('hands a guest none of the three', async () => {
      const menu = await settled(await configure());

      expect(menu.isAuthed()).toBe(false);
      expect(menu.isStaffMember()).toBe(false);
      expect(menu.isAdmin()).toBe(false);
      expect(menu.readsAnalytics()).toBe(false);
    });

    it('opens, on the trigger, a menu holding the admin entry for an admin', async () => {
      const fixture = await configure(active(['admin']));
      await settled(fixture);
      const host: HTMLElement = fixture.nativeElement;

      host
        .querySelector<HTMLButtonElement>('[data-testid="nav-menu-trigger"]')!
        .click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(host.querySelector('[data-testid="site-menu"]')).not.toBeNull();
      const row = host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-admin-loyalty"]',
      );
      expect(row).not.toBeNull();
      expect(row!.getAttribute('href')).toBe('/admin/loyalty/rhythm');
    });
  });
});
