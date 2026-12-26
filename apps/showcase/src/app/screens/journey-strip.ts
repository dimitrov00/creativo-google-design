import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { ScPhoneFrame } from './phone-frame';
import type { ScreenChoice } from './screen-choice';
import { type Journey, actsUpTo } from './journeys';
import { screenOf } from './screens';
import {
  DataState,
  FrameSettings,
  PERSONA_WORDS,
} from './world/frame-settings';

/**
 * A journey's steps as a row of phones, in order: each phone opens its
 * step's screen, as its person, on the lived-in shop after every act up to
 * the step (`&acts=…`), so the row reads as the shop changing. A step's
 * phone keeps its own saves; it neither reads nor writes the tab's.
 */
@Component({
  selector: 'sc-journey-strip',
  imports: [ScPhoneFrame, UiForegroundStyleDirective, UiTextDirective],
  template: `
    <ol class="sc-journey" [attr.data-journey]="scJourney().slug">
      @for (step of steps(); track step.index) {
        <li class="sc-journey__step" [attr.data-step]="step.index + 1">
          <sc-phone-frame
            [scSrc]="step.src"
            [scTitle]="step.title"
            [scScale]="scScale()"
            [scTheme]="scChoice().theme"
            [scLazy]="scLazy()"
          />
          <span uiText uiFont="footnote" uiForegroundStyle="secondary">
            {{ step.index + 1 }} · {{ step.screen }} · {{ step.person }}
          </span>
          <p uiText uiFont="subheadline">{{ step.caption }}</p>
          <a
            class="sc-journey__open"
            uiText
            uiFont="footnote"
            target="_blank"
            rel="noopener"
            [href]="step.src"
            >Open on its own</a
          >
        </li>
      }
    </ol>
  `,
  styles: `
    .sc-journey {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: max-content;
      gap: 1.5rem;
      margin: 0;
      padding: 0 0 1rem;
      list-style: none;
      overflow-x: auto;
      overscroll-behavior-inline: contain;
    }

    .sc-journey__step {
      display: grid;
      gap: 0.375rem;
      align-content: start;
      justify-items: start;
      inline-size: min-content;
    }

    .sc-journey__step sc-phone-frame {
      margin-block-end: 0.5rem;
    }

    .sc-journey__step p {
      margin: 0;
    }

    .sc-journey__open {
      color: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScJourneyStrip {
  readonly scJourney = input.required<Journey>();
  /** Only the look is taken: the language and theme of the app inside. */
  readonly scChoice = input.required<ScreenChoice>();
  readonly scScale = input(0.5);
  readonly scLazy = input(true);

  protected readonly steps = computed(() => {
    const journey = this.scJourney();
    const choice = this.scChoice();
    return journey.steps.map((step, index) => {
      const screen = screenOf(step.screen);
      const person = PERSONA_WORDS[step.persona].label;
      const name = screen?.name ?? step.screen;
      return {
        index,
        caption: step.caption,
        person,
        screen: name,
        title: `Step ${index + 1} of ${journey.steps.length}: ${name}, seen as ${person}`,
        src: FrameSettings.frameUrl(step.url ?? screen?.url ?? '/', {
          ...FrameSettings.DEFAULT,
          persona: step.persona,
          data: DataState.LivedIn,
          language: choice.language,
          theme: choice.theme,
          acts: actsUpTo(journey, index),
        }),
      };
    });
  });
}
