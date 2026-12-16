import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiLineLimitDirective } from './line-limit.directive';
import { UiTextDirective } from './text.directive';

@Component({
  imports: [UiLineLimitDirective],
  template: `<span data-testid="bound" [uiLineLimit]="lines()">name</span>`,
})
class BoundHost {
  lines = signal<number | null | undefined>(2);
}

@Component({
  imports: [UiTextDirective],
  template: `<span data-testid="text" uiText uiFont="body" [uiLineLimit]="2"
    >name</span
  >`,
})
class TextHost {}

@Component({
  imports: [UiLineLimitDirective],
  template: `<span data-testid="written" uiLineLimit="3">name</span>`,
})
class WrittenHost {}

describe('UiLineLimitDirective', () => {
  function render() {
    TestBed.configureTestingModule({
      imports: [BoundHost],
      errorOnUnknownProperties: true,
    });
    const fixture = TestBed.createComponent(BoundHost);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bound"]',
    );
    return { fixture, el };
  }

  it('writes the count as data-line-limit and --ui-line-limit (≙ .lineLimit(2))', () => {
    const { el } = render();
    expect(el.getAttribute('data-line-limit')).toBe('2');
    expect(el.style.getPropertyValue('--ui-line-limit')).toBe('2');
  });

  it('writes nothing for no limit (≙ .lineLimit(nil)) or a count under one', () => {
    const { fixture, el } = render();
    for (const lines of [null, undefined, 0]) {
      fixture.componentInstance.lines.set(lines);
      fixture.detectChanges();
      expect(el.getAttribute('data-line-limit')).toBeNull();
      expect(el.style.getPropertyValue('--ui-line-limit')).toBe('');
    }
  });

  it('reads a count written as an attribute, as SwiftUI writes .lineLimit(3)', () => {
    TestBed.configureTestingModule({
      imports: [WrittenHost],
      errorOnUnknownProperties: true,
    });
    const fixture = TestBed.createComponent(WrittenHost);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="written"]',
    );
    expect(el.getAttribute('data-line-limit')).toBe('3');
    expect(el.style.getPropertyValue('--ui-line-limit')).toBe('3');
  });

  it('rides uiText, as the other text modifiers do', () => {
    TestBed.configureTestingModule({
      imports: [TextHost],
      errorOnUnknownProperties: true,
    });
    const fixture = TestBed.createComponent(TextHost);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="text"]',
    );
    expect(el.getAttribute('data-line-limit')).toBe('2');
    expect(el.getAttribute('data-font')).toBe('body');
  });

  it('clamps in modifiers.css, the count read from the knob', () => {
    const css = readFileSync(resolve(__dirname, '../../modifiers.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '[data-line-limit] { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--ui-line-limit); line-clamp: var(--ui-line-limit); overflow: hidden; overflow-wrap: anywhere; }',
    );
  });
});
