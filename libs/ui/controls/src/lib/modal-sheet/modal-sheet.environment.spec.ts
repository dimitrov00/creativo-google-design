import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiSectionHeader, UiSheetHeader } from '@creativo/ui/patterns';
import { UiModalSheet, UiSheetLeading } from './modal-sheet';

/** Declared inside a chosen row, as a feature declares a sheet beside the
 *  row that opens it: the sheet's body must not stand in the row. */
@Component({
  imports: [UiModalSheet, UiSheetLeading, UiContextStage, UiSectionHeader],
  template: `
    <ui-context-stage
      uiContext="listRow"
      uiBackdrop="material"
      uiBackgroundProminence="increased"
    >
      <ui-modal-sheet
        sheetId="sheet"
        labelledBy="sheet-title"
        closeLabel="Затвори"
        [open]="true"
      >
        <button sheet-leading type="button" data-testid="back">Назад</button>
        <p sheet-title>Услуги</p>
        <p data-testid="body">Подстригване</p>
        <ui-section-header data-testid="heading">
          <h3 uiTitle>2026</h3>
        </ui-section-header>
      </ui-modal-sheet>
    </ui-context-stage>
  `,
})
class Host {}

describe('UiModalSheet — where its content stands', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiModalSheet));
    return {
      fixture,
      sheet: debug.injector.get(UiModalSheet),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its body plain content on its own surface, stamped from the one signal', async () => {
    const { fixture, sheet, element } = await render();

    expect(uiEnvironmentAt(fixture, '[data-testid="body"]')).toEqual(
      sheet.environment(),
    );
    expect(sheet.environment()).toMatchObject({
      context: 'content',
      backdrop: 'surface',
      backgroundProminence: 'standard',
      headerProminence: 'standard',
    });
    expect(element.dataset['uiProvides']).toBe('content');
  });

  it('makes every heading in its body the list label, with nothing written on it (§ 5.9)', async () => {
    const { fixture } = await render();
    const heading = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="heading"]',
    ) as HTMLElement;

    expect(heading.dataset['uiContext']).toBe('content');
    expect(heading.dataset['headerProminence']).toBe('standard');
  });

  it('stands its own close control in the header’s top bar', async () => {
    const { fixture } = await render();

    expect(
      uiEnvironmentAt(fixture, 'button[aria-label="Затвори"]').context,
    ).toBe('topBar');
  });

  it('stands what fills [sheet-leading] in the header, not the body (projection, § 3.5)', async () => {
    const { fixture } = await render();
    const header = fixture.debugElement
      .query(By.directive(UiSheetHeader))
      .injector.get(UiSheetHeader);

    expect(uiEnvironmentAt(fixture, '[data-testid="back"]')).toEqual(
      header.environment(),
    );
    expect(uiEnvironmentAt(fixture, '[data-testid="back"]').context).toBe(
      'topBar',
    );
  });
});
