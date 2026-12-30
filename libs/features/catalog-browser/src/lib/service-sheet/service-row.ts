import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { CompositionKind } from '@creativo/domains/catalog/components';
import type { DurationMinutes } from '@creativo/domains/foundation/primitives';
import { UiAsyncImage } from '@creativo/ui/content';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiLineLimitDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack, UiListRow } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';

import { CatalogWording } from '../content/catalog-wording.service';
import type { ServiceVm } from '../content/catalog.vm';

/**
 * One navigable service row — the shape both catalog manifests read in:
 * a bundle's members and a barber's price list. Identical rows on purpose;
 * they are the same fact ("this service, at this price, one tap away") seen
 * from two directions, and rendering them twice would let them drift.
 *
 * HIG subtitle + right-detail row: leading identity thumbnail, the service
 * NAME as the primary label, an optional duration subtitle, and the price
 * as the one trailing value. A native `<button>` so Enter/Space and focus
 * come free — the row carries no nested controls.
 */
@Component({
  selector: 'cr-service-row',
  host: { role: 'listitem' },
  imports: [
    TranslocoDirective,
    UiAsyncImage,
    UiIcon,
    UiForegroundStyleDirective,
    UiInteractiveDirective,
    UiLineLimitDirective,
    UiListRow,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ng-container *transloco="let t">
      @let name = content.text(service().name);
      @let duration =
        minutes()
          ? minutes() + ' ' + t('landing.services.durationLabel')
          : null;
      @let bundle =
        service().compositionKind === CompositionKind.Bundle
          ? t('landing.services.bundle')
          : null;
      <!-- Keep the spoken action, then the same words the row shows, in
           reading order. Both prices and durations vary by barber. -->
      <button
        uiListRow
        type="button"
        [uiInteractive]="true"
        class="service-row"
        [attr.data-testid]="'service-row-' + service().id"
        [attr.aria-label]="
          t('landing.services.openService', { service: name }) +
          (duration ? ', ' + duration : '') +
          (bundle ? ', ' + bundle : '') +
          ', ' +
          price()
        "
        (click)="pressed.emit()"
      >
        <ui-async-image
          uiLeading
          class="service-row__thumb"
          uiRatio="1 / 1"
          uiRadius="regular"
          [uiRing]="true"
          [uiSrc]="service().coverSrc ?? null"
          [uiAlt]="''"
        >
          <span uiPlaceholder class="service-row__fallback">
            <ui-icon uiName="service.placeholder" />
          </span>
        </ui-async-image>

        <ui-stack uiSpacing="tight" class="service-row__identity">
          <!-- Two lines before it ellipsizes (≙ .lineLimit(2), as the
               bag's line names): at 320 one line cut «Класическо
               подстригване» to «Класич…», which named nothing. -->
          <span
            uiText
            uiFont="headline"
            uiLineLimit="2"
            class="service-row__name"
            >{{ name }}</span
          >
          <!-- ONE metadata subtitle, dot-separated (the performer-row
               grammar). A bundle is called out HERE rather than with a
               corner chip like the carousel tile: at a 36px thumbnail a
               chip would be an illegible speck, and the subtitle line is
               where a row's qualifying facts already live.

               Glyph AND word, unlike the duration's dropped clock. That
               rule is about a symbol restating its own unit label; this is
               a repeated CATEGORY mark, which is what HIG symbols are for
               — you spot the layers mark down a run without reading it,
               and it's the same pairing the sheet's bundle badge uses.

               The accent law (2026-09-29): the GLYPH is the orange, the
               word is ink. «Пакет» takes the primary ink back from the
               quiet line, so the mark reads a step over the duration
               beside it without a tinted small word. -->
          <ui-stack
            uiAxis="horizontal"
            uiSpacing="tight"
            uiAlignment="center"
            uiText
            uiFont="footnote"
            uiForegroundStyle="secondary"
            class="service-row__meta"
          >
            @if (duration) {
              <span>{{ duration }}</span>
            }
            @if (bundle) {
              @if (duration) {
                <span aria-hidden="true">·</span>
              }
              <span
                uiForegroundStyle="primary"
                class="service-row__bundle"
                data-testid="service-row-bundle"
              >
                <ui-icon uiName="service.bundle" uiForegroundStyle="accent" />
                {{ bundle }}
              </span>
            }
          </ui-stack>
        </ui-stack>

        <!-- No disclosure chevron: the price already occupies the
             trailing edge, and a chevron beside it is a second trailing
             mark saying what the row's own press feedback already says
             (owner ruling). -->
        <span uiTrailing class="service-row__price">{{ price() }}</span>
      </button>
    </ng-container>
  `,
  // Unscoped (landing sheet-section convention for DS-composed internals).
  encapsulation: ViewEncapsulation.None,
  styleUrl: './service-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRowComponent {
  readonly service = input.required<ServiceVm>();
  /** Pre-formatted money — the caller decides whether it's a "from" price
   *  (a bundle member, cheapest across barbers) or one barber's own. */
  readonly price = input.required<string>();
  /** Duration subtitle; omitted where the row's context already states it. */
  readonly minutes = input<DurationMinutes | undefined>(undefined);

  readonly pressed = output<void>();

  protected readonly content = inject(CatalogWording);
  /** The dictionary, for the template's bundle mark (never a bare literal). */
  protected readonly CompositionKind = CompositionKind;
}
