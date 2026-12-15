import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiControlSizeDirective } from '@creativo/ui/environment';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/environment/testing';
import { UiAlert, type UiAlertAction } from './alert';

@Component({
  imports: [UiAlert, UiContextStage, UiControlSizeDirective],
  template: `
    <ui-context-stage uiContext="floatingBar" uiControlSize="large">
      <ui-alert
        [uiPresented]="presented()"
        uiTitle="Отхвърли промените?"
        [uiActions]="actions"
      />
    </ui-context-stage>
  `,
})
class Host {
  readonly presented = signal(true);
  readonly actions: readonly UiAlertAction[] = [
    {
      id: 'discard',
      label: 'Отхвърли',
      role: 'destructive',
      testId: 'discard',
    },
    { id: 'keep', label: 'Остани', role: 'cancel', testId: 'keep' },
  ];
}

describe('UiAlert — where its content stands', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const debug = fixture.debugElement.query(By.directive(UiAlert));
    return {
      fixture,
      alert: debug.injector.get(UiAlert),
      element: debug.nativeElement as HTMLElement,
    };
  }

  it('gives its answers the alert on its material, stamped from the one signal', async () => {
    const { fixture, alert, element } = await render();

    for (const answer of ['discard', 'keep']) {
      expect(uiEnvironmentAt(fixture, `[data-testid="${answer}"]`)).toEqual(
        alert.environment(),
      );
    }
    expect(alert.environment()).toMatchObject({
      context: 'alert',
      backdrop: 'material',
    });
    expect(element.dataset['uiProvides']).toBe('alert');
  });

  it('resets the styles a caller set above it, as SwiftUI’s alerts do', async () => {
    const { fixture } = await render();

    expect(uiEnvironmentAt(fixture, 'ui-alert').controlSize).toBe('large');
    expect(
      uiEnvironmentAt(fixture, '[data-testid="keep"]').controlSize,
    ).toBeUndefined();
  });
});
