import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CATALOG } from '@creativo/showcase/catalog/navigation';
import { ELEMENT_PAGE_INDEX } from '@creativo/showcase/catalog/element-pages.index.generated';
import { appRoutes } from '../app.routes';

/** The pages written from a docs file: `examples/examples.spec.ts` makes those. */
const GENERATED = new Set(
  Object.values(ELEMENT_PAGE_INDEX).map((page) => page.path),
);

/**
 * Every hand-written component page of the catalogue, by its route without
 * the slash.
 */
const PAGES = CATALOG.filter((group) => group.components)
  .flatMap((group) => group.entries)
  .filter((entry) => !GENERATED.has(entry.path))
  .map((entry) => entry.path.slice(1));

/**
 * `nx typecheck` does not compile templates, so a page whose markup no
 * longer matches an element only failed in a build. Every page of the
 * catalogue is made here: a wrong input, a missing import or a selector
 * that is gone fails by the page's own name.
 */
describe('component pages', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it.each(PAGES)('renders %s', async (path) => {
    const route = appRoutes.find((candidate) => candidate.path === path);
    if (route?.loadComponent === undefined) {
      throw new Error(`no route for ${path}`);
    }
    const page = (await route.loadComponent()) as Type<unknown>;
    const fixture = TestBed.createComponent(page);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h1')?.textContent?.trim()).not.toBe('');
  });
});
