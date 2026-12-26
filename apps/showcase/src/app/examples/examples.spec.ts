import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CATALOG_ENTRIES } from '@creativo/showcase/catalog/navigation';
import { SC_ELEMENT_CONTEXTS } from '@creativo/showcase/catalog/context-looks';
import {
  ELEMENT_PAGE_INDEX,
  ELEMENT_PAGE_SLUGS,
} from '@creativo/showcase/catalog/element-pages.index.generated';
import { ELEMENT_PAGE_LOADERS } from '@creativo/showcase/catalog/element-pages.loaders.generated';
import { UI_ELEMENTS } from '@creativo/showcase/catalog/ui-elements.generated';
import { ScAnatomy } from '@creativo/showcase/shared/anatomy';
import { appRoutes } from '../app.routes';

/**
 * The pages written from a docs file beside an element (`pnpm ui:docs`).
 * The generator holds the words and the files to each other; what only a
 * rendered page can show is held here, through the page's real route:
 *
 * - the page is made at all (`nx typecheck` does not compile a template, so
 *   an example whose markup no longer matches its element fails here, by
 *   the page's name);
 * - every example draws an element the page documents — an example that
 *   lost its subject in a refactor documents nothing;
 * - the anatomy diagram places every piece the docs file names (a class
 *   renamed inside `libs/ui` would quietly drop a number);
 * - the page has a place in the catalogue, or nothing links to it.
 */
describe('pages written from docs files', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(appRoutes)] });
    // What is drawn is checked here, never motion: with motion on, an
    // element that animates holds the test until it settles.
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      query.includes('prefers-reduced-motion')
        ? ({ ...matchMedia(query), matches: true } as MediaQueryList)
        : matchMedia(query),
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it('are at least the three of the pilot', () => {
    expect(ELEMENT_PAGE_SLUGS.length).toBeGreaterThanOrEqual(3);
  });

  it.each(ELEMENT_PAGE_SLUGS)('%s has a place in the catalogue', (slug) => {
    const { path } = ELEMENT_PAGE_INDEX[slug];
    expect(CATALOG_ENTRIES.filter((entry) => entry.path === path)).toHaveLength(
      1,
    );
  });

  it.each(ELEMENT_PAGE_SLUGS)(
    '%s renders, and each example draws an element the page documents',
    async (slug) => {
      const content = await ELEMENT_PAGE_LOADERS[slug]();
      const { docs } = content;
      const harness = await RouterTestingHarness.create(docs.path);
      harness.detectChanges();
      await harness.fixture.whenStable();
      const host = harness.routeNativeElement as HTMLElement;

      expect(host.querySelector('h1')?.textContent?.trim()).toBe(docs.title);

      // The page's elements and their pieces, as CSS: an element's Angular
      // selector is one (`button[uiButton], a[uiButton]`, `ui-menu`).
      const subjects = UI_ELEMENTS.filter(
        (element) =>
          docs.elements.includes(element.name) ||
          (element.partOf !== null && docs.elements.includes(element.partOf)),
      )
        .map((element) => element.selector)
        .join(', ');

      for (const example of docs.examples) {
        const section = host.querySelector(`[id="${example.id}"]`);
        expect(section, `the section of ${example.id}`).not.toBeNull();
      }
      const mounted = [...host.querySelectorAll('.sc-example')];
      const drawn =
        docs.examples.length +
        (docs.anatomy === undefined ? 0 : 1) +
        (docs.doDont === undefined ? 0 : 2) +
        (docs.contexts === undefined ? 0 : 1);
      expect(mounted).toHaveLength(drawn);
      // «In context»: its section, and the table the generator read from
      // the element's context file, one row per context. A container's is
      // «What it gives its content»: the table its strip reads at run time,
      // a row per element that takes a look from where it stands.
      const gives = docs.contexts?.gives === true;
      const inContext = host.querySelector(
        `[id="${gives ? 'what-it-gives-its-content' : 'in-context'}"]`,
      );
      expect(inContext !== null).toBe(docs.contexts !== undefined);
      if (docs.contexts !== undefined && !gives) {
        expect(inContext?.querySelectorAll('tbody tr').length).toBe(
          content.contexts?.rows.length,
        );
      }
      if (gives) {
        const tables = inContext?.querySelectorAll('sc-gives-table') ?? [];
        expect(tables.length).toBeGreaterThan(0);
        for (const table of tables) {
          expect(table.textContent).toContain('Context');
          expect(
            table.querySelectorAll('tbody tr').length,
            'what it says, then every element',
          ).toBe(4 + SC_ELEMENT_CONTEXTS.length);
        }
      }
      for (const example of mounted) {
        expect(
          example.querySelector(subjects),
          `${example.firstElementChild?.tagName.toLowerCase()} draws none of ${docs.elements.join(', ')}`,
        ).not.toBeNull();
      }

      const diagrams = harness.fixture.debugElement.queryAll(
        By.directive(ScAnatomy),
      );
      expect(diagrams).toHaveLength(docs.anatomy === undefined ? 0 : 1);
      for (const diagram of diagrams) {
        const anatomy = diagram.componentInstance as ScAnatomy;
        const figure = diagram.nativeElement as HTMLElement;
        expect(anatomy.missing()).toEqual([]);
        expect(figure.querySelectorAll('.sc-anatomy__pin')).toHaveLength(
          docs.anatomy?.parts.length ?? 0,
        );
      }
    },
  );
});
