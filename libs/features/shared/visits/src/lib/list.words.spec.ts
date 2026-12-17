import { describe, expect, it } from 'vitest';
import { listWords } from './list.words';
import { appCatalogue } from './testing/app-catalogue';
import { catalogueTranslator } from './testing/visit-fixtures';

const BG = catalogueTranslator(appCatalogue('bg'));
const EN = catalogueTranslator(appCatalogue('en'));

describe('listWords — a run of items joined by the catalogue', () => {
  it('says nothing for no items, and one item as it is', () => {
    expect(listWords([], BG)).toBe('');
    expect(listWords(['Фейд'], BG)).toBe('Фейд');
    expect(listWords(['Fade'], EN)).toBe('Fade');
  });

  it('joins every next item with the language’s joint, no «и» before the last', () => {
    expect(listWords(['Фейд 2464,00 €', 'Брада 310,00 €', 'Друго'], BG)).toBe(
      'Фейд 2464,00 €, Брада 310,00 €, Друго',
    );
    expect(listWords(['Fade €2,464.00', 'Beard €310.00', 'Other'], EN)).toBe(
      'Fade €2,464.00, Beard €310.00, Other',
    );
  });

  it('reads the joint from the catalogue, never a comma in code', () => {
    const calls: string[] = [];
    const words = listWords(['a', 'b', 'c'], (key, params) => {
      calls.push(key);
      return `${params['list']}+${params['item']}`;
    });
    expect(words).toBe('a+b+c');
    expect(calls).toEqual(['staff.listMore', 'staff.listMore']);
  });
});
