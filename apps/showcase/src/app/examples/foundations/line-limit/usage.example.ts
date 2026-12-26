import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiTextDirective } from '@creativo/ui/foundations';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

/**
 * One name in one narrow column, three ways: cut after a line, after two,
 * and free to wrap. `uiText` carries the limit, so the example imports
 * that alone.
 */
@Component({
  selector: 'sc-ex-line-limit-usage',
  imports: [ScFigure, ScFigures, UiTextDirective],
  template: `
    <sc-figures>
      <sc-figure scCaption="One line" scCode='uiLineLimit="1"'>
        <span class="sc-line-limit-column" uiText uiFont="body" uiLineLimit="1"
          >Безплатно оформяне на брада с гореща кърпа</span
        >
      </sc-figure>
      <sc-figure scCaption="Two lines" scCode='uiLineLimit="2"'>
        <span class="sc-line-limit-column" uiText uiFont="body" uiLineLimit="2"
          >Безплатно оформяне на брада с гореща кърпа</span
        >
      </sc-figure>
      <sc-figure scCaption="No limit" scCode="no uiLineLimit">
        <span class="sc-line-limit-column" uiText uiFont="body"
          >Безплатно оформяне на брада с гореща кърпа</span
        >
      </sc-figure>
    </sc-figures>
  `,
  styleUrl: './line-limit.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineLimitUsageExample {}
