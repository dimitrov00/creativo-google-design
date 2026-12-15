import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { uiEnvironmentAt } from '@creativo/ui/environment/testing';
import { UI_CONTROL_BACKDROP_FROSTED } from '../floating-chrome/control-backdrop';
import { UiSheetHeader } from './sheet-header';

@Component({
  imports: [UiSheetHeader],
  template: `
    <ui-sheet-header [uiCollapsed]="collapsed()" [uiPage]="page()">
      <button uiLeading type="button" data-testid="leading">Назад</button>
      <span uiTitle data-testid="title">Услуги</span>
      <button uiTrailing type="button" data-testid="trailing">Готово</button>
    </ui-sheet-header>
  `,
})
class Host {
  readonly collapsed = signal(false);
  readonly page = signal(false);
}

describe('UiSheetHeader — where its content stands', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiSheetHeader));
    const header = debug.injector.get(UiSheetHeader);
    const element = debug.nativeElement as HTMLElement;
    return { fixture, header, element };
  }

  it('gives every slot the top bar, stamped from the one signal', () => {
    const { fixture, header, element } = render();

    for (const slot of ['leading', 'title', 'trailing']) {
      expect(uiEnvironmentAt(fixture, `[data-testid="${slot}"]`)).toEqual(
        header.environment(),
      );
    }
    expect(header.environment()).toMatchObject({
      context: 'topBar',
      backdrop: 'surface',
    });
    expect(element.dataset['uiProvides']).toBe('topBar');
  });

  it('in a sheet, puts its slots on material once the bar has landed', () => {
    const { fixture, element } = render();
    fixture.componentInstance.collapsed.set(true);
    fixture.detectChanges();

    expect(uiEnvironmentAt(fixture, '[data-testid="trailing"]').backdrop).toBe(
      'material',
    );
    // A sheet's bar writes no control backdrop: its controls keep their own.
    expect(element.style.getPropertyValue('--ui-control-backdrop')).toBe('');
  });

  it('on a page, keeps the surface and frosts its controls through the CSS channel', () => {
    const { fixture, element } = render();
    fixture.componentInstance.page.set(true);
    fixture.componentInstance.collapsed.set(true);
    fixture.detectChanges();

    expect(uiEnvironmentAt(fixture, '[data-testid="trailing"]').backdrop).toBe(
      'surface',
    );
    expect(element.style.getPropertyValue('--ui-control-backdrop')).toBe(
      UI_CONTROL_BACKDROP_FROSTED,
    );
  });
});
