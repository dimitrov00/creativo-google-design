import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTextField } from './text-field';

@Component({
  imports: [UiTextField],
  template: `<input
    uiTextField
    [uiControlSize]="'large'"
    [uiInvalid]="invalid"
  />`,
})
class HostComponent {
  invalid = false;
}

describe('UiTextField', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('writes size as a data-* attribute', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('input');
    expect(el.classList.contains('ui-text-field')).toBe(true);
    expect(el.getAttribute('data-control-size')).toBe('large');
  });

  it('marks aria-invalid and data-invalid when invalid', () => {
    fixture.componentInstance.invalid = true;
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('input');
    expect(el.getAttribute('aria-invalid')).toBe('true');
    expect(el.getAttribute('data-invalid')).toBe('');
  });
});

@Component({
  imports: [UiTextField],
  template: `
    <textarea uiTextField rows="4" aria-label="Bio"></textarea>
    <textarea uiTextField aria-label="Note"></textarea>
    <textarea uiTextField rows="two" aria-label="Reason"></textarea>
  `,
})
class TextareaHostComponent {}

describe('UiTextField on a textarea', () => {
  const rowsOf = (label: string): string => {
    const fixture = TestBed.createComponent(TextareaHostComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const field = host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    return field?.style.getPropertyValue('--ui-text-field-rows') ?? 'missing';
  };

  it('hands the rows it keeps room for to its sheet', () => {
    expect(rowsOf('Bio')).toBe('4');
  });

  it('keeps no extra room when the markup names no rows', () => {
    expect(rowsOf('Note')).toBe('');
  });

  it('ignores rows that are no positive whole number', () => {
    expect(rowsOf('Reason')).toBe('');
  });
});
