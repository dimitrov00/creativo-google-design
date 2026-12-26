import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the pages added on 2026-12-01. `[bg, en]`.
 *
 * The words are the product's own (`bg.json` / `en.json`): the member's
 * delete question, the draft guard, the break's scope, the day's receipts
 * and the team sheets. A pair another file already holds is read from
 * there and not repeated.
 */
export const PRESENTATION_WORDS: readonly WordPair[] = [
  // Alert
  ['Да изтрия ли Мартин Илиев?', 'Delete Martin Iliev?'],
  [
    'Този запис още не е приемал записи. Изтриването не може да се върне.',
    'This record has never taken bookings. Deleting it cannot be undone.',
  ],
  ['Отхвърли промените?', 'Discard changes?'],
  ['Отхвърли', 'Discard'],
  ['Продължи редакцията', 'Keep editing'],
  ['Премести почивката', 'Move the break'],
  ['Почивка', 'Break'],
  [
    'Премести почивката само този ден или всеки понеделник от него нататък?',
    'Move the break on this day only, or every Monday from now on?',
  ],
  ['Само този ден', 'This day only'],
  ['Този и следващите', 'This and following'],

  // Toast
  ['Работното време е запазено', 'Working hours saved'],
  ['Дойде', 'Arrived'],
  ['Отбелязан като дошъл', 'Marked as arrived'],
  ['Отбелязан като приключен', 'Marked as done'],
  ['Отбелязан като пропуснат', 'Marked as no-show'],
  ['Запази ролите', 'Save roles'],
  [
    'Ролите са запазени. Важат от следващото влизане.',
    'Roles saved. They apply from the next sign-in.',
  ],
  ['Запази 10:30', 'Book 10:30'],
  ['Този час вече е зает.', 'That time is already taken.'],
  ['Код за справка: Q7K2M9X4T8R3W6Y1', 'Reference: Q7K2M9X4T8R3W6Y1'],
  ['Кодът е копиран.', 'Reference copied.'],

  // Modal sheet
  ['Добави човек в екипа', 'Add someone to the team'],
  ['Кои посещения да се виждат', 'Which visits to show'],
  ['Отвори посещението', 'Open the visit'],
  ['Днес, 10:30 · Подстригване', 'Today, 10:30 · Haircut'],
  [
    'Седмичните часове и почивките на бръснаря.',
    "The barber's weekly hours and breaks.",
  ],
  ['Понеделник', 'Monday'],
  ['Вторник', 'Tuesday'],
  ['Сряда', 'Wednesday'],
  ['Четвъртък', 'Thursday'],
  ['Петък', 'Friday'],
  ['Събота', 'Saturday'],
  ['Неделя', 'Sunday'],
  ['Почивен', 'Day off'],
];
