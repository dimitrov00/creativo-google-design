import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiSheetActionBar } from '../sheet-action-bar/sheet-action-bar';
import { UiDetailSheet, UiDetailSheetActions } from './detail-sheet';

@Component({
  imports: [UiDetailSheet, UiDetailSheetActions, UiContextStage],
  template: `
    <ui-context-stage uiContext="card" uiBackgroundProminence="increased">
      <ui-detail-sheet
        uiSheetId="sheet"
        uiTitle="Подстригване"
        uiCloseLabel="Затвори"
      >
        <section sheet-sections data-testid="sections">Цена</section>
        <button sheet-actions type="button" uiPrimaryAction data-testid="book">
          Запази час
        </button>
      </ui-detail-sheet>
    </ui-context-stage>
  `,
})
class Host {}

/** A composite that passes the slot on, as the catalog's service sheet
 *  does: the slot marker on an `ng-container` it projects as the slot. */
@Component({
  selector: 'ui-test-composite-sheet',
  imports: [UiDetailSheet, UiDetailSheetActions],
  template: `
    <ui-detail-sheet
      uiSheetId="sheet"
      uiTitle="Подстригване"
      uiCloseLabel="Затвори"
    >
      <ng-container sheet-actions ngProjectAs="[sheet-actions]">
        <ng-content select="[composite-actions]" />
      </ng-container>
    </ui-detail-sheet>
  `,
})
class CompositeSheet {}

@Component({
  imports: [CompositeSheet, UiDetailSheetActions],
  template: `
    <ui-test-composite-sheet>
      <button composite-actions sheet-actions type="button" data-testid="book">
        Запази час
      </button>
    </ui-test-composite-sheet>
  `,
})
class CompositeHost {}

describe('UiDetailSheet — where its content stands', () => {
  async function render<T>(host: new () => T) {
    const fixture = TestBed.createComponent(host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('gives its body plain content on its own surface, stamped from the one signal', async () => {
    const fixture = await render(Host);
    const debug = fixture.debugElement.query(By.directive(UiDetailSheet));
    const sheet = debug.injector.get(UiDetailSheet);

    expect(uiEnvironmentAt(fixture, '[data-testid="sections"]')).toEqual(
      sheet.environment(),
    );
    expect(sheet.environment()).toMatchObject({
      context: 'content',
      backdrop: 'surface',
      backgroundProminence: 'standard',
      headerProminence: 'standard',
    });
    expect((debug.nativeElement as HTMLElement).dataset['uiProvides']).toBe(
      'content',
    );
  });

  it('stands what fills [sheet-actions] in the docked bar, not the body (projection, § 3.5)', async () => {
    const fixture = await render(Host);
    const bar = fixture.debugElement
      .query(By.directive(UiSheetActionBar))
      .injector.get(UiSheetActionBar);

    expect(uiEnvironmentAt(fixture, '[data-testid="book"]')).toEqual(
      bar.environment(),
    );
    expect(uiEnvironmentAt(fixture, '[data-testid="book"]').context).toBe(
      'floatingBar',
    );
  });

  it('a composite that passes the slot on stands its actions in the bar too', async () => {
    const fixture = await render(CompositeHost);

    expect(uiEnvironmentAt(fixture, '[data-testid="book"]').context).toBe(
      'floatingBar',
    );
  });
});
