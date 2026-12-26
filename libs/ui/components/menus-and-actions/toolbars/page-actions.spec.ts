import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { uiEnvironmentAt } from '@creativo/ui/foundations/testing';
import { UiToolbar } from './toolbar';
import { UiPageActions } from './page-actions';

@Component({
  selector: 'ui-booking-frame',
  imports: [UiToolbar],
  template: `<ui-toolbar uiPlacement="bottom"><ng-content /></ui-toolbar>`,
})
class BookingFrame {}

@Component({
  imports: [BookingFrame, UiPageActions],
  template: `<ui-booking-frame>
    <div uiPageActions>
      <span>Total</span>
      <button uiPrimaryAction type="button">Book</button>
    </div>
  </ui-booking-frame>`,
})
class BookingHost {}

it('preserves the floating toolbar context through a projected action group', () => {
  const fixture = TestBed.createComponent(BookingHost);
  fixture.detectChanges();
  expect(uiEnvironmentAt(fixture, 'button').context).toBe('floatingBar');
  expect(
    fixture.nativeElement.querySelector('.ui-page-actions > button')
      ?.textContent,
  ).toBe('Book');
});
