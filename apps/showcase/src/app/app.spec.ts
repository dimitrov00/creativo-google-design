import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { CATALOG_ENTRIES } from './catalog/navigation';
import { appRoutes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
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

  it('renders the shell: the bar, the navigation, the search and the toggles', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('ui-toolbar')).not.toBeNull();
    expect(host.querySelectorAll('nav[aria-label="Sections"] a').length).toBe(
      5,
    );
    expect(host.querySelector('[data-testid="open-search"]')).not.toBeNull();
    expect(
      host.querySelector('[data-testid="design-system-toggles"]'),
    ).not.toBeNull();
    expect(host.querySelector('main#content')).not.toBeNull();
  });

  it('lists every page of the catalogue in the navigation tree', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const links = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'sc-sidebar nav a',
      ),
    ].map((link) => link.getAttribute('href') ?? '');

    // Every page of the catalogue, and nothing else but the chapters' own
    // landing pages.
    expect(
      CATALOG_ENTRIES.map((entry) => entry.path).filter(
        (path) => !links.includes(path),
      ),
    ).toEqual([]);
    expect(
      links.filter(
        (path) =>
          !path.startsWith('/chapter/') &&
          !CATALOG_ENTRIES.some((entry) => entry.path === path),
      ),
    ).toEqual([]);
  });

  it('opens only the chapters above the page being read', async () => {
    window.localStorage.setItem('showcase-nav-open', '[]');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const folds = [...host.querySelectorAll('.sc-side__fold')];

    expect(folds.length).toBeGreaterThan(0);
    // On the overview nothing is above the page: every chapter is shut,
    // and a shut chapter's rows are out of reach.
    expect(folds.every((fold) => fold.hasAttribute('inert'))).toBe(true);

    // Every chapter has a page of its own, so each opens by its chevron.
    const [chapter] = host.querySelectorAll<HTMLButtonElement>(
      'button.sc-side__chevron',
    );
    chapter?.click();
    fixture.detectChanges();
    expect(chapter?.getAttribute('aria-expanded')).toBe('true');
    expect(folds[0]?.hasAttribute('inert')).toBe(false);
    window.localStorage.removeItem('showcase-nav-open');
  });

  it('has a route for every page the catalogue names', () => {
    const routed = appRoutes.map((route) => `/${route.path ?? ''}`);
    expect(
      CATALOG_ENTRIES.map((entry) => entry.path).filter(
        (path) => !routed.includes(path),
      ),
    ).toEqual([]);
  });

  it('lists every routed page but the generated reference entries in the catalogue', () => {
    const listed = CATALOG_ENTRIES.map((entry) => entry.path);
    expect(
      appRoutes
        // A redirect (the old tokens address) is not a page.
        .filter((route) => route.redirectTo === undefined)
        .map((route) => `/${route.path ?? ''}`)
        .filter((path) => !path.includes(':') && !listed.includes(path)),
    ).toEqual([]);
  });
});
