import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiProgressView } from './progress-view';

@Component({
  imports: [UiProgressView],
  template: `<ui-progress-view [uiControlSize]="'small'" />`,
})
class HostComponent {}

describe('UiProgressView', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('writes size as a data-* attribute and exposes a status role', () => {
    fixture.detectChanges();
    const el: HTMLElement =
      fixture.nativeElement.querySelector('ui-progress-view');
    expect(el.classList.contains('ui-progress-view')).toBe(true);
    expect(el.getAttribute('data-control-size')).toBe('small');
    expect(el.getAttribute('role')).toBe('status');
    expect(el.getAttribute('aria-label')).toBe('Loading');
  });
});

/** The two forms side by side: the spinner, and the bar a bound value makes. */
@Component({
  imports: [UiProgressView],
  template: `
    <ui-progress-view data-testid="spinner" [uiLabel]="label()" />
    <ui-progress-view data-testid="bar" [uiValue]="0.4" [uiLabel]="label()" />
  `,
})
class FormsHost {
  readonly label = signal<string | undefined>(undefined);
}

describe('UiProgressView · its name and its motion', () => {
  let fixture: ComponentFixture<FormsHost>;
  const form = (id: 'spinner' | 'bar'): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FormsHost],
    }).compileComponents();
    fixture = TestBed.createComponent(FormsHost);
    fixture.detectChanges();
  });

  /* The turning ring is the only sign that work is going on, so the
     reduced-motion kill-switch (`libs/ui/support/tokens/reduced-motion.css`, which
     skips `[data-motion-essential]`) must leave it turning; the bar has no
     motion of its own to keep. */
  it('marks the spinner’s motion essential, and not the bar’s', () => {
    expect(form('spinner').getAttribute('data-motion-essential')).toBe('');
    expect(form('bar').hasAttribute('data-motion-essential')).toBe(false);
    expect(form('bar').hasAttribute('data-determinate')).toBe(true);
  });

  it('keeps turning, slower, under reduced motion — the stylesheet’s own treatment', () => {
    const css = readFileSync(resolve(__dirname, 'progress-view.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '@media (prefers-reduced-motion: reduce) { .ui-progress-view { animation-duration: 1.5s; } }',
    );
    // The switch it opts out of spares exactly this attribute.
    const killSwitch = readFileSync(
      resolve(__dirname, '../../../../support/tokens/reduced-motion.css'),
      'utf8',
    );
    expect(killSwitch).toContain('*:not([data-motion-essential])');
  });

  it('says «Loading» for a spinner nobody named, and nothing for a bar nobody named', () => {
    expect(form('spinner').getAttribute('role')).toBe('status');
    expect(form('spinner').getAttribute('aria-label')).toBe('Loading');
    expect(form('bar').getAttribute('role')).toBe('progressbar');
    expect(form('bar').hasAttribute('aria-label')).toBe(false);
  });

  it('names both forms with `uiLabel`', () => {
    fixture.componentInstance.label.set('Зареждане на записите');
    fixture.detectChanges();
    expect(form('spinner').getAttribute('aria-label')).toBe(
      'Зареждане на записите',
    );
    expect(form('bar').getAttribute('aria-label')).toBe(
      'Зареждане на записите',
    );
    expect(form('bar').getAttribute('aria-valuenow')).toBe('0.4');
  });

  it('treats an empty name as no name: the spinner falls back, the bar carries no empty label', () => {
    fixture.componentInstance.label.set('');
    fixture.detectChanges();
    expect(form('spinner').getAttribute('aria-label')).toBe('Loading');
    expect(form('bar').hasAttribute('aria-label')).toBe(false);
  });
});
