import { TestBed } from '@angular/core/testing';
import type { MediaResolvePorts } from '@creativo/domains/contracts/ports';
import { MEDIA_RESOLVE_PORTS } from '@creativo/infrastructure/port-tokens';
import {
  CATALOG_ART,
  NO_CATALOG_ART,
} from '@creativo/features/catalog-browser';
import {
  provideTestCatalog,
  provideTestI18n,
} from '@creativo/features/public-home/testing';
import { TeamShowcaseComponent } from './team-showcase';

describe('TeamShowcaseComponent', () => {
  it('renders the stored team — each public barber’s avatar, title and name — and its barber detail sheet', async () => {
    await TestBed.configureTestingModule({
      imports: [TeamShowcaseComponent],
      providers: [...provideTestI18n(), ...provideTestCatalog()],
    }).compileComponents();

    const fixture = TestBed.createComponent(TeamShowcaseComponent);
    // Two passes: the avatars resolve through the media cache's promise.
    for (let pass = 0; pass < 2; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const host: HTMLElement = fixture.nativeElement;

    // The catalogue's public barbers, in their `sortOrder`.
    const cards = host.querySelectorAll<HTMLElement>('.team-card');
    expect(cards.length).toBe(3);
    expect(cards[0]?.querySelector('h3')?.textContent?.trim()).toBe(
      'Иван Колев',
    );
    // A card's name takes the role the landing's other card names do (a
    // shop card's): the headline.
    expect(cards[0]?.querySelector('h3')?.getAttribute('data-font')).toBe(
      'headline',
    );
    expect(
      cards[0]?.querySelector('.team-card__role')?.textContent?.trim(),
    ).toBe('Главен бръснар');
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe(
      'https://example.test/barbers/ivan.jpg',
    );
    // A barber with a photo draws it; the person placeholder is only for a
    // disc with no picture.
    expect(host.querySelector('.team-card__media--empty')).toBeNull();
    expect(host.querySelector('.team-card__placeholder')).toBeNull();
    // No rating, anywhere: the catalogue has no reviews.
    expect(host.querySelector('ui-rating')).toBeNull();
    // Native buttons now — Enter/Space and focus semantics come free.
    expect(
      host.querySelectorAll('button.team-card[aria-haspopup="dialog"]').length,
    ).toBe(3);
    // The explore affordance is DS button chrome (decorative span form):
    // stroked capsule label + icon-only chip per card. It takes no pointer
    // of its own (stylesheet), so the card's one state layer lights it.
    expect(
      host.querySelectorAll(
        '.team-card__action span.ui-button[data-button-style="strokedBorder"]',
      ).length,
    ).toBe(6);
    expect(
      host.querySelectorAll('.team-card__action span.ui-button[data-icon-only]')
        .length,
    ).toBe(3);

    // The sheet has no subject until a card opens one — WHICH barber it
    // shows is shared state now (a performer in the service sheet opens
    // this same sheet), so at rest there is nothing to render.
    expect(host.querySelector('.barber-sheet__profile')).toBeNull();

    host.querySelector<HTMLButtonElement>('.team-card')?.click();
    fixture.detectChanges();

    // The demo art direction's gallery (`CATALOG_ART`, test support) and the
    // barber's own stored bio.
    expect(host.querySelectorAll('.showcase-gallery figure').length).toBe(4);
    expect(host.querySelector('.barber-sheet__about')?.textContent).toContain(
      'Дванадесет години на пода.',
    );
    expect(host.querySelector('ui-rating')).toBeNull();
    expect(
      host.querySelector('#barber-detail-sheet.modal-sheet[role="dialog"]'),
    ).not.toBeNull();
    // Book CTA lives in the docked sheet action bar — not in the profile
    // stack — and is named by the words it prints, with no aria-label.
    expect(host.querySelector('.barber-sheet__profile a[uibutton]')).toBeNull();
    const book = host.querySelector<HTMLElement>(
      'ui-sheet-action-bar a[uibutton][href="/client"]',
    );
    expect(book).not.toBeNull();
    expect(book?.hasAttribute('aria-label')).toBe(false);
    expect(book?.textContent?.trim()).toBe('Запази час');

    // The price list sits UNDER the gallery, derived from the catalog by
    // inverting `offerings` — Ivan performs six shelf services, and the
    // upsell-only add-ons stay out of it.
    const prices = host.querySelector('.barber-sheet__prices');
    expect(prices).not.toBeNull();
    // ≙ Section header: the module heading over its run.
    const heading = prices?.querySelector('ui-section-header');
    expect(heading?.getAttribute('data-header-prominence')).toBe('increased');
    expect(heading?.querySelector('h3[uititle]')?.textContent).toContain(
      'Ценоразпис',
    );
    const rows = prices?.querySelectorAll('cr-service-row');
    expect(rows?.length).toBe(6);
    expect(rows?.[0]?.textContent).toContain('Класическо подстригване');
    expect(prices?.textContent).not.toContain('Масаж');
    // Every row is a REFERENCE to that service's own sheet.
    expect(
      prices?.querySelectorAll('button.ui-list-row[data-interactive]').length,
    ).toBe(6);
  });

  it('draws the person placeholder only for a barber with no portrait stored', async () => {
    await TestBed.configureTestingModule({
      imports: [TeamShowcaseComponent],
      providers: [
        ...provideTestI18n(),
        // Niko has no portrait stored; Ivan and Stefan do.
        ...provideTestCatalog({ portraitless: ['niko'] }),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TeamShowcaseComponent);
    for (let pass = 0; pass < 2; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.team-card',
    );
    expect(cards[1]?.querySelector('h3')?.textContent?.trim()).toBe(
      'Нико Димов',
    );

    const niko = cards[1]?.querySelector('.team-card__media');
    expect(niko?.classList).toContain('team-card__media--empty');
    expect(
      niko?.querySelector(
        'ui-icon.team-card__placeholder[data-name="contact.person"]',
      ),
    ).not.toBeNull();
    expect(niko?.querySelector('img')).toBeNull();

    // The barbers with a portrait draw it, on no placeholder.
    for (const card of [cards[0], cards[2]]) {
      const media = card?.querySelector('.team-card__media');
      expect(media?.classList).not.toContain('team-card__media--empty');
      expect(media?.querySelector('.team-card__placeholder')).toBeNull();
      expect(media?.querySelector('img')).not.toBeNull();
    }
  });

  it('keeps a stored portrait’s disc on its media canvas while the photo resolves', async () => {
    await TestBed.configureTestingModule({
      imports: [TeamShowcaseComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        // Storage has not answered yet: no avatar URL is known.
        {
          provide: MEDIA_RESOLVE_PORTS,
          useValue: {
            resolveMedia: () => new Promise(() => undefined),
          } satisfies MediaResolvePorts,
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TeamShowcaseComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    // Every barber has a portrait on its way: no photo yet, and no disc
    // claims there is none.
    expect(host.querySelectorAll('.team-card').length).toBe(3);
    expect(host.querySelector('.team-card__media img')).toBeNull();
    expect(host.querySelector('.team-card__media--empty')).toBeNull();
    expect(host.querySelector('.team-card__placeholder')).toBeNull();
  });

  it('draws no specialty and no gallery for a barber without art direction', async () => {
    await TestBed.configureTestingModule({
      imports: [TeamShowcaseComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        // Production's art: none.
        { provide: CATALOG_ART, useValue: NO_CATALOG_ART },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TeamShowcaseComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelectorAll('.team-card').length).toBe(3);
    expect(host.querySelector('.team-card__facts')).toBeNull();

    host.querySelector<HTMLButtonElement>('.team-card')?.click();
    fixture.detectChanges();

    expect(host.querySelector('.barber-sheet__profile')).not.toBeNull();
    expect(host.querySelector('.barber-sheet__specialty')).toBeNull();
    expect(host.querySelector('.showcase-gallery')).toBeNull();
    // The price list still follows the stored offerings.
    expect(
      host.querySelectorAll('.barber-sheet__prices cr-service-row').length,
    ).toBe(6);
  });
});
