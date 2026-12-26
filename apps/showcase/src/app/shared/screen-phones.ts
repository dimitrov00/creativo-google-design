import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { DesignSystemPreferences } from '../design-system-preferences.service';
import { ScPhoneFrame } from '../screens/phone-frame';
import { ScreenChoice } from '../screens/screen-choice';
import { type Screen, screenOf, screenPath } from '../screens/screens';

/** The gallery's scale: a phone at half size. */
const SCALE = 0.5;

/**
 * A few of the app's screens, live, each in a phone that boots as it nears
 * the viewport, with a link to its own page: a foundation page shows where
 * what it says lands in the product. Each opens as the first person it is
 * made for, in the showcase's language and theme, on the lived-in shop.
 */
@Component({
  selector: 'sc-screen-phones',
  imports: [
    RouterLink,
    ScPhoneFrame,
    UiForegroundStyleDirective,
    UiTextDirective,
  ],
  template: `
    <ul class="sc-screen-phones">
      @for (screen of screens(); track screen.slug) {
        <li class="sc-screen-phones__item" [attr.data-screen]="screen.slug">
          <sc-phone-frame
            [scSrc]="srcOf(screen)"
            [scTitle]="screen.name"
            [scScale]="scale"
            [scTheme]="choice().theme"
            [scLazy]="true"
          />
          <a
            class="sc-screen-phones__name"
            uiText
            uiFont="headline"
            [routerLink]="pathOf(screen)"
            >{{ screen.name }}</a
          >
          <p uiText uiFont="footnote" uiForegroundStyle="secondary">
            {{ screen.summary }}
          </p>
        </li>
      }
    </ul>
  `,
  styles: `
    .sc-screen-phones {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
      gap: 2rem 1.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .sc-screen-phones__item {
      display: grid;
      gap: 0.375rem;
      justify-items: start;
      align-content: start;
    }
    .sc-screen-phones__item sc-phone-frame {
      margin-block-end: 0.5rem;
    }
    .sc-screen-phones__item p {
      margin: 0;
    }
    .sc-screen-phones__name {
      color: inherit;
      text-decoration: none;
    }
    .sc-screen-phones__name:hover {
      text-decoration: underline;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScScreenPhones {
  /** The screens to show, by their slug in `screens/screens.ts`. */
  readonly scSlugs = input.required<readonly string[]>();

  private readonly samples = inject(SampleLanguage);
  private readonly preferences = inject(DesignSystemPreferences);

  protected readonly scale = SCALE;

  protected readonly screens = computed(() =>
    this.scSlugs()
      .map((slug) => screenOf(slug))
      .filter((screen): screen is Screen => screen !== null),
  );

  protected readonly choice = computed(() =>
    ScreenChoice.fromQuery(
      {},
      this.samples.language(),
      this.preferences.theme(),
    ),
  );

  protected srcOf(screen: Screen): string {
    return ScreenChoice.frameUrlOf(screen, this.choice());
  }

  protected pathOf(screen: Screen): string {
    return screenPath(screen.slug);
  }
}
