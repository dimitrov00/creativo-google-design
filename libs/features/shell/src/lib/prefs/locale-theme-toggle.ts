import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Locale } from '@creativo/domains/foundation/primitives';
import { UiButton } from '@creativo/ui/button';
import {
  UiBackdropDirective,
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiTintDirective,
} from '@creativo/ui/environment';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { LanguageService } from '../language.service';
import { ThemeService } from './theme.service';

/**
 * Locale + theme control pair — v2 `locale-theme-toggle.tsx`.
 *   overlay — chrome-media chips over the dark hero video;
 *   toolbar — the gray utility chips on solid surfaces (menu, footer):
 *             bordered and neutral, the header's own chips, so both glyphs
 *             take one ink (≙ `.tint(.gray)` on the pair). Accent-tinted,
 *             the labelled chip inked its globe the one orange and the
 *             glyph-only chip beside it stayed ink: two inks in one group.
 * Chips ride uiButton whole: base typography (callout 600), the bordered /
 * glass hover tiers, and the exact 44px regular size — the theme chip is
 * a square member of the header chip group, its label the glyph alone.
 * The pair's style, tint, backdrop and size are said ONCE, on the stack
 * that holds them (≙ `.buttonStyle(_:)`, `.tint(_:)` and
 * `.controlSize(.regular)` on their HStack); the size is pinned because the
 * toggle stands wherever its host is written.
 */
@Component({
  selector: 'cr-locale-theme-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiBackdropDirective,
    UiButton,
    UiButtonStyleDirective,
    UiControlSizeDirective,
    UiIcon,
    UiLabel,
    UiStack,
    UiTintDirective,
  ],
  host: { class: 'cr-prefs', '[attr.data-variant]': 'variant()' },
  template: `
    <ng-container *transloco="let t">
      <ui-stack
        uiAxis="horizontal"
        uiAlignment="center"
        uiSpacing="tight"
        [uiButtonStyle]="variant() === 'overlay' ? 'glass' : 'bordered'"
        [uiTint]="variant() === 'overlay' ? undefined : 'neutral'"
        [uiBackdrop]="variant() === 'overlay' ? 'media' : undefined"
        uiControlSize="regular"
      >
        <button
          type="button"
          uiButton
          data-testid="landing-locale-toggle"
          [attr.aria-label]="
            t('landing.nav.locale') + ': ' + t('landing.prefs.localeCode')
          "
          (click)="toggleLocale()"
        >
          <!-- Locale glyph: no local sizing and no ink of its own — the
               button's tier gives it the same medium (20px) glyph as the
               theme chip beside it, and the pair's tint the same ink. -->
          <ui-icon uiName="prefs.language" />
          {{ t('landing.prefs.localeCode') }}
        </button>
        <button
          type="button"
          uiButton
          data-testid="landing-theme-toggle"
          (click)="theme.toggle()"
        >
          <!-- Theme glyph: no local sizing — the button's regular-tier
               control-glyph rule supplies medium (20px) from the same fixed
               ladder (was an 18px off-ladder local override). -->
          <ui-label
            [uiIcon]="
              theme.theme() === 'dark'
                ? 'prefs.theme.light'
                : 'prefs.theme.dark'
            "
            uiLabelStyle="iconOnly"
            >{{
              theme.theme() === 'dark'
                ? t('landing.prefs.switchToLight')
                : t('landing.prefs.switchToDark')
            }}</ui-label
          >
        </button>
      </ui-stack>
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
