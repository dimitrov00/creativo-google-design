import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterLink } from '@angular/router';
import { UiForm } from '@creativo/ui/selection-and-input';
import { UiListRow } from '@creativo/ui/layout-and-organization';
@Component({
  imports: [UiForm, UiListRow, RouterLink],
  template: `
    <form uiForm>
      <a uiListRow routerLink="/f" data-testid="in-form">Работно време</a>
    </form>
  `,
})
class FormLinkHost {}
describe('UiListRow in a form', () => {
  it('drops the value in a form too: the input said wins over the columns the place lays out', async () => {
    @Component({
      imports: [UiForm, UiListRow],
      template: `
        <form uiForm>
          <ui-list-row data-testid="form-drop-row" uiTrailingDrops>
            Кой може да записва
            <span uiTrailing>Всички</span>
          </ui-list-row>
        </form>
      `,
    })
    class FormDropHost {}
    await TestBed.configureTestingModule({
      imports: [FormDropHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(FormDropHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="form-drop-row"]',
    ) as HTMLElement;
    // The place lays the row out in columns, and the row says it drops.
    expect(row.getAttribute('data-row-layout')).toBe('columns');
    expect(row.hasAttribute('data-trailing-drops')).toBe(true);
  });
  it('draws it in a form, whose rows are a grouped list’s cells too', () => {
    TestBed.configureTestingModule({
      imports: [FormLinkHost],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(FormLinkHost);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelectorAll(
        '[data-testid="in-form"] [data-name="nav.disclosure"]',
      ),
    ).toHaveLength(1);
  });
});
