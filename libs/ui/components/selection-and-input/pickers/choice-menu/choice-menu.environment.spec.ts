import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiMenuTrigger } from '@creativo/ui/menus-and-actions';
import {
  UiChoiceLeading,
  UiChoiceMenu,
  type UiChoiceOption,
} from './choice-menu';

@Component({
  imports: [UiChoiceMenu, UiChoiceLeading, UiMenuTrigger, UiContextStage],
  template: `
    <ui-context-stage uiContext="listRow" uiBackdrop="surface">
      <ui-choice-menu
        [uiOptions]="options"
        [uiSelectedId]="selected()"
        uiLabel="Кой"
        [(uiPresented)]="open"
      >
        <button type="button" uiMenuTrigger data-testid="trigger">
          {{ selected() }}
        </button>
        <ng-template uiChoiceLeading let-option>
          <i [attr.data-testid]="'legend-' + option.id">{{ option.id }}</i>
        </ng-template>
        <p data-testid="after">Още</p>
      </ui-choice-menu>
    </ui-context-stage>
  `,
})
class Host {
  readonly options: readonly UiChoiceOption[] = [
    { id: 'ivan', label: 'Иван', avatarSrc: null, testId: 'pick-ivan' },
    { id: 'niko', label: 'Нико', avatarSrc: null, testId: 'pick-niko' },
  ];
  readonly selected = signal<string | null>('ivan');
  readonly open = signal(true);
}

describe('UiChoiceMenu — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiChoiceMenu));
    return {
      fixture,
      picker: debug.injector.get(UiChoiceMenu),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives what the consumer writes inside it the menu, stamped from the one signal', () => {
    const { fixture, picker, element } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="after"]')).toEqual(
      picker.environment(),
    );
    expect(picker.environment()).toMatchObject({
      context: 'menu',
      backdrop: 'material',
    });
    expect(element.dataset['uiProvides']).toBe('menu');
  });

  it('leaves its trigger where the picker stands', () => {
    const { fixture } = render();

    expect(uiEnvironmentAt(fixture, '[data-testid="trigger"]')).toMatchObject({
      context: 'listRow',
      backdrop: 'surface',
    });
  });

  it('hands the consumer’s leading template the row it is drawn in, not the picker', () => {
    const { fixture } = render();

    // ngTemplateOutlet: declared under the picker, drawn in each row.
    expect(uiEnvironmentAt(fixture, '[data-testid="legend-ivan"]')).toEqual(
      uiEnvironmentAt(fixture, '[data-testid="pick-ivan"] .ui-list-row__label'),
    );
    expect(
      uiEnvironmentAt(fixture, '[data-testid="legend-ivan"]'),
    ).toMatchObject({ context: 'listRow', backgroundProminence: 'increased' });
    expect(
      uiEnvironmentAt(fixture, '[data-testid="legend-niko"]'),
    ).toMatchObject({ context: 'listRow', backgroundProminence: 'standard' });
  });

  it('a leading template follows its row as the choice moves', () => {
    const { fixture } = render();
    fixture.componentInstance.selected.set('niko');
    fixture.detectChanges();

    expect(
      uiEnvironmentAt(fixture, '[data-testid="legend-niko"]')
        .backgroundProminence,
    ).toBe('increased');
    expect(
      uiEnvironmentAt(fixture, '[data-testid="legend-ivan"]')
        .backgroundProminence,
    ).toBe('standard');
  });
});
