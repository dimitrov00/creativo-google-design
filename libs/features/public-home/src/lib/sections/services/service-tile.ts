import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { CompositionKind } from '@creativo/domains/catalog/components';
import { UiMediaCard } from '@creativo/ui/content';
import {
  UiIcon,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  CatalogWording,
  type ServiceVm,
  servicePriceFrom,
} from '@creativo/features/catalog-browser';

/**
 * One portrait service tile — the carousel card shared by the singles and
 * bundles shelves. The card IS `ui-media-card` (the same cover-art surface
 * the onboarding picker reads in — owner ruling 2026-07-28: one service
 * card, one register): cover art with the sanctioned media scrim and the
 * name/price caption inset over the picture, plus the bundle tell in the
 * trailing corner slot. The landing card carries no selection chip and no
 * info pill — the whole tile IS the details affordance here.
 *
 * Hover/press feedback is the shared `[data-interactive]` grammar; the
 * cover's hover zoom (the card's `--ui-media-card-zoom`, a hover's only)
 * is this tile's one signature embellishment.
 */
@Component({
  selector: 'cr-service-tile',
  imports: [
    TranslocoDirective,
    UiIcon,
    UiInteractiveDirective,
    UiMediaCard,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ng-container *transloco="let t">
      <button
        type="button"
        uiInteractive
        uiRadius="prominent"
        class="cr-services__tile"
        [attr.data-testid]="'service-tile-' + service().id"
        (click)="pressed.emit()"
      >
        <ui-media-card
          class="cr-services__card"
          uiRadius="prominent"
          uiRatio="4 / 5"
          [uiSrc]="service().coverSrc ?? null"
        >
          <!-- Graceful degradation — a scissors motif on a dark ground
               reads as intentional, never broken (v2 imageFallback), and
               keeps the white caption legible in both themes. -->
          <span uiPlaceholder class="cr-services__fallback">
            <ui-icon
              uiName="service.placeholder"
              class="cr-services__fallback-glyph"
            />
          </span>

          <!-- Caption rhythm is the media card's own (both lines project
               into its inset stack) — no local copy wrapper. -->
          <span
            uiCaption
            uiText
            uiFont="callout"
            uiWeight="bold"
            class="cr-services__name"
            >{{ words.text(service().name) }}</span
          >
          <ui-stack
            uiCaption
            uiAxis="horizontal"
            uiAlignment="center"
            uiSpacing="compact"
          >
            <span uiText uiFont="footnote" uiForegroundStyle="secondary">
              {{ t('landing.services.from') }}
              <span class="cr-services__price">{{
                words.price(servicePriceFrom(service()))
              }}</span>
            </span>
            @if (service().variants.length > 0) {
              <span
                uiText
                uiFont="footnote"
                uiForegroundStyle="secondary"
                class="cr-services__variants"
              >
                <ui-icon uiName="service.variants" />
                {{ service().variants.length }}
              </span>
            }
          </ui-stack>

          @if (service().compositionKind === CompositionKind.Bundle) {
            <span
              uiOverlayTrailing
              class="cr-services__bundle-chip"
              role="img"
              [attr.aria-label]="t('landing.services.bundle')"
            >
              <!-- Small rung of the fixed icon ladder — the disc is one step
                   under the 36px control tier, so its glyph takes the step
                   under 20. -->
              <ui-icon uiName="service.bundle" uiImageScale="small" />
            </span>
          }
        </ui-media-card>
      </button>
    </ng-container>
  `,
  styleUrl: './service-tile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceTileComponent {
  readonly service = input.required<ServiceVm>();
  readonly pressed = output();

  protected readonly words = inject(CatalogWording);
  protected readonly servicePriceFrom = servicePriceFrom;
  /** The dictionary, for the template's bundle mark (never a bare literal). */
  protected readonly CompositionKind = CompositionKind;
}
