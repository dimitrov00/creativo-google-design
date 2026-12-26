import { type ChairTimeWords, chairTimeValue } from './chair-time.presenter';

describe('chairTimeValue', () => {
  const words = (lang: 'bg' | 'en'): ChairTimeWords =>
    lang === 'bg'
      ? {
          none: 'Няма',
          before: (m) => `${m} мин преди`,
          after: (m) => `${m} мин след`,
          both: (b, a) => `${b} + ${a} мин`,
        }
      : {
          none: 'None',
          before: (m) => `${m} min before`,
          after: (m) => `${m} min after`,
          both: (b, a) => `${b} + ${a} min`,
        };

  it('says none when the chair is held for nothing around the service', () => {
    expect(chairTimeValue(0, 0, words('bg'))).toBe('Няма');
    expect(chairTimeValue(0, 0, words('en'))).toBe('None');
  });

  it('names the one side the chair is held on', () => {
    expect(chairTimeValue(5, 0, words('bg'))).toBe('5 мин преди');
    expect(chairTimeValue(0, 10, words('en'))).toBe('10 min after');
  });

  it('adds both sides when both are held', () => {
    expect(chairTimeValue(5, 10, words('bg'))).toBe('5 + 10 мин');
    expect(chairTimeValue(5, 10, words('en'))).toBe('5 + 10 min');
  });
});
