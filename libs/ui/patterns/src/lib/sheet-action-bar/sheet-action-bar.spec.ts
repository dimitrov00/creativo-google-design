import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiSheetActionBar } from './sheet-action-bar';

@Component({
  imports: [UiSheetActionBar],
  template: `<ui-sheet-action-bar
    data-testid="bar"
    [uiVisible]="visible()"
    [uiAnchor]="anchor()"
  >
    <button type="button" data-testid="secondary">Call</button>
    <button type="button" data-testid="primary" data-primary-action>
      Book now
    </button>
  </ui-sheet-action-bar>`,
})
class HostComponent {
  visible = signal(false);
  anchor = signal<'overlay' | 'scroll'>('overlay');
}

describe('UiSheetActionBar', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('stamps the scroll anchor only when asked, so the overlay default draws unchanged', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-anchor')).toBeNull();
    fixture.componentRef.instance.anchor.set('scroll');
    fixture.detectChanges();
    expect(el.getAttribute('data-anchor')).toBe('scroll');
  });

  /*
   * HIDDEN MEANS INERT (2026-12-01). The stylesheet only fades a hidden bar
   * and takes its pointer events; with `aria-hidden` alone its projected
   * buttons stayed in the tab order, so focus could land on a control
   * nobody could see. `inert` takes the subtree out of the tab order and
   * out of a reader's path at once — and `aria-hidden` is not kept beside
   * it.
   */
  it('is inert and unstamped while not visible, with no aria-hidden of its own', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.classList.contains('ui-sheet-action-bar')).toBe(true);
    expect(el.getAttribute('data-visible')).toBeNull();
    expect(el.hasAttribute('inert')).toBe(true);
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    // The projected controls are still there to come back to.
    expect(el.querySelectorAll('button')).toHaveLength(2);
  });

  it('is chromeless — no material stamp; projected controls carry surfaces', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-material')).toBeNull();
  });

  it('stamps data-visible and drops inert when revealed, projecting controls — and takes it back when hidden again', () => {
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(el.getAttribute('data-visible')).toBe('');
    expect(el.hasAttribute('inert')).toBe(false);
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    expect(el.querySelector('button')?.textContent).toBe('Call');

    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(el.hasAttribute('inert')).toBe(true);
  });

  it('projects controls in order — CSS docks the marked primary trailing', () => {
    // Leading/trailing composition is a CSS contract (margin-inline-start:
    // auto on the primary selector); the DOM keeps projection order so the
    // spec pins the contract's INPUT: order + the primary marker attribute.
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    const buttons = el.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('data-testid')).toBe('secondary');
    expect(buttons[1]?.hasAttribute('data-primary-action')).toBe(true);
  });

  it('docks the primary by its marker alone, never by how it looks', () => {
    const css = readFileSync(resolve(__dirname, 'sheet-action-bar.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.ui-sheet-action-bar > :is([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).toContain(
      '.ui-sheet-action-bar > :not([uiprimaryaction], [data-primary-action]) {',
    );
    expect(css).not.toMatch(/data-button-style|data-spread|\[uispread\]/);
  });
});
