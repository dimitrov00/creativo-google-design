import { Locale } from '@creativo/domains/foundation/primitives';
import { languageNames } from './catalogue-text.presenter';

describe('languageNames', () => {
  it('names each language under its own name', () => {
    expect(languageNames([Locale.En])).toBe('English');
    expect(languageNames([Locale.Bg, Locale.En])).toBe('Български, English');
    expect(languageNames([])).toBe('');
  });

  it('is pure: the same answer twice, its input untouched', () => {
    const owed = [Locale.Bg, Locale.En];
    expect(languageNames(owed)).toBe(languageNames(owed));
    expect(owed).toEqual([Locale.Bg, Locale.En]);
  });
});
