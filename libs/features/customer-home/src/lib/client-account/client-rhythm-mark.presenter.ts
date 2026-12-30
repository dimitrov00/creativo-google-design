import {
  StreakPhase,
  type StreakState,
} from '@creativo/domains/loyalty/components';
import { localeFor, pluralForm } from '@creativo/infrastructure/i18n';
import { formatCount } from '@creativo/ui/foundations/formatting';
import type { ClientRhythmMarkVm, ClientRhythmWords } from './client-rhythm.vm';

/** The toolbar needs the current count without loading the history and rule systems. */
export function clientRhythmMark(
  streak: StreakState,
  locale: string,
  { say }: ClientRhythmWords,
  inactive = false,
): ClientRhythmMarkVm {
  const lang = localeFor(locale);
  const figure = formatCount(streak.current, lang);
  const unit = say(
    pluralForm(streak.current, lang) === 'one' ? 'unitOne' : 'unitMany',
  );
  const frozen = inactive || streak.streakPhase === StreakPhase.Frozen;
  return {
    lang,
    count: streak.current,
    figure,
    unit,
    trackName: `${say('title')} · ${figure} ${unit}`,
    frozen,
    symbol: frozen
      ? 'loyalty.freeze'
      : streak.streakPhase === StreakPhase.Broken || streak.current === 0
        ? 'loyalty.category.rhythm'
        : 'loyalty.rhythm.active',
  };
}
