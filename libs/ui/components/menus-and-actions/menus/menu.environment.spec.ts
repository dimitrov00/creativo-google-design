import { NgTemplateOutlet } from '@angular/common';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiControlSizeDirective } from '@creativo/ui/foundations';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiMenu, UiMenuItem, UiMenuTrigger } from './menu';

@Component({
  imports: [
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiContextStage,
    UiControlSizeDirective,
  ],
  template: `
    <ui-context-stage
      uiContext="topBar"
      uiBackdrop="surface"
      uiControlSize="small"
    >
      <ui-menu [uiPresented]="open()" uiLabel="Действия">
        <button uiMenuTrigger type="button" data-testid="trigger">Още</button>
        <button uiMenuItem type="button" data-testid="item">Сподели</button>
      </ui-menu>
    </ui-context-stage>
  `,
})
class Host {
  readonly open = signal(true);
}

/** A template declared outside the menu, rendered in it by an outlet that
 *  is handed the menu's `contentInjector`, or is not. */
@Component({
  imports: [
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiContextStage,
    NgTemplateOutlet,
  ],
  template: `
    <ui-context-stage uiContext="topBar" uiBackdrop="surface">
      <ui-menu #menu [uiPresented]="true" uiLabel="Действия">
        <button uiMenuTrigger type="button">Още</button>
        <ng-container
          [ngTemplateOutlet]="acts"
          [ngTemplateOutletInjector]="handsIt() ? menu.contentInjector : null"
        />
      </ui-menu>
      <ng-template #acts>
        <button uiMenuItem type="button" data-testid="act">Сподели</button>
      </ng-template>
    </ui-context-stage>
  `,
})
class OutletHost {
  readonly handsIt = input(false);
}

describe('UiMenu — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiMenu));
    return {
      fixture,
      menu: debug.injector.get(UiMenu),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its items the menu on its material, stamped from the one signal', () => {
    const { fixture, menu, element } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="item"]')).toEqual(
      menu.environment(),
    );
    expect(menu.environment()).toMatchObject({
      context: 'menu',
      backdrop: 'material',
    });
    expect(element.dataset['uiProvides']).toBe('menu');
  });

  it('resets the styles a caller set above it for its items', () => {
    const { fixture } = render();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="item"]').controlSize,
    ).toBeUndefined();
  });

  it('leaves its trigger where the menu stands: the bar, with its styles', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="trigger"]')).toEqual(
      uiEnvironmentAt(fixture, 'ui-menu'),
    );
    expect(uiEnvironmentAt(fixture, '[data-testid="trigger"]')).toMatchObject({
      context: 'topBar',
      backdrop: 'surface',
      controlSize: 'small',
    });
  });

  it('stands a template declared outside it in the menu only through its contentInjector', () => {
    const at = (handsIt: boolean) => {
      const fixture = TestBed.createComponent(OutletHost);
      fixture.componentRef.setInput('handsIt', handsIt);
      fixture.detectChanges();
      return uiEnvironmentAt(fixture, '[data-testid="act"]');
    };

    expect(at(false)).toMatchObject({ context: 'topBar', backdrop: 'surface' });
    expect(at(true)).toMatchObject({ context: 'menu', backdrop: 'material' });
  });

  it('sets the control backdrop back to none on its surface, from the same signal', () => {
    const { fixture } = render();
    const surface = (fixture.nativeElement as HTMLElement).querySelector(
      '.ui-menu__surface',
    ) as HTMLElement;

    expect(surface.style.getPropertyValue('--ui-control-backdrop')).toBe(
      'none',
    );
  });
});
