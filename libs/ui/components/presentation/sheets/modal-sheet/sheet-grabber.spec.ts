import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { UiModalSheet } from './modal-sheet';
import { UiSheetGrabber } from './sheet-grabber';

@Component({
  imports: [UiModalSheet, UiSheetGrabber],
  template: `
    <ui-modal-sheet
      sheetId="preview"
      labelledBy="preview-title"
      closeLabel="Close"
      [open]="open()"
      [closing]="closing()"
      (dismissed)="dismiss()"
    >
      <ui-sheet-grabber uiLabel="Промени размера" />
      <h2 id="preview-title">Preview</h2>
    </ui-modal-sheet>
  `,
})
class PreviewHost {
  readonly open = signal(true);
  readonly closing = signal(false);
  readonly dismiss = vi.fn();
}

function preview(visible = true) {
  const fixture = TestBed.createComponent(PreviewHost);
  fixture.detectChanges();
  const host = fixture.componentInstance;
  const grabber: HTMLElement =
    fixture.nativeElement.querySelector('ui-sheet-grabber');
  const button: HTMLButtonElement = fixture.nativeElement.querySelector(
    'ui-sheet-grabber button',
  );
  const scroll: HTMLElement = fixture.nativeElement.querySelector(
    '.modal-sheet__scroll',
  );
  // jsdom has no layout or pointer capture. Model a 400px medium panel
  // with a handle only on compact screens.
  Object.defineProperty(grabber, 'offsetWidth', { value: visible ? 44 : 0 });
  Object.defineProperty(scroll, 'clientHeight', {
    get: () => (scroll.hasAttribute('data-large') ? 800 : 400),
  });
  button.setPointerCapture = vi.fn();
  scroll.setPointerCapture = vi.fn();

  function expectExpanded(large: boolean) {
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe(String(large));
    expect(scroll.hasAttribute('data-large')).toBe(large);
  }
  function key(key: string) {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    button.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { host, scroll, button, expectExpanded, key };
}

describe('UiSheetGrabber', () => {
  it('starts at medium and exposes the current stop on its localized native button', () => {
    const { button, scroll, key, expectExpanded } = preview();
    expect(button.type).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Промени размера');
    expectExpanded(false);
    button.click();
    expectExpanded(true);
    scroll.scrollTop = 90;
    button.click();
    expectExpanded(false);
    expect(scroll.scrollTop).toBe(0);
    expect(key('ArrowUp')).toBe(true);
    expectExpanded(true);
    expect(key('ArrowUp')).toBe(true);
    expectExpanded(true);
    expect(key('ArrowDown')).toBe(true);
    expectExpanded(false);
  });

  it('keeps the expanded panel during dismissal, then reopens at medium', () => {
    const { host, button, expectExpanded } = preview();
    button.click();
    expectExpanded(true);
    host.closing.set(true);
    host.open.set(false);
    expectExpanded(true);
    host.closing.set(false);
    expectExpanded(false);
    button.click();
    host.open.set(true);
    expectExpanded(false);
    button.click();
    expectExpanded(true);
  });

  it('ignores input and preserves scrolling when the handle is hidden', () => {
    const { scroll, button, key, expectExpanded } = preview(false);
    button.click();
    expect(key('ArrowUp')).toBe(false);
    const wheel = new WheelEvent('wheel', { deltaY: 40, cancelable: true });
    scroll.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expectExpanded(false);
  });

  it('expands on the first downward wheel movement and preserves browser zoom and further scrolls', () => {
    const { scroll, expectExpanded } = preview();
    const wheel = (ctrlKey = false) =>
      scroll.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 40, ctrlKey, cancelable: true }),
      );
    expect(wheel(true)).toBe(true);
    expectExpanded(false);
    expect(wheel()).toBe(false);
    expectExpanded(true);
    expect(wheel()).toBe(true);
  });

  it('cancels an interrupted drag without dismissing or leaving a temporary offset', () => {
    const { button, scroll, host, expectExpanded } = preview();
    const pointer = (type: string, clientY: number) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: 'touch',
        button: 0,
        clientY,
      });
    button.dispatchEvent(pointer('pointerdown', 400));
    button.dispatchEvent(pointer('pointermove', 620));
    expect(scroll.hasAttribute('data-large')).toBe(true);
    scroll.dispatchEvent(pointer('pointercancel', 620));
    expectExpanded(false);
    expect(scroll.parentElement?.style.getPropertyValue('translate')).toBe('');
    expect(host.dismiss).not.toHaveBeenCalled();
    button.click();
    expectExpanded(true);
  });
});
