import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import type { StreakState } from '@creativo/domains/loyalty/components';
import type { StreakDefinition } from '@creativo/domains/loyalty/entities';
import { AccountRhythmCard } from './account-rhythm-card';
import { clientRhythmVm } from './client-rhythm.presenter';
import type { ClientRhythmWords } from './client-rhythm.words';

/** Keep the rules, history and presentation together in the deferred guide.
 * A new client without a rhythm does not need the streak computation. */
@Component({
  selector: 'lib-client-rhythm',
  imports: [AccountRhythmCard],
  template: `
    <lib-account-rhythm-card
      [rhythm]="rhythm()"
      [title]="source().words.say('title')"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientRhythm {
  readonly source = input.required<{
    readonly streak: StreakState;
    readonly lang: string;
    readonly words: ClientRhythmWords;
    readonly head?: StreakDefinition;
    readonly today: LocalDate | null;
  }>();

  protected readonly rhythm = computed(() => {
    const { streak, lang, words, today, head } = this.source();
    return clientRhythmVm(streak, lang, words, { today, head });
  });
}
