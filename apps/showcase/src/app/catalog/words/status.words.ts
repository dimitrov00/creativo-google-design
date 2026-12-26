import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the empty state, status indicator and rating pages.
 * `[bg, en]`.
 *
 * The product's own words wherever it has them (`programs.careers.empty.*`,
 * `account.upcoming.*`, `notifications.empty`, `clientCard.ledgerPage.*`,
 * `visits.filter.clear`, `booking.moveRefused.*`, `admin.support.*`,
 * `landing.location.*`, `booking.waitlisted.notHeld`). A word another file
 * already pairs («Запази час», «Обади се на салона», «Изчисти», the two
 * shops) is not repeated here.
 */
export const STATUS_WORDS: readonly WordPair[] = [
  // Empty state
  ['В момента няма отворени позиции.', 'Nothing open right now.'],
  [
    'Нови позиции се появяват тук веднага щом се отвори място.',
    'New roles post here the moment a chair opens up.',
  ],
  ['Пиши ни в Instagram', 'Ask on Instagram'],
  ['Няма известия', 'No notifications'],
  ['Нямаш предстоящи часове.', 'You have no upcoming appointments.'],
  ['Още няма движение.', 'No activity yet.'],
  ['Няма записи от този вид.', 'No entries of this kind.'],
  ['Покажи всички', 'Show all'],
  ['Този час мести салонът', 'The shop moves this visit'],
  [
    'В посещението е само човек, когото салонът добави за теб. Само салонът може да го премести.',
    'This visit only holds someone the shop added for you. Only the shop can move them.',
  ],
  ['Към часовете', 'Go to appointments'],
  ['Търси без съвпадение', 'Search with no match'],
  ['Няма такъв профил', 'No such account'],
  [
    'Провери написаното и потърси пак.',
    'Check what you typed and search again.',
  ],

  // Status indicator. «Open» and «Closed» alone already name the filter's
  // plural («Отворени», «Затворени»), so a shop's state says «now».
  ['Отворено', 'Open now'],
  ['Затворено', 'Closed now'],
  ['Затваря в {n}', 'Closes at {n}'],
  ['Скоро затваря', 'Closes soon'],
  ['Скоро затваря · {n}', 'Closes soon · {n}'],
  ['Отваря в {n}', 'Opens at {n}'],
  ['Отваря в понеделник в {n}', 'Opens Monday at {n}'],
  // A third shop, so a chosen row can be shown in each of the three tones.
  ['Creativo · Лозенец', 'Creativo · Lozenets'],
  [
    'Нищо не е запазено. Когато ти кажем, действай бързо.',
    'Nothing is reserved. When we tell you, be quick.',
  ],

  // Rating. A label is said whole: a `{n}` would carry «4.9» across with
  // its point, and Bulgarian writes the fraction with a comma.
  ['Оценка', 'Rating'],
  ['Оценка 4,9 от 5', 'Rating 4.9 out of 5'],
  ['Оценка 4,9 от 5, 128 отзива', 'Rating 4.9 out of 5, 128 reviews'],
  ['Оценка 4,7 от 5, 96 отзива', 'Rating 4.7 out of 5, 96 reviews'],
  ['Оценка 4,1 от 5, 311 отзива', 'Rating 4.1 out of 5, 311 reviews'],
];
