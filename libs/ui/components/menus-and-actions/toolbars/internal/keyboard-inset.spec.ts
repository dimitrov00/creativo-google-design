import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiToolbar } from '../toolbar';
@Component({
  imports: [UiToolbar],
  template: `<ui-toolbar
    [uiPlacement]="placement()"
    data-testid="bar"
    [uiAvoidsKeyboard]="enabled()"
  >
    <input data-testid="field" />
  </ui-toolbar>`,
})
class KeyboardHostComponent {
  readonly placement = signal<'top' | 'bottom'>('bottom');
  readonly enabled = signal(true);
}

describe('UiToolbar · riding the keyboard', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  afterEach(() => {
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else Reflect.deleteProperty(window, 'visualViewport');
  });

  it('reads an already-open keyboard after layout and stops watching the bar', () => {
    let measure: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const height = vi.fn(() => window.innerHeight - 278);
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        get height() {
          return height();
        },
        offsetTop: 16,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    const fixture = TestBed.createComponent(KeyboardHostComponent);
    fixture.detectChanges();
    expect(height).not.toHaveBeenCalled();
    measure();
    const bar: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('262px');
    expect(disconnect).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('');
  });

  it('publishes what the visual viewport lost as the keyboard inset, and says it rides it', async () => {
    const listeners: Record<string, () => void> = {};
    const viewport = {
      height: window.innerHeight,
      offsetTop: 0,
      addEventListener: (type: string, fn: () => void) => {
        listeners[type] = fn;
      },
      removeEventListener: (type: string, fn: () => void) => {
        if (listeners[type] === fn) delete listeners[type];
      },
    };
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });
    await TestBed.configureTestingModule({
      imports: [KeyboardHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(KeyboardHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const bar: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="bar"]',
    );
    expect(bar.hasAttribute('data-avoids-keyboard')).toBe(true);
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('0px');
    viewport.height = window.innerHeight - 300;
    listeners['resize']?.();
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('300px');
    viewport.offsetTop = 42;
    listeners['scroll']?.();
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('258px');
    viewport.height = window.innerHeight;
    listeners['resize']?.();
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('0px');

    fixture.componentInstance.placement.set('top');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Object.keys(listeners)).toEqual([]);
    expect(bar.hasAttribute('data-avoids-keyboard')).toBe(false);
    expect(bar.style.getPropertyValue('--ui-keyboard-inset')).toBe('');
    fixture.componentInstance.placement.set('bottom');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Object.keys(listeners).sort()).toEqual(['resize', 'scroll']);
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Object.keys(listeners)).toEqual([]);
    fixture.componentInstance.enabled.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.destroy();
    expect(Object.keys(listeners)).toEqual([]);
  });
});
