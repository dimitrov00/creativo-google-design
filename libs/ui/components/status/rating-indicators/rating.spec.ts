import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiRating } from './rating';

@Component({
  imports: [UiRating],
  template: `<ui-rating
    data-testid="rating"
    [uiValue]="value()"
    [uiLabel]="label()"
    >(128)</ui-rating
  >`,
})
class HostComponent {
  value = signal(4.9);
  label = signal<string | null>(null);
}

describe('UiRating', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('renders the star through the icon registry, as hidden decoration, and the value as text', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="rating"]',
    );
    expect(el.classList.contains('ui-rating')).toBe(true);
    // The star is the registry's `rating.star` intent — inline SVG, no
    // ligature text, decorative beside the number that carries the value.
    const star = el.querySelector('ui-icon[data-name="rating.star"]');
    expect(star?.getAttribute('aria-hidden')).toBe('true');
    expect(star?.querySelector('svg.ui-icon__glyph path')).not.toBeNull();
    expect(star?.textContent?.trim()).toBe('');
    expect(el.querySelector('.ui-rating__value')?.textContent).toBe('4.9');
  });

  it('projects trailing label content after the value and tracks value changes', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="rating"]',
    );
    expect(el.textContent).toContain('(128)');
    fixture.componentInstance.value.set(5);
    fixture.detectChanges();
    expect(el.querySelector('.ui-rating__value')?.textContent).toBe('5');
  });

  it('is plain text without a label: no role, no name, the number left to be read', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="rating"]',
    );
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(
      el.querySelector('.ui-rating__value')?.hasAttribute('aria-hidden'),
    ).toBe(false);
  });

  it('says it is a rating when given the words: one named image, its figures not read a second time', () => {
    fixture.componentInstance.label.set('Оценка 4,9 от 5, 128 отзива');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="rating"]',
    );
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Оценка 4,9 от 5, 128 отзива');
    expect(
      el.querySelector('.ui-rating__value')?.getAttribute('aria-hidden'),
    ).toBe('true');
    // What it prints is unchanged: the label adds words, never a look.
    expect(el.querySelector('.ui-rating__value')?.textContent).toBe('4.9');
    expect(el.textContent).toContain('(128)');
    // An empty label is no label: never an image without a name.
    fixture.componentInstance.label.set('');
    fixture.detectChanges();
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
  });
});
