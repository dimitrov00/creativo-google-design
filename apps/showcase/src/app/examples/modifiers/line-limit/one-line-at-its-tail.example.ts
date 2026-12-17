import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

/**
 * A person's name over their part of the bag: a face-sized row with the
 * name and its sum. At one line the name never wraps and ends at its tail,
 * mid-word (≙ `.lineLimit(1)` with the default `.truncationMode(.tail)`);
 * at two it wraps and breaks between words.
 */
@Component({
  selector: 'sc-ex-line-limit-one-line-at-its-tail',
  imports: [ScFigure, ScFigures, UiTextDirective],
  template: `
    <sc-figures>
      <sc-figure scCaption="One line · the tail" scCode='uiLineLimit="1"'>
        <span class="sc-line-limit-row">
          <span uiText uiFont="headline" uiLineLimit="1"
            >Мария Иванова-Петрова</span
          >
          <span uiText uiFont="callout" uiForegroundStyle="secondary"
            >45,00 €</span
          >
        </span>
      </sc-figure>
      <sc-figure scCaption="Two lines" scCode='uiLineLimit="2"'>
        <span class="sc-line-limit-row">
          <span uiText uiFont="headline" uiLineLimit="2"
            >Мария Иванова-Петрова</span
          >
          <span uiText uiFont="callout" uiForegroundStyle="secondary"
            >45,00 €</span
          >
        </span>
      </sc-figure>
    </sc-figures>
  `,
  styleUrl: './line-limit.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineLimitOneLineAtItsTailExample {}
