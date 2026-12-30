import { EnvironmentProviders, Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import { CATALOG_PORTS, FLAGS_PORTS } from '@creativo/infrastructure/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import type { CatalogReadPorts } from '@creativo/domains/catalog/ports';
import {
  barberFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import { SiteMenuComponent } from './site-menu';
import { provideShellUiWords } from '../ui-words/ui-words.provider';

/** Local fixture — kept independent of `landing`'s shared test-i18n
 *  provider so this spec (now in `shell`) never depends back on `landing`
 *  (which itself depends on `shell` for this very component). */
const bg: Translation = {
  shell: { ui: { close: 'Затвори', confirm: 'Готово' } },
  landing: {
    nav: { primary: 'Навигация', close: 'Затвори', account: 'Моят акаунт' },
    menu: {
      bookings: 'Моите резервации',
      openPositions: 'Отворени позиции',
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

/*
 * THE VISITOR'S MENU (owner, 2026-12-21): the public pages' ☰. Signed in
 * there is no such menu — the tab bar is the way around and «Профил» holds
 * what it held (`profile-menu.spec.ts`).
 */
describe('SiteMenuComponent', () => {
  async function render(inputs: {
    open: boolean;
    flags?: readonly FlagName[];
    /** The stored catalogue the site anchors follow — a fresh project's unless given. */
    catalog?: CatalogReadPorts;
  }) {
    await TestBed.configureTestingModule({
      imports: [SiteMenuComponent],
      providers: [
        provideRouter([]),
        {
          provide: FLAGS_PORTS,
          useValue: memoryFlagsPorts(
            inputs.flags ?? [FlagName.LoyaltySelfView],
          ),
        },
        ...provideTestI18n(),
        // The design system's words, as the app's root hands them over.
        provideShellUiWords(),
        // Which landing sections the site rows link to.
        {
          provide: CATALOG_PORTS,
          useValue: inputs.catalog ?? memoryCatalogReadPorts(),
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SiteMenuComponent);
    fixture.componentRef.setInput('open', inputs.open);
    for (let pass = 0; pass < 2; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    return fixture;
  }

  it('offers the visitor booking, the account behind sign-in and the site — nothing of a signed-in person’s', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    expect(
      [...host.querySelectorAll('.cr-menu a')].map((link) =>
        link.getAttribute('href'),
      ),
    ).toEqual([
      '/book',
      '/auth?redirect=%2Faccount%2Fappointments',
      '/auth?redirect=%2Faccount',
      '/auth?redirect=%2Faccount%2Floyalty',
      '/auth?redirect=%2Faccount%2Fachievements',
      '/auth?redirect=%2Faccount%2Fnotifications',
      '/careers',
    ]);
    expect(host.querySelector('[data-testid="menu-sign-out"]')).toBeNull();
    expect(host.querySelector('[data-testid="menu-identity"]')).toBeNull();
  });

  it('draws nothing while closed', async () => {
    const fixture = await render({ open: false });
    expect(
      fixture.nativeElement.querySelector('[data-testid="site-menu"]'),
    ).toBeNull();
  });

  it('offers sign-in for the account but no unavailable destinations', async () => {
    const fixture = await render({
      open: true,
      flags: [FlagName.ClientProfile],
    });
    const host: HTMLElement = fixture.nativeElement;
    const account = host.querySelector('[data-testid="menu-account"]');
    expect(account?.textContent).toContain('Моят акаунт');
    expect(account?.getAttribute('href')).toBe('/auth?redirect=%2Faccount');
    expect(
      host.querySelector('[data-testid="menu-client-loyalty"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="menu-client-achievements"]'),
    ).toBeNull();
  });

  it('renders the book CTA as a PROMINENT list row anchor with a LEADING calendar glyph', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    const cta = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-book"]',
    );
    expect(cta).not.toBeNull();
    // The CTA IS a list row (owner ruling: same shape as the rows below,
    // filled with primary): ui-list-row stamps data-variant="prominent"
    // (primary fill + on-primary ink + standalone radius, list-row.css)
    // and the 52px large row box; the anchor row form is full-width
    // by contract (a.ui-list-row { inline-size: 100% }).
    expect(cta!.classList.contains('ui-list-row')).toBe(true);
    expect(cta!.getAttribute('data-variant')).toBe('prominent');
    expect(cta!.getAttribute('data-size')).toBe('large');
    // Hover/press ride the ONE shared interactive grammar, not a local one.
    expect(cta!.hasAttribute('data-interactive')).toBe(true);
    // SwiftUI Label semantics — the icon LEADS the title text, in the
    // leading slot at the same ladder step as the row glyphs below.
    const glyph = cta!.firstElementChild;
    expect(glyph?.tagName.toLowerCase()).toBe('ui-icon');
    expect(glyph?.hasAttribute('uileading')).toBe(true);
    // The row draws its leading glyph at the medium step (list-row.css);
    // the glyph writes no step of its own.
    expect(glyph?.hasAttribute('data-scale')).toBe(false);
    expect(cta!.textContent).toContain('Запази час');
    // No CTA-local styling classes — the row variant owns the look.
    expect(cta!.querySelector('.cr-menu__glyph')).toBeNull();
  });

  it('keeps every menu glyph on exactly two icon-ladder rungs: leading = medium (20px), trailing lock = small (16px) + slot ink', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    // The px-sized local classes are gone entirely.
    expect(host.querySelector('.cr-menu__glyph')).toBeNull();
    expect(host.querySelector('.cr-menu__trail')).toBeNull();

    // Leading glyphs (rows AND the book CTA) sit on the list-row leading
    // step of the fixed ladder, 20px, which the row draws (list-row.css):
    // each is the row's own leading glyph and writes no step of its own.
    const leading = host.querySelectorAll('.ui-list-row ui-icon[uileading]');
    expect(leading.length).toBeGreaterThan(0);
    for (const icon of Array.from(leading)) {
      expect(icon.parentElement?.classList.contains('ui-list-row')).toBe(true);
      expect(icon.hasAttribute('data-scale')).toBe(false);
    }

    // Guest trailing locks are status accessories: uiImageScale="small" → 16px;
    // secondary ink comes from the list-row [uiTrailing] slot contract.
    const trails = host.querySelectorAll(
      '.ui-list-row ui-icon[uitrailing][data-name="auth.locked"]',
    );
    // Bookings, account, loyalty, achievements, notifications — every account
    // row is guest-locked, so a signed-out menu shows five locks.
    expect(trails.length).toBe(5);
    for (const icon of Array.from(trails)) {
      expect(icon.getAttribute('data-scale')).toBe('small');
    }
  });

  it('keeps list-row labels on regular foreground ink via the data-interactive anchor contract', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    // The global bare-anchor accent rule (apps/web/src/styles.css) excludes
    // a[data-interactive] and a.ui-button — every menu anchor must fall in
    // one of those buckets so labels render at --sys-color-foreground.
    const anchors = host.querySelectorAll<HTMLAnchorElement>('.cr-menu a');
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of Array.from(anchors)) {
      const excluded =
        a.hasAttribute('data-interactive') || a.classList.contains('ui-button');
      expect(excluded).toBe(true);
    }
  });

  it('draws every chip of the preferences row as the gray chip, said once for the row', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;
    const chips = ['landing-locale-toggle', 'landing-theme-toggle'].map((id) =>
      host.querySelector(`[data-testid="${id}"]`),
    );
    for (const chip of chips) {
      expect(chip).not.toBeNull();
      expect(chip!.getAttribute('data-button-style')).toBe('bordered');
      expect(chip!.getAttribute('data-control-size')).toBe('regular');
      // One ink across the row: never an orange chip beside gray ones.
      expect(chip!.getAttribute('data-tint')).toBe('neutral');
      expect(chip!.hasAttribute('uitint')).toBe(false);
      expect(chip!.hasAttribute('uibuttonstyle')).toBe(false);
      expect(chip!.hasAttribute('uicontrolsize')).toBe(false);
    }
  });

  it('guest-locks the notifications row like its siblings', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-notifications"]',
    );
    expect(row!.getAttribute('href')).toBe(
      '/auth?redirect=%2Faccount%2Fnotifications',
    );
  });

  it('ends every row that pushes a page of its own in the disclosure ›, and no other', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;
    // ≙ a NavigationLink in a List (ruling I27: `nav.disclosure` means
    // «goes to a new page»): a router row in a list draws it itself (A.13)
    // as its last mark, hidden from a reader — once, since the menu writes
    // none of its own.
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.ui-list-row')];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const chevrons = row.querySelectorAll(
        ':scope > ui-icon[data-name="nav.disclosure"]',
      );
      const pushes =
        !row.getAttribute('href')?.startsWith('/#') &&
        row.getAttribute('data-variant') !== 'prominent' &&
        row.getAttribute('data-testid') !== 'menu-book';
      expect(chevrons.length, row.getAttribute('href') ?? '').toBe(
        pushes ? 1 : 0,
      );
      const [chevron] = chevrons;
      if (chevron) {
        expect(chevron.classList).toContain('ui-list-row__disclosure');
        expect(chevron.getAttribute('aria-hidden')).toBe('true');
        expect(row.lastElementChild).toBe(chevron);
      }
    }
  });

  it('ends a guest’s locked row in its lock, then the row’s one disclosure', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector<HTMLElement>(
      '[data-testid="menu-notifications"]',
    )!;
    const marks = [...row.querySelectorAll(':scope > ui-icon[data-name]')].map(
      (icon) => icon.getAttribute('data-name'),
    );
    expect(marks.slice(-2)).toEqual(['auth.locked', 'nav.disclosure']);
  });

  describe('the site anchors', () => {
    function anchors(host: HTMLElement): readonly (string | null)[] {
      return [...host.querySelectorAll('a[href^="/#"]')].map((link) =>
        link.getAttribute('href'),
      );
    }

    it('links no landing section while nothing is stored, and keeps the careers row', async () => {
      const fixture = await render({ open: true });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual([]);
      expect(host.querySelector('a[href="/careers"]')).not.toBeNull();
    });

    it('links the team, the services and the shops once each is stored — and never «Нашата работа»', async () => {
      const fixture = await render({
        open: true,
        catalog: memoryCatalogReadPorts({
          barbers: [barberFixture()],
          services: [serviceFixture()],
          locations: [locationFixture()],
        }),
      });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual(['/#team', '/#services', '/#visit']);
    });

    it('leaves the services out while the barbers who perform them are not public', async () => {
      const fixture = await render({
        open: true,
        catalog: memoryCatalogReadPorts({
          services: [serviceFixture()],
          locations: [locationFixture()],
        }),
      });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual(['/#visit']);
    });
  });
});
