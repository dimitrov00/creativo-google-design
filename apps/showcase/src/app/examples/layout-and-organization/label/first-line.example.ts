import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

@Component({
  selector: 'sc-ex-label-first-line',
  imports: [ScFigure, ScFigures, UiLabel],
  template: `
    <sc-figures>
      <sc-figure scCaption="Centred" scCode='uiAlignment="center"'>
        <ui-label class="sc-ex-label-first-line__narrow" uiIcon="location.place"
          >бул. „Цар Симеон Велики“ 120, Стара Загора</ui-label
        >
      </sc-figure>
      <sc-figure
        scCaption="On the first line"
        scCode='uiAlignment="firstTextBaseline"'
      >
        <ui-label
          class="sc-ex-label-first-line__narrow"
          uiIcon="location.place"
          uiAlignment="firstTextBaseline"
          >бул. „Цар Симеон Велики“ 120, Стара Загора</ui-label
        >
      </sc-figure>
    </sc-figures>
  `,
  // The room a sheet's address row has: narrow enough that the title wraps,
  // its lines starting at the leading edge as a sheet's row sets them (the
  // figure centres what it holds).
  styles: `
    .sc-ex-label-first-line__narrow {
      max-inline-size: 11rem;
      text-align: start;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelFirstLineExample {}
