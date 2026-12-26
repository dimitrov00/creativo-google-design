import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/** Sample words of the pages added on 2026-12-01. `[bg, en]`. */
export const ACTIONS_WORDS: readonly WordPair[] = [
  // Check list
  ['Салони', 'Shops'],
  ['Всички салони', 'All shops'],
  ['Младост', 'Mladost'],
  ['Старият град', 'Old Town'],
  ['{n} бръснари', '{n} barbers'],
  ['Избери поне един салон.', 'Choose at least one shop.'],

  // Count stepper: a button's name is its verb, then the thing.
  ['В запас най-много', 'At most in reserve'],
  ['защита', 'protection'],
  ['Добави защита', 'Add protection'],
  ['Премахни защита', 'Remove protection'],
  ['Още една защита', 'One more protection'],
  ['Махни една защита', 'One less protection'],

  // Swipe actions
  ['Основи на бръснарството', 'Barbering fundamentals'],
  ['Майсторски клас: фейд', 'Fade masterclass'],
  ['Брада и бръснач', 'Beard and razor'],
  ['Всеки месец', 'Every month'],
  ['Пролет', 'Spring'],
  ['Ден на отворените врати', 'Open studio day'],
  ['Вечер на занаята', 'Craft night'],
  ['Чирак бръснар', 'Apprentice barber'],
  ['Социални мрежи и съдържание', 'Social media and content'],
  ['Да изтрия ли тази позиция?', 'Delete this role?'],
  ['Изтриването не може да се върне.', 'Deleting it cannot be undone.'],
  ['Програми', 'Programs'],
];
