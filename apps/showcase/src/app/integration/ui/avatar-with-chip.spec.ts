import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiAvatar, UiAvatarGroup } from '@creativo/ui/content';
import { UiChip } from '@creativo/ui/selection-and-input';
@Component({
  imports: [UiAvatar, UiAvatarGroup, UiChip],
  template: `
    <button uiChip class="chip-regular">
      <ui-avatar uiName="Ана Чек" />
      Ана
    </button>
    <button uiChip uiControlSize="large" class="chip-large">
      <ui-avatar uiName="Ана Чек" />
      Ана
    </button>
    <button uiChip class="chip-words">Ана</button>
    <button uiChip class="chip-group">
      <ui-avatar-group>
        <ui-avatar uiName="Ана Чек" />
        <ui-avatar uiName="Иван Колев" />
      </ui-avatar-group>
      Двама
    </button>
  `,
})
class ChipHost {}

function sizeIn(host: HTMLElement, holder: string): string | undefined {
  const avatar = host.querySelector<HTMLElement>(`${holder} ui-avatar`);
  return avatar?.dataset['controlSize'];
}

describe('ui-avatar · what holds it gives it its size', () => {
  function render(): HTMLElement {
    const fixture = TestBed.createComponent(ChipHost);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is one rung under the chip’s size in a chip, and the chip says it holds a face', () => {
    const host = render();
    expect(sizeIn(host, '.chip-regular')).toBe('small');
    expect(sizeIn(host, '.chip-large')).toBe('regular');
    for (const chip of ['.chip-regular', '.chip-large', '.chip-group']) {
      expect(host.querySelector(chip)?.hasAttribute('data-face')).toBe(true);
    }
    expect(host.querySelector('.chip-words')?.hasAttribute('data-face')).toBe(
      false,
    );
  });

  it('gives a group inside a chip the smaller size and passes it to the faces', () => {
    const host = render();
    const inChip = host.querySelector<HTMLElement>(
      '.chip-group ui-avatar-group',
    );
    expect(inChip?.dataset['controlSize']).toBe('small');
    expect(sizeIn(host, '.chip-group ui-avatar-group')).toBe('small');
  });
});
