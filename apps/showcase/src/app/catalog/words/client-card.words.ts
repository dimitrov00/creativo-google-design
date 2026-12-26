import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Client card composition. `[bg, en]`.
 *
 * The English halves are the product's own (`clientCard.*`, `visits.*`,
 * `account.*`, `staff.*` of `libs/infrastructure/i18n`, and the loyalty
 * catalogue's names), with dates in the product's English forms («5/09»,
 * «5 September»).
 */
export const CLIENT_CARD_WORDS: readonly WordPair[] = [
  // The people, and the initials their discs draw.
  ['Георги Петров', 'Georgi Petrov'],
  ['ГП', 'GP'],
  ['Мартин Илиев', 'Martin Iliev'],
  ['МИ', 'MI'],
  ['Стефан Димов', 'Stefan Dimov'],
  ['СД', 'SD'],
  ['Иван Колев', 'Ivan Kolev'],
  ['ИК', 'IK'],

  // The head: the quiet line (one pair per run), the tier, the ring in words.
  ['Клиент от', 'Client since'],
  ['март 2025 г.', 'March 2025'],
  ['май 2025 г.', 'May 2025'],
  ['май 2023 г.', 'May 2023'],
  ['· идва през', '· comes every'],
  ['{n} седмици', '{n} weeks'],
  ['Злато', 'Gold'],
  ['Сребро', 'Silver'],
  ['Платина', 'Platinum'],
  ['Злато, още {n} посещения до Платина', 'Gold, {n} visits more to Platinum'],
  ['Сребро, още {n} посещения до Злато', 'Silver, {n} visits more to Gold'],
  ['Платина, най-високият статус', 'Platinum, the highest status'],

  // The discs: how to reach the person.
  ['Връзка: Неутрални (R2-B)', 'Contact: Neutral (R2-B)'],
  ['Връзка: Оцветени (както преди)', 'Contact: Tinted (as before)'],
  ['Връзка с Мартин Илиев', 'Contact Martin Iliev'],
  ['Връзка със Стефан Димов', 'Contact Stefan Dimov'],
  ['Обади се', 'Call'],
  ['Обади се на клиента', 'Call the client'],
  ['SMS до клиента', 'SMS the client'],
  ['Viber до клиента', 'Viber the client'],
  ['Повтори', 'Repeat'],
  [
    'Повтори последното посещение: фейд, оформяне на брада',
    'Repeat the last visit: fade, beard shaping',
  ],

  // The discs of the wallet.
  ['Действия', 'Actions'],
  ['Използвай', 'Use now'],
  [
    'Използвай наградата: безплатно подстригване',
    'Use the reward: free haircut',
  ],
  ['Код за отстъпка', 'Discount code'],
  ['Награди за точки', 'Rewards for points'],
  ['История', 'History'],
  ['История на точките', 'Points history'],

  // The birthday.
  ['Рожден ден · {n} г.', 'Birthday · {n}'],
  ['Рожден ден днес', 'Birthday today'],
  ['Подарък от салона', 'A gift from the shop'],
  ['до 28.10', 'until 28/10'],

  // The wallet: the pass and what is held.
  ['Лоялност', 'Loyalty'],
  ['точки', 'points'],
  ['Клиент от март 2025 г.', 'Client since March 2025'],
  ['{n} т. изтичат на 31.12', '{n} pts expire on 31/12'],
  [
    'Карта за лоялност: Георги Петров, Злато, 371 точки за размяна, клиент от март 2025 г.',
    'Loyalty card: Georgi Petrov, Gold, 371 points to spend, a client since March 2025',
  ],
  ['В портфейла', 'In the wallet'],
  ['Ваучер за подарък', 'Gift voucher'],
  ['25,00 €', '€25.00'],
  ['от 50,00 € · до 31.12', 'of €50.00 · until 31/12'],
  [
    'Ваучер за подарък: 25,00 € от 50,00 €, важи до 31 декември',
    'Gift voucher: €25.00 of €50.00, valid until 31 December',
  ],
  ['Безплатно подстригване', 'Free haircut'],
  [
    'Награда: безплатно подстригване, важи до 28 октомври',
    'Reward: free haircut, valid until 28 October',
  ],

  // The glance: the visits.
  ['Георги Петров, под действията', 'Georgi Petrov, below the actions'],
  ['Всички посещения, {n}', 'All visits, {n}'],
  [
    'Последно посещение: фейд и оформяне на брада, 5 септември, при Иван в Център, 27,50 €',
    'Last visit: fade and beard shaping, 5 September, with Ivan at Center, €27.50',
  ],
  ['Последно посещение', 'Last visit'],
  ['Фейд · Оформяне на брада', 'Fade · Beard shaping'],
  ['27,50 €', '€27.50'],
  ['5.09', '5/09'],
  ['· Иван · Център', '· Ivan · Center'],
  ['„Къса отстрани, по-дълго отгоре“', '“Short on the sides, longer on top”'],
  [
    'Следващ час: фейд, петък, 23 октомври, 10:00, при Иван, потвърден',
    'Next visit: fade, Friday, 23 October, 10:00, with Ivan, confirmed',
  ],
  ['Следващ час', 'Next visit'],
  ['Фейд', 'Fade'],
  ['пт, 23.10 ·', 'Fri 23/10 ·'],
  ['· Иван', '· Ivan'],
  ['Потвърден', 'Confirmed'],

  // The glance: loyalty.
  ['Лоялност: всички подробности', 'Loyalty: all details'],
  ['Всички', 'All'],
  ['Стигат за безплатно оформяне на брада', 'Enough for free beard shaping'],
  ['Ваучер', 'Voucher'],
  ['· Печати', '· Stamps'],
  ['{n} от {n}', '{n} of {n}'],
  ['· Ритъм', '· Rhythm'],

  // «Постижения»: the records and the collection.
  ['Постижения', 'Achievements'],
  ['Рекорди', 'Records'],
  ['Всички рекорди', 'All records'],
  ['Нов рекорд', 'New record'],
  ['Най-дълъг ритъм', 'Longest rhythm'],
  ['Най-много за година', 'Most in a year'],
  ['Любима услуга', 'Favourite service'],
  ['Първо посещение', 'First visit'],
  ['септември 2026 г.', 'September 2026'],
  ['{n} пъти', '{n} times'],
  ['1 март', '1 March'],
  ['Колекция', 'Collection'],
  ['от {n} медала', 'of {n} medals'],
  ['{n} спечелени нива', '{n} levels earned'],

  // One category's medals.
  ['Постижения, една категория', 'Achievements, one category'],
  ['Етапи', 'Milestones'],
  ['Онлайн записване', 'Booked online'],
  ['Година с нас', 'A year with us'],
  ['Съботен', 'Saturday regular'],
  ['Ранобудник', 'Early bird'],
  ['Препоръка', 'Referral'],
  ['{n}/{n} до IV', '{n}/{n} to IV'],
  ['{n}/{n} до III', '{n}/{n} to III'],
  ['{n}/{n} до I', '{n}/{n} to I'],
  ['1.03.2026', '1/03/2026'],
  ['Ново', 'New'],
  [
    'Посещения, ниво III, 23 от 25 до ниво IV',
    'Visits, level III, 23 of 25 to level IV',
  ],
  [
    'Онлайн записване, ниво II спечелено на 5 септември, 11 от 25 до ниво III, ново',
    'Booked online, level II earned on 5 September, 11 of 25 to level III, new',
  ],
  [
    'Година с нас, спечелено на 1 март 2026 г.',
    'A year with us, earned on 1 March 2026',
  ],
  ['Съботен, 2 от 3 до ниво I', 'Saturday regular, 2 of 3 to level I'],
  ['Ранобудник, 1 от 3 до ниво I', 'Early bird, 1 of 3 to level I'],
  [
    'Препоръка, не е започнато, 0 от 1 до ниво I',
    'Referral, not started, 0 of 1 to level I',
  ],

  // The ring of the account page.
  ['Профил', 'Profile'],
  ['Завършете профила си', 'Complete your profile'],
  ['{n} от {n} завършени', '{n} of {n} complete'],

  // A medal's page.
  ['Майсторство · Ниво II · от', 'Mastery · Level II · since'],
  ['24.09.2025 г.', '24/09/2025'],
  [
    'Фейд, ниво II спечелено на 24 септември 2025 г., 23 от 25 до ниво III',
    'Fade, level II earned on 24 September 2025, 23 of 25 to level III',
  ],
  ['Напредък', 'Progress'],
  ['от {n}', 'of {n}'],
  ['посещения с фейд', 'visits with a fade'],
  ['{n} от {n} посещения с фейд', '{n} of {n} visits with a fade'],
  ['Още {n} до ниво III', '{n} more to level III'],

  // «Рекорди».
  [
    'Най-дълъг ритъм: 9 поредни посещения, септември 2026 г., нов рекорд',
    'Longest rhythm: 9 visits in a row, September 2026, a new record',
  ],
  ['поредни посещения в ритъм', 'visits in rhythm in a row'],
  ['Общо посещения', 'Visits in all'],
  ['Последните 12 месеца', 'The last 12 months'],

  // What a meter reads aloud (`aria-valuetext`).
  [
    '{n} от {n} медала, {n} спечелени нива',
    '{n} of {n} medals, {n} levels earned',
  ],
  ['{n} от {n} до ниво IV', '{n} of {n} to level IV'],
  ['{n} от {n} до ниво III', '{n} of {n} to level III'],
  ['{n} от {n} до ниво I', '{n} of {n} to level I'],
];
