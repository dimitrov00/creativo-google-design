import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReferralCompositionPage } from './referral.page';

/**
 * REFER A FRIEND, COMPOSED: the owner's look at the two cards, the sheet they
 * open, the gift and the shop's setting, so the spec holds what the page
 * promises to show: who is on the card, which step comes next, what is said
 * of the reward before it is opened, and when there is something to do.
 */

async function render() {
  const fixture = TestBed.createComponent(ReferralCompositionPage);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const piece = (id: string, within: ParentNode = root): HTMLElement => {
    const found = within.querySelector<HTMLElement>(
      `[data-testid="composition-referral-${id}"]`,
    );
    if (!found) throw new Error(`no piece «${id}»`);
    return found;
  };
  const has = (id: string): boolean =>
    root.querySelector(`[data-testid="composition-referral-${id}"]`) !== null;
  const all = (selector: string, within: ParentNode): HTMLElement[] =>
    Array.from(within.querySelectorAll<HTMLElement>(selector));
  const text = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const press = async (element: HTMLElement): Promise<void> => {
    element.click();
    await settle();
  };
  const live = (): HTMLElement => {
    const sheet = root.querySelector<HTMLElement>('ui-modal-sheet');
    if (!sheet) throw new Error('no live sheet');
    return sheet;
  };
  const pickMode = async (mode: string): Promise<void> => {
    const tile = piece('setting').querySelector<HTMLElement>(
      `[data-tile-id="${mode}"]`,
    );
    if (!tile) throw new Error(`no tile «${mode}»`);
    await press(tile);
  };
  return { piece, has, all, text, press, live, pickMode };
}

const GLYPHS = '[data-testid^="composition-referral-step-"] ui-icon';

describe('ReferralCompositionPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReferralCompositionPage],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('tells the inviter’s reward three ways, and the friend’s always exactly', async () => {
    const { piece, text } = await render();
    const pitch = (id: string): string =>
      text(piece('invite', piece(`home-${id}`)));
    expect(pitch('exact')).toContain('30 точки за теб и 20 за приятеля ти');
    expect(pitch('up-to')).toContain('Награда до 20 € за теб и 20 точки');
    expect(pitch('surprise')).toContain('Изненада за теб и 20 точки');
  });

  it('keeps the invitation over the friends, in one card', async () => {
    const { piece, all, text } = await render();
    for (const id of ['one', 'many', 'gift']) {
      const home = piece(`home-${id}`);
      const card = piece('invite', home).parentElement?.closest('ui-card');
      expect(text(piece('invite', home))).toContain('Сподели покана');
      const rows = all('[data-testid^="composition-referral-friend-"]', home);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => card?.contains(row))).toBe(true);
    }
    // The way to the rest is there only when there is a rest.
    expect(text(piece('home-many'))).toContain('Виж всички');
    expect(text(piece('home-one'))).not.toContain('Виж всички');
  });

  it('lists each friend with what is left, and the points only once earned', async () => {
    const { piece, text } = await render();
    const many = piece('home-many');
    expect(text(piece('friend-viktor', many))).toContain(
      'Остава да запази час',
    );
    expect(text(piece('friend-martin', many))).toContain(
      'Остава първото посещение',
    );
    expect(text(piece('friend-martin', many))).not.toContain('30 точки');
    expect(text(piece('friend-elena', many))).toContain('+30 точки');
  });

  it('marks one next step until the friend is done', async () => {
    const { piece, all, text } = await render();
    const next = (id: string): string[] =>
      all('[aria-current="step"]', piece(`sheet-${id}`)).map(text);
    expect(next('viktor')).toEqual(['Запазва първия си час Следва']);
    expect(next('martin')).toEqual(['Идва на посещението Следва']);
    expect(next('elena')).toEqual([]);
    expect(
      all(GLYPHS, piece('sheet-martin')).map((glyph) => glyph.dataset['name']),
    ).toEqual([
      'checklist.complete',
      'checklist.complete',
      'checklist.pending',
    ]);
  });

  it('opens «Как става» in the words of the card it was opened from', async () => {
    const { piece, all, text, press, live } = await render();
    expect(live().dataset['state']).toBe('closed');

    await press(piece('how', piece('home-up-to')));
    expect(live().dataset['state']).toBe('open');
    expect(text(live().querySelector('h3'))).toBe('Как става');
    expect(text(live())).toContain('За теб До 20 €');
    // Nobody is on the steps yet: numbers, no marks.
    expect(all(GLYPHS, live())).toEqual([]);
    expect(all('[aria-current]', live())).toEqual([]);

    await press(piece('how', piece('home-surprise')));
    expect(text(live())).toContain('За теб Изненада');
    expect(text(live())).toContain('Твоята награда може да е ваучер');
    expect(text(live())).not.toContain('20 €');
  });

  it('offers a reminder only while it helps', async () => {
    const { piece, text, press, live } = await render();
    await press(piece('friend-viktor', piece('home-many')));
    expect(text(live().querySelector('h3'))).toBe('Виктор');
    expect(text(piece('action', live()))).toBe('Напомни');

    await press(piece('friend-martin', piece('home-many')));
    expect(text(live().querySelector('h3'))).toBe('Мартин');
    expect(live().querySelector('ui-sheet-action-bar')).toBeNull();
  });

  it('keeps the prize unsaid until it is opened, then says it on the row', async () => {
    const { piece, has, text, press, live } = await render();
    const row = (): string => text(piece('friend-elena', piece('home-gift')));
    expect(row()).toContain('Наградата те чака');
    expect(row()).not.toMatch(/точки|€|%/);

    await press(piece('friend-elena', piece('home-gift')));
    expect(text(live().querySelector('h3'))).toBe('Елена дойде');
    expect(text(live())).not.toMatch(/точки|€|%/);

    await press(piece('action', live()));
    expect(live().dataset['state']).toBe('open');
    expect(text(live().querySelector('h3'))).toBe('Ваучер за 20 €');

    await press(piece('action', live()));
    expect(live().dataset['state']).not.toBe('open');
    expect(row()).toContain('Ваучер за 20 €');

    // Opened once, it is not opened again: the row leads to the steps.
    await press(piece('friend-elena', piece('home-gift')));
    expect(text(live().querySelector('h3'))).toBe('Елена');
    expect(has('seal')).toBe(true);
  });

  it('shows the owner the client’s own card for the chosen way', async () => {
    const { piece, has, text, pickMode } = await render();
    const preview = (): string => text(piece('setting-preview'));
    expect(preview()).toContain('Изненада за теб');
    expect(has('setting-prizes')).toBe(true);

    await pickMode('UP_TO');
    expect(preview()).toContain('Награда до 20 € за теб');
    expect(has('setting-prizes')).toBe(true);

    // An exact reward is not drawn: no list, no days.
    await pickMode('EXACT');
    expect(preview()).toContain('30 точки за теб');
    expect(has('setting-prizes')).toBe(false);
    expect(has('when')).toBe(false);
  });
});
