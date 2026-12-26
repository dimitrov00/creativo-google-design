import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { DesignSystemPreferences } from '../../design-system-preferences.service';
import { ScPhoneFrame } from '../../screens/phone-frame';
import { ScreenChoice } from '../../screens/screen-choice';
import { ScScreenSettings } from '../../screens/screen-settings';
import { ScShopSaves } from '../../screens/shop-saves';
import {
  SCREEN_AREAS,
  type Screen,
  screenPath,
  screensIn,
} from '../../screens/screens';
import { PERSONA_WORDS } from '../../screens/world/frame-settings';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScSection } from '@creativo/showcase/shared/section';

/** The gallery's phones, at half the device's size. */
const GALLERY_SCALE = 0.5;

/**
 * The whole app at a glance: every screen, live, in a phone, by area. The
 * bar applies to every phone at once; until a person is picked, each screen
 * opens as the first person it is made for. A phone loads as it nears the
 * viewport, so the page does not boot two dozen apps at once.
 */
@Component({
  selector: 'sc-screens-index-page',
  imports: [
    RouterLink,
    ScPage,
    ScPhoneFrame,
    ScScreenSettings,
    ScSection,
    ScShopSaves,
    UiForegroundStyleDirective,
    UiTextDirective,
  ],
  template: `
    <sc-page scTitle="Screens" [scWide]="true">
      <ng-container scLede>
        Every page of the app, running in a phone over a shop held in memory.
        Pick who is looking and what the shop’s data looks like; open a screen
        to see it larger, with what it is for and who may open it.
      </ng-container>

      <sc-screen-settings
        [scChoice]="choice()"
        (scChoiceChange)="choose($event)"
      />
      <sc-shop-saves [scData]="choice().data" />

      @for (area of areas; track area.area) {
        <sc-section [scTitle]="area.title">
          <ng-container scAbout>{{ area.lede }}</ng-container>
          <ul class="sc-screens__grid">
            @for (screen of area.screens; track screen.slug) {
              <li class="sc-screens__item" [attr.data-screen]="screen.slug">
                <sc-phone-frame
                  [scSrc]="srcOf(screen)"
                  [scTitle]="screen.name"
                  [scScale]="scale"
                  [scTheme]="choice().theme"
                  [scLazy]="true"
                />
                <a
                  class="sc-screens__name"
                  uiText
                  uiFont="headline"
                  [routerLink]="pathOf(screen)"
                  [queryParams]="query()"
                  >{{ screen.name }}</a
                >
                <p uiText uiFont="footnote" uiForegroundStyle="secondary">
                  {{ seenAs(screen) }} · {{ screen.summary }}
                </p>
              </li>
            }
          </ul>
        </sc-section>
      }
    </sc-page>
  `,
  styleUrl: './screens.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreensIndexPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly samples = inject(SampleLanguage);
  private readonly preferences = inject(DesignSystemPreferences);

  protected readonly scale = GALLERY_SCALE;

  protected readonly areas = SCREEN_AREAS.map((area) => ({
    ...area,
    screens: screensIn(area.area),
  }));

  private readonly params = toSignal(this.route.queryParams, {
    initialValue: this.route.snapshot.queryParams,
  });

  protected readonly choice = computed(() =>
    ScreenChoice.fromQuery(
      this.params(),
      this.samples.language(),
      this.preferences.theme(),
    ),
  );

  /** The choice carried to a screen's own page. */
  protected readonly query = computed(() =>
    ScreenChoice.toQuery(this.choice()),
  );

  protected srcOf(screen: Screen): string {
    return ScreenChoice.frameUrlOf(screen, this.choice());
  }

  protected pathOf(screen: Screen): string {
    return screenPath(screen.slug);
  }

  protected seenAs(screen: Screen): string {
    return PERSONA_WORDS[
      ScreenChoice.settingsFor(screen, this.choice()).persona
    ].label;
  }

  protected choose(choice: ScreenChoice): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: ScreenChoice.toQuery(choice),
      replaceUrl: true,
    });
  }
}
