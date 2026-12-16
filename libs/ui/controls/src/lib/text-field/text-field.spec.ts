import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

/*
 * THE PLAIN FIELD HAS NO FRAME, AT REST OR UNDER THE POINTER: a list row's
 * and a form's field (text-field.context.ts) is the words alone, so the
 * hover cue that darkens a bordered field's frame steps aside for it.
 */
describe('text-field.css · the plain field', () => {
  const css = readFileSync(resolve(__dirname, 'text-field.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  it('draws no frame, fill or inset of its own', () => {
    const start = css.indexOf(
      ".ui-text-field[data-text-field-style='plain'] {",
    );
    const body = css.slice(
      css.indexOf('{', start) + 1,
      css.indexOf('}', start),
    );
    expect(body).toContain('border-color: transparent;');
    expect(body).toContain('background: transparent;');
    expect(body).toContain('padding-inline: 0;');
  });

  it('takes no hover frame: the hover cue excludes it', () => {
    const hover =
      /\.ui-text-field:hover[^{]*\{ border-color: var\(--sys-color-foreground\);/.exec(
        css,
      )?.[0];
    expect(hover).toBeDefined();
    expect(hover).toContain("[data-text-field-style='plain']");
    const field = document.createElement('textarea');
    field.className = 'ui-text-field';
    field.dataset['textFieldStyle'] = 'plain';
    const selector = (hover ?? '').replace(':hover', '').replace(/ \{.*$/, '');
    expect(field.matches(selector)).toBe(false);
    field.dataset['textFieldStyle'] = 'roundedBorder';
    expect(field.matches(selector)).toBe(true);
  });
});
