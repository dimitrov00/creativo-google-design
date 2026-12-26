import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RouterLink, provideRouter } from '@angular/router';
import {
  UiContextStage,
  renderInEachContext,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiListRow } from '../list-row/list-row';
import { UiListGroup } from './list-group';

/** A row declared outside the group, stamped in it by an outlet that is
 *  handed the group's `contentInjector`, or is not — beside a row written
 *  inside it, the look it should match. Both forms of the group, each
 *  named by a bare reference: on a component's host it names the
 *  component, an attribute selector's (`ul[uiListGroup]`) included. */
@Component({
  imports: [
    UiContextStage,
    UiListGroup,
    UiListRow,
    NgTemplateOutlet,
    RouterLink,
  ],
  template: `
    <ui-context-stage uiContext="content" uiBackdrop="surface">
      <ui-list-group #group>
        <a uiListRow routerLink="/one" data-testid="inline">Вътре</a>
        <ng-container
          [ngTemplateOutlet]="person"
          [ngTemplateOutletInjector]="handsIt() ? group.contentInjector : null"
        />
      </ui-list-group>
      <ul uiListGroup #list>
        <ng-container
          [ngTemplateOutlet]="item"
          [ngTemplateOutletInjector]="handsIt() ? list.contentInjector : null"
        />
      </ul>
      <ng-template #person>
        <a uiListRow routerLink="/two" data-testid="stamped">Отвън</a>
      </ng-template>
      <ng-template #item>
        <li uiListRow data-testid="stamped-item">Отвън</li>
      </ng-template>
    </ui-context-stage>
  `,
})
class OutletHost {
  readonly handsIt = input(false);
}

describe('UiListGroup — where its content stands', () => {
  it('gives its rows the list on the segment grey they paint, stamped from the one signal', () => {
    const matrix = renderInEachContext({
      template:
        '<ui-list-group><span data-testid="row">Ред</span></ui-list-group>',
      imports: [UiListGroup],
      contexts: ['content', 'card'],
      backdrop: 'media',
    });

    for (const context of matrix.contexts) {
      const element = matrix.at(context);
      const group = matrix.fixture.debugElement
        .query((node) => node.nativeElement === element)
        .injector.get(UiListGroup);
      expect(group.environment()).toMatchObject({
        context: 'list',
        backdrop: 'surfaceSecondary',
      });
      expect(element.dataset['uiProvides']).toBe('list');
    }
    expect(
      uiEnvironmentAt(
        matrix.fixture,
        '[data-ui-cell="card"] [data-testid="row"]',
      ),
    ).toMatchObject({ context: 'list', backdrop: 'surfaceSecondary' });
  });

  it('in a menu, keeps the menu’s material behind its translucent rows', () => {
    const matrix = renderInEachContext({
      template: '<ul uiListGroup><li data-testid="row">Ред</li></ul>',
      imports: [UiListGroup],
      contexts: ['menu'],
      backdrop: 'material',
    });

    expect(
      uiEnvironmentAt(matrix.fixture, '[data-testid="row"]'),
    ).toMatchObject({ context: 'list', backdrop: 'material' });
    expect(matrix.at('menu').dataset['uiProvides']).toBe('list');
  });

  it('is found by its directive, so a nav group provides too', () => {
    const matrix = renderInEachContext({
      template:
        '<nav uiListGroup><a href="#" data-testid="link">Начало</a></nav>',
      imports: [UiListGroup],
      contexts: ['content'],
    });

    expect(
      matrix.fixture.debugElement.query(By.directive(UiListGroup)),
    ).not.toBeNull();
    expect(
      uiEnvironmentAt(matrix.fixture, '[data-testid="link"]').context,
    ).toBe('list');
  });

  it('stands a row declared outside it in the group only through its contentInjector', () => {
    const render = (handsIt: boolean) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const fixture = TestBed.createComponent(OutletHost);
      fixture.componentRef.setInput('handsIt', handsIt);
      fixture.detectChanges();
      const at = (testId: string) =>
        (fixture.nativeElement as HTMLElement).querySelector(
          `[data-testid="${testId}"]`,
        ) as HTMLElement;
      const drawn = (row: HTMLElement) => ({
        context: row.dataset['uiContext'],
        background: row.dataset['rowBackground'],
        chevron: row.querySelector('.ui-list-row__disclosure') !== null,
      });
      return {
        inline: drawn(at('inline')),
        stamped: drawn(at('stamped')),
        item: drawn(at('stamped-item')),
      };
    };

    // Without it, DI follows the declaration: the page's content look, no
    // segment and no chevron — the trap a stamped row fell into.
    const left = render(false);
    expect(left.stamped).toEqual({
      context: 'content',
      background: left.stamped.background,
      chevron: false,
    });
    expect(left.stamped.background).not.toBe('segment');
    expect(left.item.context).toBe('content');

    // Handed the group's injector, the stamped row is a row of the group:
    // the segment, and the chevron a router link draws there, exactly as
    // the row written inside it.
    const placed = render(true);
    expect(placed.inline).toEqual({
      context: 'list',
      background: 'segment',
      chevron: true,
    });
    expect(placed.stamped).toEqual(placed.inline);
    expect(placed.item).toMatchObject({
      context: 'list',
      background: 'segment',
    });
  });

  afterEach(() => TestBed.resetTestingModule());
});
