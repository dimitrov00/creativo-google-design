import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiListRow, type UiListRowVariant } from './list-row';

@Component({
  imports: [UiListRow, UiContextStage],
  template: `
    <ui-context-stage uiContext="list" uiBackdrop="surface">
      <ui-list-row [uiSelected]="selected()" [uiVariant]="variant()">
        <span uiLeading data-testid="leading">●</span>
        <span data-testid="label">Подстригване</span>
        <button uiTrailing type="button" data-testid="trailing">Още</button>
      </ui-list-row>
    </ui-context-stage>
  `,
})
class Host {
  readonly selected = signal(false);
  readonly variant = signal<UiListRowVariant>('plain');
}

describe('UiListRow — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiListRow));
    return {
      fixture,
      row: debug.injector.get(UiListRow),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives every slot the row, stamped from the one signal', () => {
    const { fixture, row, element } = render();

    for (const slot of ['leading', 'label', 'trailing']) {
      expect(uiEnvironmentAt(fixture, `[data-testid="${slot}"]`)).toEqual(
        row.environment(),
      );
    }
    expect(row.environment()).toMatchObject({
      context: 'listRow',
      backgroundProminence: 'standard',
    });
    expect(element.dataset['uiProvides']).toBe('listRow');
  });

  it('a chosen row raises its accessories, on both channels at once', () => {
    const { fixture, element } = render();
    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="trailing"]').backgroundProminence,
    ).toBe('increased');
    expect(element.dataset['uiProvides']).toBe('listRow');
  });

  it('a prominent row raises them too', () => {
    const { fixture } = render();
    fixture.componentInstance.variant.set('prominent');
    fixture.detectChanges();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="leading"]').backgroundProminence,
    ).toBe('increased');
  });

  it('stands in its list: its own element reads the outer environment', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, 'ui-list-row').context).toBe('list');
  });
});
