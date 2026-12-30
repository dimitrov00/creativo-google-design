import { TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { Result } from '@creativo/domains/foundation/primitives';
import { FIXTURE_TODAY } from '@creativo/domains/contracts/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';
import { StreakQualifierRule } from '@creativo/domains/loyalty/components';
import {
  loyaltyAccountFixtures,
  streakDefinitionFixture,
} from '@creativo/domains/loyalty/testing';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { CATALOG_PORTS } from '@creativo/infrastructure/ports';
import { BG_CATALOGUE, bgWords } from '../bg-catalogue.spec-support';
import { AccountRhythmCard } from './account-rhythm-card';
import { clientRhythmVm } from './client-rhythm.presenter';
import { clientRhythmWords } from './client-rhythm.words';

const [streak] = loyaltyAccountFixtures.georgi.account.streaks;
if (!streak) throw new Error('Missing fixture rhythm');
const vm = clientRhythmVm(streak, 'bg', clientRhythmWords(bgWords), {
  head: streakDefinitionFixture(),
  today: FIXTURE_TODAY,
});
const cut = serviceFixture({ name: { bg: 'Бръснене', en: 'Shave' } });

async function render(rhythm = vm, staged = false) {
  const observeServices = vi.fn(() => of(Result.ok([cut])));
  const observeCategories = vi.fn(() => of(Result.ok([])));
  TestBed.configureTestingModule({
    providers: [
      ...provideTransloco({
        config: { defaultLang: 'bg', availableLangs: ['bg'] },
        loader: class {
          getTranslation = () => of(BG_CATALOGUE);
        },
      }),
      { provide: SHEET_STAGED, useValue: staged },
      {
        provide: CATALOG_PORTS,
        useValue: { observeServices, observeCategories },
      },
    ],
  });
  const fixture = TestBed.createComponent(AccountRhythmCard);
  fixture.componentRef.setInput('rhythm', rhythm);
  fixture.componentRef.setInput('title', 'Твоят ритъм');
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const part = (id: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return { fixture, observeServices, observeCategories, part, settle };
}

describe('client rhythm card', () => {
  it('leaves out empty history and avoids claiming all services count when rules are unavailable', async () => {
    const { part, settle } = await render({
      ...clientRhythmVm(streak, 'bg', clientRhythmWords(bgWords)),
      periods: [],
    });
    part('client-rhythm-help')?.click();
    await settle();
    expect(part('client-rhythm-recent')).toBeNull();
    expect(part('client-rhythm-details')?.textContent).toContain(
      'Попитай на рецепцията',
    );
    expect(part('client-rhythm-details')?.textContent).not.toContain(
      'Всички услуги участват',
    );
  });

  it('offers the current rules and visible dated history without extra reads', async () => {
    const { part, settle, observeServices, observeCategories } = await render();
    const help = part('client-rhythm-help');
    expect(help?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(help?.getAttribute('aria-label')).toBe(
      'Подробности, Как работи ритъмът',
    );
    expect(
      help?.closest('ui-section-header')?.querySelector('h2')?.textContent,
    ).toBe('Твоят ритъм');
    const summary = part('client-loyalty-rhythm');
    expect(
      summary?.querySelector(`ui-icon[data-name="${vm.symbol}"]`),
    ).not.toBeNull();
    expect(
      summary
        ?.querySelector('[data-testid="rhythm-unit"]')
        ?.textContent?.trim(),
    ).toBe(vm.unit);
    expect(summary?.textContent).toContain(vm.stateLine);
    expect(summary?.textContent).toContain(vm.figure);
    expect(summary?.querySelectorAll('button')).toHaveLength(1);
    // The run is drawn, its last mark the period still open.
    expect(vm.track.at(-1)?.mark).toBe('current');
    expect(
      summary?.querySelectorAll('ui-streak-track [data-mark]'),
    ).toHaveLength(vm.track.length);
    expect(document.querySelector('ui-modal-sheet')).toBeNull();
    expect(part('client-rhythm-details')).toBeNull();
    help?.click();
    await settle();
    const sheet = part('client-rhythm-details')?.closest('ui-sheet');
    expect(sheet?.getAttribute('aria-hidden')).toBeNull();
    expect(part('client-rhythm-details')?.hasAttribute('inert')).toBe(false);
    expect(part('client-rhythm-details')?.textContent).toContain('42 дни');
    const recent = part('client-rhythm-recent');
    expect(recent?.querySelector('h3')?.textContent).toBe('История на ритъма');
    expect(recent?.querySelector('button, ui-disclosure-group')).toBeNull();
    const rows = recent?.querySelectorAll('ul li');
    expect(rows).toHaveLength(vm.periods.length);
    vm.periods.forEach((period, index) => {
      expect(rows?.item(index).textContent).toContain(period.outcome);
      expect(rows?.item(index).textContent).toContain(period.date);
    });
    expect(recent?.textContent).not.toContain(vm.stateLine);
    expect(observeServices).not.toHaveBeenCalled();
    expect(observeCategories).not.toHaveBeenCalled();
  });

  it('names the sheet immediately, then shows the deadline and rules before history', async () => {
    const { part, settle } = await render(vm, true);
    part('client-rhythm-help')?.click();
    await settle();
    const title = document.getElementById('client-rhythm-title');
    expect(title?.closest('ui-sheet')?.getAttribute('aria-labelledby')).toBe(
      title?.id,
    );
    expect(title?.textContent?.trim()).toBe('Как работи ритъмът');
    expect(part('client-rhythm-details')).toBeNull();
    expect(part('client-rhythm-recent')).toBeNull();
    const advance = async () => {
      const frame = () =>
        new Promise<void>((done) => requestAnimationFrame(() => done()));
      await frame();
      await frame();
      await settle();
    };
    await advance();
    const details = part('client-rhythm-details');
    expect(details?.textContent).toContain(vm.stateLine);
    expect(details?.querySelectorAll('h3')).toHaveLength(vm.detail.length);
    expect(part('client-rhythm-recent')).toBeNull();
    await advance();
    expect(part('client-rhythm-recent')?.querySelectorAll('li')).toHaveLength(
      vm.periods.length,
    );
  });

  it('resolves a limited service list only when asked and never prints ids', async () => {
    const { part, settle, observeServices, observeCategories } = await render({
      ...vm,
      qualifier: StreakQualifierRule.services([cut.id]),
    });
    expect(observeServices).not.toHaveBeenCalled();
    part('client-rhythm-help')?.click();
    await settle();
    expect(observeServices).toHaveBeenCalledOnce();
    expect(observeCategories).not.toHaveBeenCalled();
    expect(part('client-rhythm-details')?.textContent).toContain('Бръснене');
    expect(part('client-rhythm-details')?.textContent).not.toContain(cut.id);
  });

  it('does not present a missing category as an empty list of eligible services', async () => {
    const { part, settle, observeServices, observeCategories } = await render({
      ...vm,
      qualifier: StreakQualifierRule.categories([cut.categoryId]),
    });
    part('client-rhythm-help')?.click();
    await settle();
    expect(observeCategories).toHaveBeenCalledOnce();
    expect(observeServices).not.toHaveBeenCalled();
    expect(part('client-rhythm-details')?.textContent).toContain(
      'Провери на рецепцията',
    );
  });
});
