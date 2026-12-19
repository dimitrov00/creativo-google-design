import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { UiButton } from '@creativo/ui/button';
import { UiIcon } from '@creativo/ui/icons';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { DesignSystemPreferences } from '../../design-system-preferences.service';
import { ScPhoneFrame } from '../../screens/phone-frame';
import { ScreenChoice } from '../../screens/screen-choice';
import { ScScreenSettings } from '../../screens/screen-settings';
import { ScShopSaves } from '../../screens/shop-saves';
import { type Screen, screenOf } from '../../screens/screens';
import {
  FrameSettings,
  PERSONA_WORDS,
  type Persona,
} from '../../screens/world/frame-settings';
import { ScPage } from '@showcase/shared/page';

/**
 * One screen of the app, live in a phone: the real page at its address,
 * over the in-memory shop, as the person and data the bar above it picks.
 * Taps inside work as in the app — the tab bar, links, sheets — and a
 * person the route refuses lands where its guards send them.
 */
@Component({
  selector: 'sc-screen-page',
  imports: [
    ScPage,
    ScPhoneFrame,
    ScScreenSettings,
    ScShopSaves,
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiTextDirective,
  ],
  templateUrl: './screen.page.html',
  styleUrl: './screens.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly samples = inject(SampleLanguage);
  private readonly preferences = inject(DesignSystemPreferences);

  /** The screen this route was made for (`app.routes.ts`, one route per screen). */
  protected readonly screen: Screen = screenNamed(
    this.route.snapshot.data['screen'],
  );

  private readonly query = toSignal(this.route.queryParams, {
    initialValue: this.route.snapshot.queryParams,
  });

  protected readonly choice = computed(() =>
    ScreenChoice.fromQuery(
      this.query(),
      this.samples.language(),
      this.preferences.theme(),
    ),
  );

  protected readonly settings = computed(() =>
    ScreenChoice.settingsFor(this.screen, this.choice()),
  );

  protected readonly src = computed(() =>
    ScreenChoice.frameUrlOf(this.screen, this.choice()),
  );

  protected readonly person = computed(
    () => PERSONA_WORDS[this.settings().persona],
  );

  protected readonly madeFor = this.screen.personas.map((persona) => ({
    persona,
    label: PERSONA_WORDS[persona].label,
  }));

  protected readonly workflowSteps = computed(() => {
    const steps = this.screen.workflow;
    if (!steps || steps.length === 0) return [];
    const base = this.settings();
    return steps.map((step, index) => {
      const persona = step.persona ?? base.persona;
      const personLabel = PERSONA_WORDS[persona].label;
      return {
        index,
        title: step.title,
        caption: step.caption,
        personLabel,
        frameTitle: `Step ${index + 1} of ${steps.length}: ${step.title}, seen as ${personLabel}`,
        src: FrameSettings.frameUrl(step.url, {
          ...base,
          persona,
        }),
      };
    });
  });

  protected choose(choice: ScreenChoice): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: ScreenChoice.toQuery(choice),
      replaceUrl: true,
    });
  }

  protected seeAs(persona: Persona): void {
    this.choose({ ...this.choice(), persona });
  }
}

function screenNamed(slug: unknown): Screen {
  const screen = typeof slug === 'string' ? screenOf(slug) : null;
  if (screen === null) {
    throw new Error(`no screen is registered as ${String(slug)}`);
  }
  return screen;
}
