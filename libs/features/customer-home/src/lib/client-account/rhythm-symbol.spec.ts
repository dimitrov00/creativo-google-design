import { TestBed } from '@angular/core/testing';
import { provideUiIcons, UiIconAsset } from '@creativo/ui/foundations';
import { RhythmSymbol } from './rhythm-symbol';

describe('RhythmSymbol', () => {
  it('updates the decorative symbol and accent as the streak changes', () => {
    const fixture = TestBed.createComponent(RhythmSymbol);
    const host: HTMLElement = fixture.nativeElement;
    for (const [symbol, active] of [
      ['loyalty.category.rhythm', false],
      ['loyalty.rhythm.active', true],
      ['loyalty.freeze', false],
    ] as const) {
      fixture.componentRef.setInput('symbol', symbol);
      fixture.detectChanges();
      expect(host.getAttribute('aria-hidden')).toBe('true');
      expect(host.classList.contains('rhythm-active')).toBe(active);
      expect(
        host.querySelector(`ui-icon[data-name="${symbol}"] svg`),
      ).not.toBeNull();
    }
  });

  it('honours replacement artwork without assuming the bundled razor geometry', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUiIcons({
          'loyalty.rhythm.active': {
            iconAsset: UiIconAsset.Vector,
            viewBox: '0 0 8 8',
            paths: [{ d: 'M0 0h8v8H0z' }],
          },
        }),
      ],
    });
    const fixture = TestBed.createComponent(RhythmSymbol);
    fixture.componentRef.setInput('symbol', 'loyalty.rhythm.active');
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('ui-icon svg')?.getAttribute('viewBox')).toBe(
      '0 0 8 8',
    );
  });
});
