import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiSheetActionBar,
  UiSheetHeader,
} from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';

@Component({
  selector: 'sc-ex-modal-sheet-the-bar-and-the-dock-on-their-own',
  imports: [
    ScCaption,
    UiButton,
    UiListGroup,
    UiListRow,
    UiSheetActionBar,
    UiSheetHeader,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ui-stack uiSpacing="compact" uiAlignment="leading">
      <div
        class="modal-sheet-page__scroller"
        tabindex="0"
        role="region"
        aria-label="Services"
      >
        <ui-sheet-header>
          <span uiTitle aria-hidden="true">Services</span>
        </ui-sheet-header>
        <div class="modal-sheet-page__scroller-body">
          <h3 uiSheetLargeTitle uiText uiFont="largeTitle">Services</h3>
          <ul uiListGroup>
            <li uiListRow uiSize="regular">
              Haircut
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >45 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Fade
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >45 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Beard shaping
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >30 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Shave
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >30 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Color
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >90 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Blowout
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >30 min</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Balayage
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >2 h</span
              >
            </li>
            <li uiListRow uiSize="regular">
              Spa day
              <span
                uiTrailing
                uiText
                uiFont="callout"
                uiForegroundStyle="secondary"
                >3 h</span
              >
            </li>
          </ul>
        </div>
        <ui-sheet-action-bar uiAnchor="scroll" [uiVisible]="true">
          <button
            type="button"
            uiButton
            uiPrimaryAction
            uiButtonStyle="borderedProminent"
            uiControlSize="regular"
            [uiSpread]="true"
            (click)="saves.set(saves() + 1)"
          >
            Save
          </button>
        </ui-sheet-action-bar>
      </div>
      <p scCaption scLive>saved: {{ saves() }}</p>
    </ui-stack>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetTheBarAndTheDockOnTheirOwnExample {
  /** The stand-in scroller's docked button, counted. */
  protected readonly saves = signal(0);
}
