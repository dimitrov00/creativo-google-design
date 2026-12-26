import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  achievementsPageProviders,
  settle,
} from '../../testing/achievements-pages.rig';
import {
  BARBER_VIEWER,
  GEORGI,
  MARTIN,
  SHOP_CATALOG,
  georgiPhotos,
  must,
  subjectOf,
} from '../../testing/client-card.fixtures';
import { clientCardWithoutVisit } from '../client-card-without-visit';
import { ClientCardSheet } from './client-card-sheet';

/*
 * The card's own sheet, over the REAL store and pages on Георги's book:
 * what is pinned is the sheet's — a page over the card, the way back to
 * where one was, and nothing a visit would take.
 */

async function open() {
  await TestBed.configureTestingModule({
    imports: [ClientCardSheet],
    providers: achievementsPageProviders(),
    errorOnUnknownElements: true,
    errorOnUnknownProperties: true,
  }).compileComponents();
  const transloco = TestBed.inject(TranslocoService);
  transloco.setActiveLang('bg');
  await firstValueFrom(transloco.selectTranslation('bg'));
  const fixture = TestBed.createComponent(ClientCardSheet);
  document.body.append(fixture.nativeElement as HTMLElement);
  fixture.componentRef.setInput('uiSubject', subjectOf(GEORGI));
  fixture.componentRef.setInput(
    'uiContext',
    clientCardWithoutVisit(BARBER_VIEWER, SHOP_CATALOG),
  );
  const host = fixture.nativeElement as HTMLElement;
  const render = async () => {
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await render();
  const byId = (testId: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  return {
    fixture,
    host,
    render,
    byId,
    name: () =>
      byId('client-card-sheet-name')?.textContent?.replace(/\s+/g, ' ').trim(),
    press: async (testId: string) => {
      must(byId(testId), testId).click();
      await render();
    },
    scroller: () =>
      must(host.querySelector<HTMLElement>('.modal-sheet__scroll'), 'scroller'),
  };
}

describe('ClientCardSheet — the card', () => {
  it('shows the client under their name, with no way back and nothing for a visit', async () => {
    const sheet = await open();
    expect(sheet.name()).toBe('Георги Петров');
    expect(sheet.byId('client-head')).not.toBeNull();
    expect(sheet.byId('client-visits')).not.toBeNull();
    expect(sheet.byId('client-card-sheet-back')).toBeNull();
    // «Повтори», the reward to use and «Махни от посещението» need a visit.
    expect(sheet.byId('client-quick-same')).toBeNull();
    expect(sheet.byId('client-reward-ready')).toBeNull();
    expect(sheet.byId('client-remove')).toBeNull();
    // The number and the message stay: they need a client.
    expect(sheet.byId('client-quick-actions')).not.toBeNull();
  });

  it('is labelled by whichever page is on it', async () => {
    const sheet = await open();
    const labelled = () =>
      sheet.host.ownerDocument.getElementById(
        must(
          sheet
            .byId('client-card-sheet-page')
            ?.getAttribute('aria-labelledby') ?? null,
          'label',
        ),
      );
    expect(labelled()?.textContent).toContain('Георги');
    await sheet.press('client-loyalty-all');
    expect(labelled()).not.toBeNull();
  });

  it('starts over at the card when it is given another client', async () => {
    const sheet = await open();
    await sheet.press('client-loyalty-all');
    sheet.fixture.componentRef.setInput('uiSubject', subjectOf(MARTIN));
    await sheet.render();
    expect(sheet.byId('client-head')).not.toBeNull();
    expect(sheet.name()).toContain('Мартин');
  });
});

describe('ClientCardSheet — a page over the card', () => {
  it('opens at its top with the focus on it, and gives the place back', async () => {
    const sheet = await open();
    sheet.scroller().scrollTop = 240;
    await sheet.press('client-loyalty-all');
    expect(sheet.byId('client-head')).toBeNull();
    expect(sheet.byId('rewards-title')).not.toBeNull();
    expect(sheet.scroller().scrollTop).toBe(0);
    expect(document.activeElement).toBe(sheet.byId('client-card-sheet-page'));

    await sheet.press('client-card-sheet-back');
    expect(sheet.byId('client-head')).not.toBeNull();
    expect(sheet.scroller().scrollTop).toBe(240);
    expect(document.activeElement).toBe(sheet.byId('client-loyalty-all'));
    expect(sheet.byId('client-card-sheet-back')).toBeNull();
  });

  it('goes back one page at a time', async () => {
    const sheet = await open();
    await sheet.press('client-achievements-all');
    expect(sheet.byId('achievements-title')).not.toBeNull();
    await sheet.press('achievements-records-all');
    expect(sheet.byId('achievements-title')).toBeNull();
    await sheet.press('client-card-sheet-back');
    expect(sheet.byId('achievements-title')).not.toBeNull();
    await sheet.press('client-card-sheet-back');
    expect(sheet.byId('client-head')).not.toBeNull();
  });

  it('shows a past cut whole, with the barber who made it', async () => {
    const sheet = await open();
    // The last visit's own photo is on its card; the grid has the older ones.
    const photo = must(georgiPhotos()[1], 'photo');
    await sheet.press(`client-photo-${photo.id}`);
    const picture = must(sheet.byId('client-photo-page'), 'photo page');
    expect(picture.querySelector('img')?.getAttribute('src')).toBe(photo.url);
    expect(sheet.byId('client-photo-barber')?.textContent).toContain('Иван');
    expect(sheet.name()).not.toBe('Георги Петров');
  });
});

describe('ClientCardSheet — leaving', () => {
  it('says it is dismissed, and lets its host take it away', async () => {
    const sheet = await open();
    const dismissed = vi.fn();
    sheet.fixture.componentInstance.dismissed.subscribe(dismissed);
    must(
      sheet.host.querySelector<HTMLElement>('button[data-role="close"]') ??
        [...sheet.host.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === 'Затвори',
        ) ??
        null,
      'close',
    ).click();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
