import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type UiButtonRole, UiButton } from '@creativo/ui/menus-and-actions';
import type { UiButtonStyle, UiControlSize } from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

interface ButtonStyleRow {
  /** The style as a caption says it. */
  readonly name: string;
  readonly style: UiButtonStyle;
  readonly role?: UiButtonRole;
}

@Component({
  selector: 'sc-ex-button-styles-and-sizes',
  imports: [ScFigure, ScFigures, UiButton, UiStack],
  template: `
    <ui-stack uiSpacing="loose">
      @for (row of styleRows; track row.name) {
        <sc-figures>
          @for (size of sizes; track size) {
            <sc-figure
              [scCaption]="row.name + ', ' + size"
              [scCode]="codeOf(row, size)"
            >
              <button
                uiButton
                [uiButtonStyle]="row.style"
                [uiRole]="row.role"
                [uiControlSize]="size"
                type="button"
              >
                Book now
              </button>
            </sc-figure>
          }
        </sc-figures>
      }
    </ui-stack>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonStylesAndSizesExample {
  /** One row per uiButtonStyle; glass lives on the media canvas instead. */
  protected readonly styleRows: ButtonStyleRow[] = [
    { name: 'Prominent', style: 'borderedProminent' },
    { name: 'Bordered', style: 'bordered' },
    { name: 'Stroked', style: 'strokedBorder' },
    { name: 'Plain', style: 'plain' },
    { name: 'Destructive', style: 'borderedProminent', role: 'destructive' },
  ];
  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];

  /** The attributes that produce one cell of the style-by-size table. */
  protected codeOf(row: ButtonStyleRow, size: UiControlSize): string {
    const role = row.role ? ` uiRole="${row.role}"` : '';
    return `uiButtonStyle="${row.style}"${role} uiControlSize="${size}"`;
  }
}
