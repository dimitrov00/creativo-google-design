import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import {
  type UiChoiceTile,
  UiChoiceTiles,
} from '@creativo/ui/selection-and-input';
import {
  UiStack,
  UiDisclosureGroup,
  UiListGroup,
} from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';

import { ScCaption } from '@creativo/showcase/shared/caption';

/**
 * A label of its own (≙ `DisclosureGroup(isExpanded:content:label:)`): the
 * row's name over a line that says what it is, the value it comes to that
 * steps aside while the tiles show it, and the row lined up with the
 * label's top (`uiAlignment="leading"`).
 */
@Component({
  selector: 'sc-ex-disclosure-group-a-label-of-its-own',
  imports: [
    ScCaption,
    UiChoiceTiles,
    UiDisclosureGroup,
    UiForegroundStyleDirective,
    UiListGroup,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ui-stack uiSpacing="tight" uiAlignment="stretch" class="dg-column">
      <ui-list-group>
        <ui-disclosure-group uiAlignment="leading" [(uiExpanded)]="open">
          <ui-stack uiDisclosureLabel uiSpacing="none">
            <span>Бакшиш</span>
            <span uiText uiFont="footnote" uiForegroundStyle="secondary"
              >Оставен от клиента</span
            >
          </ui-stack>
          <span
            uiTrailing
            class="dg-value"
            [class.dg-value--gone]="open()"
            [uiForegroundStyle]="tip() === 'none' ? 'secondary' : 'success'"
            >{{ value() }}</span
          >
          <ui-choice-tiles
            uiLabel="Бакшиш"
            [uiTiles]="tiles"
            [uiSelectedId]="tip()"
            (uiPicked)="tip.set($event)"
          />
        </ui-disclosure-group>
      </ui-list-group>
      <p scCaption scLive>uiExpanded={{ open() }}</p>
    </ui-stack>
  `,
  styles: `
    .dg-column {
      inline-size: 100%;
      max-inline-size: 22rem;
    }
    /* The value, once: while the tiles show it, the row's reading steps
       aside by the caller's own class bound to the group's state. */
    .dg-value {
      transition: opacity var(--sys-motion-duration-regular)
        var(--sys-motion-ease-standard);
    }
    .dg-value--gone {
      opacity: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisclosureGroupALabelOfItsOwnExample {
  protected readonly open = signal(false);
  protected readonly tiles: readonly UiChoiceTile[] = [
    { id: '50', label: '0,50 €' },
    { id: '100', label: '1,00 €' },
    { id: '200', label: '2,00 €' },
    { id: 'none', label: 'Без' },
  ];
  protected readonly tip = signal('none');
  protected readonly value = computed(
    () => this.tiles.find((tile) => tile.id === this.tip())?.label ?? '',
  );
}
