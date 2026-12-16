import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Locale } from '@core/primitives';
import { UiButton } from '@creativo/ui/button';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { LanguageService } from '../language.service';
import { ThemeService } from './theme.service';
import { UiBackdropDirective } from '@creativo/ui/environment';

/**
 * Locale + theme control pair — v2 `locale-theme-toggle.tsx`.
 *   overlay — chrome-media chips over the dark hero video;
 *   toolbar — track chips on solid surfaces (menu, footer), toolbar-tinted
 *             ink (accent in light / foreground in dark) like v2's
 *             `toolbarControl({ surface: 'track' })`.
 * Chips ride uiButton whole: base typography (callout 600), the bordered /
 * glass hover tiers, and the exact 44px regular size — the theme chip is
 * a square member of the header chip group, its label the glyph alone.
 */
@Component({
  selector: 'cr-locale-theme-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiBackdropDirective, TranslocoDirective, UiButton, UiIcon, UiLabel],
  host: { class: 'cr-prefs', '[attr.data-variant]': 'variant()' },
  template: `
    <ng-container *transloco="let t">
      <button
        type="button"
        uiButton
        [uiButtonStyle]="variant() === 'overlay' ? 'glass' : 'bordered'"
        [uiBackdrop]="variant() === 'overlay' ? 'media' : undefined"
        uiButtonBorderShape="capsule"
        uiControlSize="regular"
        data-testid="landing-locale-toggle"
        [attr.aria-label]="
          t('landing.nav.locale') + ': ' + t('landing.prefs.localeCode')
        "
        (click)="toggleLocale()"
      >
        <!-- Locale glyph is a compact accessory beside the code label:
             uiImageScale="small" (16px, fixed icon ladder) — the old local
             15px override, snapped to the nearest rung. -->
        <ui-icon
          uiName="prefs.language"
          uiImageScale="small"
          class="cr-prefs__glyph"
        />
        {{ t('landing.prefs.localeCode') }}
      </button>
      <button
        type="button"
        uiButton
        [uiButtonStyle]="variant() === 'overlay' ? 'glass' : 'bordered'"
        [uiBackdrop]="variant() === 'overlay' ? 'media' : undefined"
        uiButtonBorderShape="capsule"
        uiControlSize="regular"
        data-testid="landing-theme-toggle"
        (click)="theme.toggle()"
      >
        <!-- Theme glyph: no local sizing — the button's regular-tier
             control-glyph rule supplies medium (20px) from the same fixed
             ladder (was an 18px off-ladder local override). -->
        <ui-label
          [uiIcon]="
            theme.theme() === 'dark' ? 'prefs.theme.light' : 'prefs.theme.dark'
          "
          uiLabelStyle="iconOnly"
          >{{
            theme.theme() === 'dark'
              ? t('landing.prefs.switchToLight')
              : t('landing.prefs.switchToDark')
          }}</ui-label
        >
      </button>
    </ng-container>
  `,
  styleUrl: './locale-theme-toggle.css',
})
export class LocaleThemeToggleComponent {
  readonly variant = input<'overlay' | 'toolbar'>('toolbar');

  private readonly language = inject(LanguageService);
  protected readonly theme = inject(ThemeService);

  protected toggleLocale(): void {
    this.language.set(
      this.language.activeLang() === Locale.Bg ? Locale.En : Locale.Bg,
    );
  }
}
