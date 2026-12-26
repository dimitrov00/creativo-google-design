import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import {
  UiToolbar,
  type UiToolbarBackground,
  type UiToolbarPlacement,
} from './toolbar';

@Component({
  imports: [UiToolbar, UiContextStage],
  template: `
    <ui-context-stage uiContext="content" uiBackdrop="media">
      <ui-toolbar
        [uiPlacement]="placement()"
        [uiToolbarBackground]="background()"
      >
        <span data-testid="item">Добави</span>
      </ui-toolbar>
    </ui-context-stage>
  `,
})
class Host {
  readonly placement = signal<UiToolbarPlacement>('top');
  readonly background = signal<UiToolbarBackground>('automatic');
}

describe('UiToolbar — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = (fixture.nativeElement as HTMLElement).querySelector(
      'ui-toolbar',
    ) as HTMLElement;
    const toolbar = fixture.debugElement
      .query((node) => node.nativeElement === element)
      .injector.get(UiToolbar);
    return { fixture, element, toolbar };
  }

  it('gives its items the top bar on its own surface, stamped from the one signal', () => {
    const { fixture, element, toolbar } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="item"]')).toEqual(
      toolbar.environment(),
    );
    expect(toolbar.environment()).toMatchObject({
      context: 'topBar',
      backdrop: 'surface',
    });
    expect(element.dataset['uiProvides']).toBe('topBar');
  });

  it('an explicitly solid bottom toolbar gives the bottom bar, on both channels at once', () => {
    const { fixture, element } = render();
    fixture.componentInstance.background.set('solid');
    fixture.componentInstance.placement.set('bottom');
    fixture.detectChanges();

    expect(uiEnvironmentAt(fixture, '[data-testid="item"]').context).toBe(
      'bottomBar',
    );
    expect(element.dataset['uiProvides']).toBe('bottomBar');
  });

  it('a hidden background keeps whatever is behind the bar', () => {
    const { fixture } = render();
    fixture.componentInstance.background.set('hidden');
    fixture.detectChanges();

    expect(uiEnvironmentAt(fixture, '[data-testid="item"]')).toMatchObject({
      context: 'topBar',
      backdrop: 'media',
    });
  });

  it('stands where it is put: its own element reads the outer environment', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, 'ui-toolbar').context).toBe('content');
  });
});
