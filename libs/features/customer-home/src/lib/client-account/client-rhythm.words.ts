import { pluralForm } from '@creativo/infrastructure/i18n';
import { formatCount } from '@creativo/ui/foundations/formatting';

type Translate = (
  key: string,
  params?: Readonly<Record<string, string | number>>,
) => string;

/** One language for the Home summary and the explanations in Loyalty.
 * Resolve only the sentences the current run needs. */
export function clientRhythmWords(translate: Translate) {
  const say: Translate = (key, params) =>
    translate(`account.rhythm.${key}`, params);
  const days = (count: number, lang: string) =>
    translate(`rhythmRule.days.${pluralForm(count, lang)}`, {
      count: formatCount(count, lang),
    });
  const month = (count: number) => translate(`visits.tile.month.${count}`);
  return { say, days, month };
}

export type ClientRhythmWords = ReturnType<typeof clientRhythmWords>;
