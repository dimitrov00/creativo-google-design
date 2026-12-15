import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UI_CONTROL_BACKDROP_FROSTED } from '../floating-chrome/control-backdrop';
import { UiSheetActionBar } from './sheet-action-bar';

@Component({
  imports: [UiSheetActionBar, UiContextStage],
  template: `
    <ui-context-stage uiContext="card">
      <ui-sheet-action-bar [uiVisible]="true">
        <button type="button" data-testid="secondary">Отказ</button>
        <button type="button" uiPrimaryAction data-testid="primary">
          Запази
        </button>
      </ui-sheet-action-bar>
    </ui-context-stage>
  `,
})
class Host {}

describe('UiSheetActionBar — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiSheetActionBar));
    return {
      fixture,
      bar: debug.injector.get(UiSheetActionBar),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its actions the floating bar, stamped from the one signal', () => {
    const { fixture, bar, element } = render();

    for (const action of ['secondary', 'primary']) {
      expect(uiEnvironmentAt(fixture, `[data-testid="${action}"]`)).toEqual(
        bar.environment(),
      );
    }
    expect(bar.environment().context).toBe('floatingBar');
    expect(element.dataset['uiProvides']).toBe('floatingBar');
  });

  it('frosts its controls through the CSS channel, from the same signal', () => {
    const { element } = render();

    expect(element.style.getPropertyValue('--ui-control-backdrop')).toBe(
      UI_CONTROL_BACKDROP_FROSTED,
    );
  });

  it('stands where it is put: its own element reads the outer environment', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, 'ui-sheet-action-bar').context).toBe(
      'card',
    );
  });
});
