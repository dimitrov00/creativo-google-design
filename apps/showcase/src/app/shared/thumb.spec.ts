import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CATALOG } from '@creativo/showcase/catalog/navigation';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScThumb, THUMB_SLUGS, slugOf } from './thumb';

/** Every page the components index shows as a tile. */
const TILES = CATALOG.filter((group) => group.components).flatMap((group) =>
  group.entries.map((entry) => slugOf(entry.path)),
);

describe('sc-thumb', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('has a thumbnail for every tile of the components index', () => {
    expect(TILES.filter((slug) => !THUMB_SLUGS.has(slug))).toEqual([]);
  });

  it('keeps no thumbnail for a page the index no longer has', () => {
    expect([...THUMB_SLUGS].filter((slug) => !TILES.includes(slug))).toEqual(
      [],
    );
  });

  it.each(TILES)('draws something for %s', async (slug) => {
    const fixture = TestBed.createComponent(ScThumb);
    fixture.componentRef.setInput('scSlug', slug);
    fixture.detectChanges();
    await fixture.whenStable();
    const subject = (fixture.nativeElement as HTMLElement).querySelector(
      '.sc-thumb__subject',
    );
    expect(subject?.childElementCount ?? 0).toBeGreaterThan(0);
  });

  it('is a picture: inert, and hidden from assistive technology', async () => {
    const fixture = TestBed.createComponent(ScThumb);
    fixture.componentRef.setInput('scSlug', 'button');
    fixture.detectChanges();
    await fixture.whenStable();
    const frame = (fixture.nativeElement as HTMLElement).querySelector(
      '.sc-thumb',
    );
    expect(frame?.hasAttribute('inert')).toBe(true);
    expect(frame?.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['rich-text', 'ui-rich-text', 'За ролята', 'About the role'],
    ['text-editor', 'ui-text-editor', 'Удебелен', 'Bold'],
  ])(
    'draws the %s sample in the samples’ language, out of the word swap’s reach',
    async (slug, tag, bg, en) => {
      const samples = TestBed.inject(SampleLanguage);
      try {
        samples.set('bg');
        const fixture = TestBed.createComponent(ScThumb);
        fixture.componentRef.setInput('scSlug', slug);
        fixture.detectChanges();
        await fixture.whenStable();
        const sample = (fixture.nativeElement as HTMLElement).querySelector(
          tag,
        );
        expect(sample?.hasAttribute('data-sc-verbatim')).toBe(true);
        expect(sample?.textContent).toContain(bg);
        samples.set('en');
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 50));
        fixture.detectChanges();
        const again = (fixture.nativeElement as HTMLElement).querySelector(tag);
        expect(again?.textContent).toContain(en);
        expect(again?.textContent).not.toContain(bg);
      } finally {
        samples.set('bg');
      }
    },
  );
});
