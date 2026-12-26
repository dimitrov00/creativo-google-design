import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiControlSizeDirective } from '@creativo/ui/foundations';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiTab, UiTabBar } from './tab-bar';

@Component({
  imports: [UiTab, UiTabBar, UiContextStage, UiControlSizeDirective],
  template: `
    <ui-context-stage uiContext="content" uiControlSize="large">
      <nav uiTabBar aria-label="Навигация">
        <a
          uiTab
          href=""
          uiIcon="tab.home"
          [uiSelected]="true"
          data-testid="home"
          >Начало</a
        >
        <a uiTab href="" uiIcon="tab.visits" data-testid="visits">Часове</a>
      </nav>
    </ui-context-stage>
  `,
})
class Host {}

describe('UiTabBar — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiTabBar));
    return {
      fixture,
      bar: debug.injector.get(UiTabBar),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its tabs the tab bar on its material, stamped from the one signal', () => {
    const { fixture, bar, element } = render();

    for (const tab of ['home', 'visits']) {
      expect(uiEnvironmentAt(fixture, `[data-testid="${tab}"]`)).toEqual(
        bar.environment(),
      );
    }
    expect(bar.environment()).toMatchObject({
      context: 'tabBar',
      backdrop: 'material',
    });
    expect(element.dataset['uiProvides']).toBe('tabBar');
  });

  it('resets the styles a caller set above it, as SwiftUI’s tab bar does', () => {
    const { fixture } = render();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="home"]').controlSize,
    ).toBeUndefined();
  });
});
