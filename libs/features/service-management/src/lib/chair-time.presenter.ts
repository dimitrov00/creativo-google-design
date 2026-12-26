/** The words the preparation and clean-up fold reads in. */
export type ChairTimeWords = {
  readonly none: string;
  readonly before: (minutes: number) => string;
  readonly after: (minutes: number) => string;
  readonly both: (before: number, after: number) => string;
};

/**
 * The fold's value while it is closed: what the chair is held for around
 * the service — «Няма», «5 мин преди», «10 мин след», «5 + 10 мин».
 */
export function chairTimeValue(
  setupMinutes: number,
  cleanupMinutes: number,
  words: ChairTimeWords,
): string {
  if (setupMinutes === 0 && cleanupMinutes === 0) return words.none;
  if (cleanupMinutes === 0) return words.before(setupMinutes);
  if (setupMinutes === 0) return words.after(cleanupMinutes);
  return words.both(setupMinutes, cleanupMinutes);
}
