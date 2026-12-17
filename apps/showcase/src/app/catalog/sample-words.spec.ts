import {
  type SampleWordTable,
  SampleWords,
  type WordPair,
} from './sample-words';
import { SAMPLE_WORD_PAIRS } from './sample-words.table';

const PAIRS: readonly WordPair[] = [
  ['Запази час', 'Book now'],
  ['{n} избрани', '{n} selected'],
  ['от {n} до {n}', 'from {n} to {n}'],
  ['Creativo', 'Creativo'],
];

describe('SampleWords', () => {
  let table: SampleWordTable;

  beforeEach(() => {
    table = SampleWords.table(PAIRS);
  });

  it('says a pair in the other language, either way', () => {
    expect(SampleWords.say(table, 'Book now', 'bg')).toBe('Запази час');
    expect(SampleWords.say(table, 'Запази час', 'en')).toBe('Book now');
  });

  it('leaves words alone that are already in the language asked for', () => {
    expect(SampleWords.say(table, 'Book now', 'en')).toBeNull();
    expect(SampleWords.say(table, 'Запази час', 'bg')).toBeNull();
  });

  it('answers null for words it has no pair for, and for no words', () => {
    expect(SampleWords.say(table, 'Something else', 'bg')).toBeNull();
    expect(SampleWords.say(table, '  \n ', 'bg')).toBeNull();
    expect(SampleWords.say(table, 'Creativo', 'bg')).toBeNull();
  });

  it('matches through the white space a template wraps words in, and keeps it', () => {
    expect(SampleWords.say(table, '\n      Book\n      now\n    ', 'bg')).toBe(
      '\n      Запази час\n    ',
    );
  });

  it('carries the figures of a pattern across', () => {
    expect(SampleWords.say(table, '3 selected', 'bg')).toBe('3 избрани');
    expect(SampleWords.say(table, '1 240 избрани', 'en')).toBe(
      '1 240 selected',
    );
    expect(SampleWords.say(table, 'от 9:30 до 18:00', 'en')).toBe(
      'from 9:30 to 18:00',
    );
    expect(SampleWords.say(table, 'many selected', 'bg')).toBeNull();
  });

  it('writes a sum in euro the way the language writes it', () => {
    expect(SampleWords.say(table, '28,00 €', 'en')).toBe('€28.00');
    expect(SampleWords.say(table, '€28.00', 'bg')).toBe('28,00\u00a0€');
    expect(SampleWords.say(table, '1760\u00a0€', 'en')).toBe('€1,760');
    expect(SampleWords.say(table, '€12,400', 'bg')).toBe('12\u00a0400\u00a0€');
    expect(SampleWords.say(table, '€1,760', 'bg')).toBe('1760\u00a0€');
    expect(SampleWords.say(table, '6200 € · 3 избрани', 'en')).toBe(
      '€6,200 · 3 избрани',
    );
    expect(SampleWords.say(table, '−4,20 € of a 28,00 € bill', 'en')).toBe(
      '−€4.20 of a €28.00 bill',
    );
    expect(SampleWords.say(table, '€28.00', 'en')).toBeNull();
  });

  it('sets right a sum a pattern has only moved across', () => {
    const moved = SampleWords.table([['ср. {n} €', 'avg. €{n}']]);
    expect(SampleWords.say(moved, 'ср. 13 610 €', 'en')).toBe('avg. €13,610');
    expect(SampleWords.say(moved, 'avg. €13,610', 'bg')).toBe(
      'ср. 13\u00a0610\u00a0€',
    );
  });

  it('writes a share the way the language writes it', () => {
    expect(SampleWords.say(table, '7,1 %', 'en')).toBe('7.1%');
    expect(SampleWords.say(table, '−20%', 'bg')).toBe('−20\u00a0%');
    expect(SampleWords.say(table, '7.1%', 'en')).toBeNull();
  });

  it('keeps the first of two pairs for the same words', () => {
    const twice = SampleWords.table([
      ['Отказ', 'Cancel'],
      ['Отмени', 'Cancel'],
    ]);
    expect(SampleWords.say(twice, 'Cancel', 'bg')).toBe('Отказ');
    expect(SampleWords.say(twice, 'Отмени', 'en')).toBe('Cancel');
  });

  it('names the words that stand for two things', () => {
    expect(
      SampleWords.clashes([
        ['Отказ', 'Cancel'],
        ['Отмени', 'Cancel'],
        ['Запази', 'Save'],
        ['Запази', 'Save'],
      ]),
    ).toEqual(['«Cancel» is «Отказ» and «Отмени»']);
  });

  it('says the words of a demo in its markup, and nothing else', () => {
    const source = [
      '<button uiButton type="button" aria-label="Book now">',
      '  <ui-icon uiName="appointment.book" />',
      '  <span>Book now</span>',
      '</button>',
      '<ui-chip [uiLabel]="\'Book now\'" (uiPicked)="pick($event)">',
      '  {{ count }} selected',
      '</ui-chip>',
    ].join('\n');
    expect(SampleWords.inCode(table, source, 'bg')).toBe(
      [
        '<button uiButton type="button" aria-label="Запази час">',
        '  <ui-icon uiName="appointment.book" />',
        '  <span>Запази час</span>',
        '</button>',
        '<ui-chip [uiLabel]="\'Запази час\'" (uiPicked)="pick($event)">',
        '  {{ count }} selected',
        '</ui-chip>',
      ].join('\n'),
    );
    expect(SampleWords.inCode(table, source, 'en')).toBe(source);
  });
});

/**
 * Words one language has one of where the other has two. The first pair
 * holds for the shared word; the second still serves the word that is its
 * own. Each is safe because the two uses are written in different
 * languages on the pages, or differ only in how a short form is dotted.
 */
const HOMONYMS: readonly string[] = [
  // «Карта» is a map (a view toggle) and a card (a surface).
  'Карта',
  // The product's «2 h 30 min», and the «2h 30m» two pages write in English.
  '{n} ч {n} мин',
  // A field's label («Дата на раждане») and the day itself («Рожден ден»).
  'Birthday',
  // The product's «Use now», and the bare «Use» of the coupon samples.
  'Използвай',
  // Repeat a visit; replay an animation.
  'Повтори',
  // A visit's status («Не дойде») and a chart's category («Неявяване»).
  'No-show',
  // A time field's «Start», and the tab bar's «Home» (written in English).
  'Начало',
  // The product's «Упътвания» (R32), and the quick actions demo's older
  // «Навигация», until that demo says «Упътвания».
  'Directions',
  'Directions to the shop',
  // Short months, dotted in running text and bare on an axis.
  'Aug',
  'Sep',
  'Oct',
];

describe('the samples’ word pairs', () => {
  let pairs: readonly WordPair[];

  beforeEach(() => {
    pairs = SAMPLE_WORD_PAIRS;
  });

  it('give one thing one name in each language, but for the homonyms', () => {
    expect(
      SampleWords.clashes(pairs).filter(
        (clash) => !HOMONYMS.some((words) => clash.startsWith(`«${words}»`)),
      ),
    ).toEqual([]);
  });

  it('hold the Bulgarian half first: no Cyrillic in the English one', () => {
    expect(pairs.filter(([, en]) => /[\u0400-\u04FF]/.test(en))).toEqual([]);
  });

  it('carry the same figures on both sides of a pattern', () => {
    const slots = (words: string): number => words.split('{n}').length - 1;
    expect(pairs.filter(([bg, en]) => slots(bg) !== slots(en))).toEqual([]);
  });
});
