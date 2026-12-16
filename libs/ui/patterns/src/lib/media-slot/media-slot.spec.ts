import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { uiEnvironmentAt } from '@creativo/ui/environment/testing';
import { UiOccasionBand, UiOccasionDetail } from '../coupon-card/occasion-band';
import { UiPassBadge, UiPassCard } from '../pass-card/pass-card';
import { UI_SHEET_HEADLINE } from '../sheet-headline/sheet-headline';

/*
 * THE MEDIA SLOTS (docs/designs/contextual-styling.md § 4): a slot drawn on
 * a photograph or the solid accent gives what stands in it the media behind
 * it, so its badge is the on-media plate with nothing written. Read where
 * the badge would stand, and beside the slot, where nothing changes.
 */

@Component({
  imports: [
    UI_SHEET_HEADLINE,
    UiOccasionBand,
    UiOccasionDetail,
    UiPassBadge,
    UiPassCard,
  ],
  template: `
    <ui-sheet-headline uiHeadlineStyle="hero">
      <h2 uiSheetLargeTitle>Георги Петров</h2>
      <span uiHeadlineMedia class="face"></span>
      <span uiHeadlinePlate class="plate">Злато</span>
    </ui-sheet-headline>
    <ui-pass-card uiLabel="Карта за лоялност" uiFigure="371">
      <span uiPassBadge class="pass-badge">Злато</span>
    </ui-pass-card>
    <ui-occasion-band uiTitle="Имен ден">
      <span uiOccasionDetail class="detail">Георгьовден</span>
    </ui-occasion-band>
    <span class="beside">Злато</span>
  `,
})
class Slots {}

describe('the media slots', () => {
  it('give what stands in them the media behind it, and nothing else', () => {
    const fixture = TestBed.createComponent(Slots);
    fixture.detectChanges();

    for (const slot of ['.plate', '.pass-badge', '.detail']) {
      expect(uiEnvironmentAt(fixture, slot).backdrop).toBe('media');
    }
    expect(uiEnvironmentAt(fixture, '.beside').backdrop).toBe('surface');
  });
});
