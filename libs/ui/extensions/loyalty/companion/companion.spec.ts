import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiCompanion, type UiCompanionLook } from './companion';

@Component({
  template: `
    <button
      type="button"
      uiCompanion
      [uiLook]="look()"
      aria-label="Още от Пип"
    ></button>
    <ui-companion uiLook="golden" [uiThumbnail]="true" aria-hidden="true" />
  `,
  imports: [UiCompanion],
})
class Host {
  readonly look = signal<UiCompanionLook>('awake');
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const button = root.querySelector('button');
  const bust = root.querySelector('ui-companion');
  if (!button || !bust) throw new Error('both forms render');
  return { fixture, button, bust };
}

describe('UiCompanion', () => {
  afterEach(() => vi.useRealTimers());

  it('is named by its caller alone: every drawing is hidden', () => {
    const { button } = render();
    expect(button.getAttribute('aria-label')).toBe('Още от Пип');
    expect(button.textContent?.trim()).toBe('');
    for (const child of button.children) {
      expect(child.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('changes the hair with the look and keeps the head', () => {
    const { fixture, button } = render();
    const drawn = (selector: string) =>
      button.querySelector(selector)?.getAttribute('d');
    const head = drawn('.ui-companion__body > path');
    const seen = new Set<string | null | undefined>();
    for (const look of [
      'sleeping',
      'awake',
      'styled',
      'dapper',
      'golden',
    ] as const) {
      fixture.componentInstance.look.set(look);
      fixture.detectChanges();
      expect(button.dataset['look']).toBe(look);
      expect(drawn('.ui-companion__body > path')).toBe(head);
      seen.add(drawn('.ui-companion__hair path'));
      expect(button.querySelectorAll('.ui-companion__eyes rect')).toHaveLength(
        look === 'sleeping' ? 0 : 2,
      );
    }
    expect(seen.size).toBe(5);
  });

  it('puts hands over the edge, and none on a thumbnail', () => {
    const { button, bust } = render();
    expect(button.querySelector('.ui-companion__hands')).not.toBeNull();
    expect(bust.querySelector('.ui-companion__hands')).toBeNull();
    expect(bust.hasAttribute('data-thumbnail')).toBe(true);
  });

  it('hops and smiles on each tap, then looks ahead again', () => {
    vi.useFakeTimers();
    const { fixture, button, bust } = render();
    const open = () => button.querySelectorAll('.ui-companion__eyes').length;
    expect(button.hasAttribute('data-hop')).toBe(false);

    button.click();
    fixture.detectChanges();
    expect(button.dataset['hop']).toBe('odd');
    expect(open()).toBe(0);

    vi.advanceTimersByTime(600);
    button.click();
    fixture.detectChanges();
    expect(button.dataset['hop']).toBe('even');

    // The second tap starts the time again.
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(open()).toBe(0);
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(open()).toBe(1);

    (bust as HTMLElement).click();
    fixture.detectChanges();
    expect(bust.hasAttribute('data-hop')).toBe(false);
  });
});
