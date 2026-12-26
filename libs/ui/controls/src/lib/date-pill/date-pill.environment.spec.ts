import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { localDate } from '@creativo/domains/contracts/testing';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiDatePill } from './date-pill';

@Component({
  imports: [UiDatePill, UiContextStage],
  template: `
    <ui-context-stage uiContext="topBar" uiBackdrop="surface">
      <ui-date-pill [uiSelected]="day" uiLocale="bg" [(uiPresented)]="open" />
    </ui-context-stage>
  `,
})
class Host {
  readonly day = localDate('2026-12-15');
  readonly open = signal(true);
}

describe('UiDatePill — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture };
  }

  it('leaves its trigger in the bar it stands in, not in its own menu', () => {
    const { fixture } = render();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="ui-date-pill"]'),
    ).toMatchObject({ context: 'topBar', backdrop: 'surface' });
  });

  it('gives the calendar the menu it opens in', () => {
    const { fixture } = render();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="ui-date-pill-calendar"]'),
    ).toMatchObject({ context: 'menu', backdrop: 'material' });
  });

  it('does not provide on its own host: the pill itself stands where it is put', () => {
    const { fixture } = render();
    const pill = (fixture.nativeElement as HTMLElement).querySelector(
      'ui-date-pill',
    ) as HTMLElement;

    expect(pill.dataset['uiProvides']).toBeUndefined();
    expect(
      pill.querySelector('ui-menu')?.getAttribute('data-ui-provides'),
    ).toBe('menu');
  });
});
