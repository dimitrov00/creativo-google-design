import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiCard, type UiCardTone } from './card';

@Component({
  imports: [UiCard, UiContextStage],
  template: `
    <ui-context-stage uiContext="listRow" uiBackdrop="material">
      <ui-card [uiTone]="tone()" data-testid="card">
        <button type="button" data-testid="inside">Запази</button>
      </ui-card>
      <a uiCard href="#" data-testid="link-card">
        <span data-testid="inside-link">Виж</span>
      </a>
    </ui-context-stage>
  `,
})
class Host {
  readonly tone = signal<UiCardTone>('plain');
}

describe('UiCard — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.css('[data-testid="card"]'));
    return {
      fixture,
      card: debug.injector.get(UiCard),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its content the card, on its own surface, stamped from the one signal', () => {
    const { fixture, card, element } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="inside"]')).toEqual(
      card.environment(),
    );
    expect(card.environment()).toMatchObject({
      context: 'card',
      backdrop: 'surface',
      backgroundProminence: 'standard',
    });
    expect(element.dataset['uiProvides']).toBe('card');
  });

  it('an accent card raises what is in it (≙ backgroundProminence .increased)', () => {
    const { fixture } = render();
    fixture.componentInstance.tone.set('accent');
    fixture.detectChanges();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="inside"]').backgroundProminence,
    ).toBe('increased');
  });

  it('a muted card puts what is in it on its grey (`surfaceSecondary`)', () => {
    const { fixture, card } = render();
    fixture.componentInstance.tone.set('muted');
    fixture.detectChanges();

    expect(card.environment().backdrop).toBe('surfaceSecondary');
    expect(uiEnvironmentAt(fixture, '[data-testid="inside"]').backdrop).toBe(
      'surfaceSecondary',
    );
  });

  it('an elevated card puts what is in it on its lighter surface (`surfaceElevated`)', () => {
    const { fixture, card } = render();
    fixture.componentInstance.tone.set('elevated');
    fixture.detectChanges();

    expect(card.environment().backdrop).toBe('surfaceElevated');
    expect(uiEnvironmentAt(fixture, '[data-testid="inside"]').backdrop).toBe(
      'surfaceElevated',
    );
    fixture.componentInstance.tone.set('accent');
    fixture.detectChanges();
    expect(card.environment().backdrop).toBe('surface');
  });

  it('a link card provides the same', () => {
    const { fixture } = render();
    const link = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="link-card"]',
    ) as HTMLElement;

    expect(
      uiEnvironmentAt(fixture, '[data-testid="inside-link"]').context,
    ).toBe('card');
    expect(link.dataset['uiProvides']).toBe('card');
  });

  it('stands where it is put: its own element reads the outer environment', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="card"]')).toMatchObject({
      context: 'listRow',
      backdrop: 'material',
    });
  });
});
