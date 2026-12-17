import type { WordPair } from '@showcase/catalog/sample-words';

/**
 * Sample words of the control and pattern pages. `[bg, en]`.
 *
 * A pair stands once, under the first page that says it; a later page that
 * says the same words reads the same pair (a second copy would be a clash
 * waiting to happen). Fragments (`Класи` ↔ `Clas`) are the runs of the
 * marked-text samples: each run is a text node of its own.
 */
export const PATTERNS_WORDS: readonly WordPair[] = [
  // Chip
  ['Фейд', 'Fade'],
  ['Чип', 'Chip'],
  ['Мартин Илиев', 'Martin Iliev'],
  ['МИ', 'MI'],
  ['Премахни Мартин Илиев', 'Remove Martin Iliev'],
  ['Анна Костова', 'Anna Kostova'],
  ['АК', 'AK'],
  ['Премахни Анна Костова', 'Remove Anna Kostova'],
  ['Балеаж', 'Balayage'],
  ['Сешоар', 'Blowout'],
  ['Боядисване', 'Color'],
  ['Спа ден', 'Spa day'],

  // Badge
  ['Злато', 'Gold'],
  ['Чернова', 'Draft'],
  ['Ново', 'New'],
  ['Потвърден', 'Confirmed'],
  ['Чакащ', 'Pending'],
  ['Отказан', 'Cancelled'],
  ['Пауза', 'Pause'],
  ['Дълга коса', 'Long hair'],

  // Avatar
  ['Ада Лъвлейс', 'Ada Lovelace'],
  ['АЛ', 'AL'],
  ['Грейс Хопър', 'Grace Hopper'],
  ['ГХ', 'GH'],
  ['Едсхер Дейкстра', 'Edsger Dijkstra'],
  ['ЕД', 'ED'],
  ['Алън Тюринг', 'Alan Turing'],
  ['АТ', 'AT'],
  ['Барбара Лисков', 'Barbara Liskov'],
  ['БЛ', 'BL'],
  ['Доналд Кнут', 'Donald Knuth'],
  ['ДК', 'DK'],
  [
    'Ада Лъвлейс, Грейс Хопър, Едсхер Дейкстра',
    'Ada Lovelace, Grace Hopper, Edsger Dijkstra',
  ],
  ['Ада Лъвлейс и още осем души', 'Ada Lovelace and eight people'],
  [
    'Ада Лъвлейс, Грейс Хопър и Едсхер Дейкстра',
    'Ada Lovelace, Grace Hopper and Edsger Dijkstra',
  ],

  // Icon: «Directions», as the product says it, reads the directions pair
  // below («Упътвания», R32); a pair of its own would name it twice.

  // Async image
  ['Интериор на салона', 'Salon interior'],

  // Skeleton: its samples are shapes, no words.

  // Progress view
  ['Зареждане', 'Loading'],
  ['Запазване…', 'Saving…'],
  ['Зареждане…', 'Loading…'],
  ['Изчакване', 'Waiting'],

  // Progress disc
  ['Следваща фаза · idle', 'Next phase · idle'],
  ['Следваща фаза · busy', 'Next phase · busy'],
  ['Следваща фаза · acknowledged', 'Next phase · acknowledged'],
  ['Следваща фаза · complete', 'Next phase · complete'],
  ['Цифра {n}', 'Digit {n}'],

  // Card
  ['Карта', 'Card'],
  [
    'Кратък поясняващ текст към тази карта.',
    'Some supporting body copy for this card.',
  ],
  ['Повдигната', 'Elevated'],
  ['Едно ниво над контейнера.', 'One surface level above the container.'],
  ['Обикновена', 'Plain'],
  [
    'Същият контейнер — без повдигане, потъва в него.',
    'Same container — no lift, it sinks in.',
  ],
  ['съдържание', 'content'],
  ['Интерактивна', 'Interactive'],
  [
    'Бутон — Tab стига до него, Space го натиска.',
    'A button — Tab reaches it, Space presses it.',
  ],
  ['Всички контроли', 'All controls'],
  [
    'NavigationLink, чийто етикет е самата карта.',
    'A NavigationLink whose label is the card.',
  ],

  // List row
  ['Подстригване', 'Haircut'],
  ['{n} мин', '{n} min'],
  ['{n} ч {n} мин', '{n}h {n}m'],
  ['Довърши настройката', 'Finish setup'],
  ['Остават {n} стъпки', '{n} items left'],
  ['Тъмна тема', 'Dark appearance'],
  ['Изключена', 'Off'],
  ['Резервации', 'Reservations'],
  ['{n} т.', '{n} pts'],
  ['Студио на Главната', 'Main Street Studio'],
  ['1,2 км', '1.2 km'],
  ['Запази си час', 'Book an appointment'],
  ['Добави оформяне на брада', 'Add beard shaping'],
  ['Действия с клиента', 'Client actions'],
  ['Махни от посещението', 'Remove from visit'],
  ['Освободи целия ден', 'Lift the whole day'],
  ['Да, освободи целия ден', 'Yes, free the whole day'],
  ['Безплатно подстригване с измиване', 'Free haircut with a wash'],
  ['Оформяне на брада', 'Beard shaping'],
  ['Отстъпка', 'Discount'],
  ['Приложени', 'Applied'],
  ['Безплатно подстригване (17,50 €)', 'Free haircut (€17.50)'],
  ['Бакшиш', 'Tip'],
  ['Без', 'No tip'],

  // Menu
  ['Действия с документа', 'Document actions'],
  ['Действия', 'Actions'],
  ['Дублирай', 'Duplicate'],
  ['Преименувай', 'Rename'],
  ['Експорт', 'Export'],
  ['Действия със снимката', 'Photo actions'],
  ['Промени снимката', 'Change photo'],
  ['Избери снимка', 'Choose photo'],
  ['Премахни снимката', 'Remove photo'],
  ['Подреждане', 'Sort'],
  ['Подреди по', 'Sort by'],
  ['Най-нови', 'Newest'],
  ['Най-стари', 'Oldest'],
  ['Най-посещавани', 'Most visited'],
  ['Избор на ден', 'Choose a day'],
  ['Предишен месец', 'Previous month'],
  ['Следващ месец', 'Next month'],
  ['Отвори листа', 'Open the sheet'],
  ['Нов блок', 'New block'],
  ['Цял ден', 'All day'],
  ['Не', 'No'],
  ['От', 'From'],
  ['До', 'To'],
  ['Повтаряне', 'Repeats'],
  ['Никога', 'Never'],
  ['Ден', 'Day'],

  // Section header
  ['Нашият занаят', 'Our craft'],
  ['Цвят, който изглежда като светлина', 'Color that reads as light'],
  [
    'Балеаж, гланц и многопластов цвят.',
    'Balayage, gloss and dimensional color.',
  ],
  [
    'Балеаж, гланц и многопластов цвят — по консултация, не по каталог с мостри.',
    'Balayage, gloss and dimensional color — built on a consultation, not a swatch book.',
  ],
  ['Екипът', 'The team'],
  ['Дванайсет стола, един стандарт', 'Twelve chairs, one standard'],
  [
    'Всеки стилист минава едно и също обучение, преди да поеме първия си клиент.',
    'Every stylist trains through the same residency before taking their first client.',
  ],
  ['Ела при нас', 'Visit us'],
  ['Две студиа, едно записване', 'Two studios, one booking'],
  [
    'В центъра и край реката — един екип, един стандарт, която врата ти е по-близо.',
    'Downtown and riverside — same team, same standard, whichever door is closer.',
  ],
  ['Фейд и брада', 'Fade and beard'],
  ['пт, 4.09 · 10:00 · Иван', 'Fri, 4 Sep · 10:00 · Ivan'],
  ['Подстригване и брада', 'Haircut and beard'],
  ['По избор', 'Optional'],
  ['Рожден ден', 'Birthday'],
  ['Всички посещения, {n}', 'All visits, {n}'],
  ['Есен 2026', 'Autumn 2026'],
  ['Ниво II', 'Level II'],
  ['още {n} посещения до III', '{n} more visits to III'],
  ['Снимки', 'Photos'],
  ['{n} снимки', '{n} photos'],
  ['последната от 4.09', 'latest from 4 Sep'],
  ['Лоялност', 'Loyalty'],
  ['Всички', 'All'],
  ['Лоялност: всички подробности', 'Loyalty: all details'],
  ['{n} точки', '{n} points'],
  ['стигат за {n} от {n} награди', 'enough for {n} of {n} rewards'],
  ['Постижения', 'Achievements'],
  ['Всички постижения, {n} нива', 'All achievements, {n} levels'],
  ['Майстор на фейда', 'Fade master'],
  ['{n} от {n} до ниво III', '{n} of {n} to level III'],
  ['Рекорди', 'Records'],
  ['Всички рекорди', 'All records'],
  ['{n} посещения в ритъм', '{n} visits in rhythm'],
  ['най-дългата поредица', 'longest streak'],
  ['Любими', 'Favourites'],
  ['Всички любими', 'All favourites'],
  ['{n} от {n} посещения', '{n} of {n} visits'],
  ['Коса', 'Hair'],
  ['{n} от {n}', '{n} of {n}'],
  ['Класическа', 'Classic'],
  ['История по години', 'History by year'],
  ['Предстоящи', 'Upcoming'],
  ['{n} посещения', '{n} visits'],
  ['Фейд · пт, 10:00 · Иван', 'Fade · Fri, 10:00 · Ivan'],
  ['Фейд · 4.09 · Иван', 'Fade · 4 Sep · Ivan'],
  ['Фейд и брада · 12.08 · Иван', 'Fade and beard · 12 Aug · Ivan'],
  ['Фейд · 15.07 · Никола', 'Fade · 15 Jul · Nikola'],
  ['Брада · 20.06 · Иван', 'Beard · 20 Jun · Ivan'],
  ['Фейд · 3.06 · Иван', 'Fade · 3 Jun · Ivan'],
  ['Фейд · 18.12 · Иван', 'Fade · 18 Dec · Ivan'],
  ['Класическа · 20.11 · Стефан', 'Classic · 20 Nov · Stefan'],
  ['Фейд · 23.10 · Иван', 'Fade · 23 Oct · Ivan'],
  ['Фейд · 25.09 · Иван', 'Fade · 25 Sep · Ivan'],

  // Search field
  ['Търсене', 'Search'],
  ['Търси…', 'Search…'],
  ['Изчисти търсенето', 'Clear the search'],
  ['избери…', 'choose…'],
  ['Търси в графика', 'Search the schedule'],
  ['Филтри', 'Filters'],
  ['Статус', 'Status'],
  ['Кога', 'When'],
  ['Услуга', 'Service'],
  ['Николай', 'Nikolay'],
  ['Иван', 'Ivan'],
  ['Николай, Иван', 'Nikolay, Ivan'],
  ['Отказани', 'Cancelled only'],
  ['Тази седмица', 'This week'],
  ['Класическо подстригване', 'Classic haircut'],
  ['Бръснар: Николай, Иван', 'Barber: Nikolay, Ivan'],
  ['Статус: Отказани', 'Status: Cancelled only'],
  ['Кога: Тази седмица', 'When: This week'],
  ['Услуга: Класическо подстригване', 'Service: Classic haircut'],
  ['Услуга: избери стойност', 'Service: choose a value'],
  ['Махни филтъра Бръснар', 'Remove filter Barber'],
  ['Махни филтъра Статус', 'Remove filter Status'],
  ['Махни филтъра Кога', 'Remove filter When'],
  ['Махни филтъра Услуга', 'Remove filter Service'],

  // Marked text
  ['Класическа подстрижка', 'Classic cut'],
  ['Класи', 'Clas'],
  ['ческа подстрижка', 'sic cut'],
  // «Къса коса», the hit «са» twice ↔ “Chair repair”, the hit “air” twice.
  ['Къ', 'Ch'],
  ['са', 'air'],
  ['ко', 'rep'],
  ['Подстригване, измиване и оформяне на', 'Haircut, wash and shaping of the'],
  ['брада с машинка и бръснач', 'beard with clippers and a razor'],
  ['по желание на клиента', "at the client's request"],

  // Mark scale
  ['Брада', 'Beard'],
  ['Продукт', 'Product'],
  ['0,00 €', '€0.00'],
  ['половината', 'half'],
  ['28,00 €', '€28.00'],
  ['Каталог', 'Catalogue'],
  [
    '{n} точки, стигат за {n} от {n} награди',
    '{n} points, enough for {n} of {n} rewards',
  ],
  ['Минимално разстояние', 'Minimum gap'],
  ['{n} от обхвата', '{n} of the range'],

  // Date tile
  ['септ.', 'Sep'],
  ['окт.', 'Oct'],
  ['авг.', 'Aug'],
  ['пт, 10:00 · Иван', 'Fri, 10:00 · Ivan'],
  ['Иван · Център', 'Ivan · Center'],
  ['Не дойде', 'No-show'],

  // Month picker
  ['Октомври 2026 г.', 'October 2026'],
  ['пн', 'Mon'],
  ['вт', 'Tue'],
  ['ср', 'Wed'],
  ['чт', 'Thu'],
  ['пт', 'Fri'],
  ['сб', 'Sat'],
  ['нд', 'Sun'],
  ['Първи ден', 'First day'],
  ['Последен ден', 'Last day'],
  ['Няма', 'None'],
  ['Последен ден: Няма', 'Last day: None'],
  ['Без последен ден', 'No last day'],
  ['Дни със записи', 'Days with bookings'],

  // Notice
  ['Затворено в понеделник', 'Closed on Monday'],
  ['Отваряме пак във вторник в 09:00.', 'We open again on Tuesday at 09:00.'],
  ['Онлайн записването е спряно', 'Online booking paused'],
  ['до 12.10 · 3 неявявания за 60 дни', 'until 12 Oct · 3 no-shows in 60 days'],
  [
    '3 неявявания за 60 дни · Спри онлайн записването?',
    '3 no-shows in 60 days · Pause online booking?',
  ],
  [
    'Предложение — нищо не е спряно още.',
    'A suggestion — nothing is paused yet.',
  ],
  ['Чака одобрение', 'Awaiting approval'],
  [
    'Корекция +50 т. · изпратена от Иван · 12.09',
    'Adjustment +50 pts · sent by Ivan · 12 Sep',
  ],
  ['Спряно от Иван · 12.09', 'Paused by Ivan · 12 Sep'],
  [
    'Не можеш да коригираш собствения си профил',
    "You can't adjust your own account",
  ],
  ['Помоли друг управител.', 'Ask another manager.'],
  ['Възстанови записването', 'Resume booking'],
  ['Закачена бележка', 'Pinned note'],
  ['Само при Иван · иска час сутрин', 'Only with Ivan · wants a morning slot'],
  ['Без връзка', 'Offline'],
  ['Без връзка · запазени данни', 'Offline · saved data'],
  ['Лоялността се зареди.', 'Loyalty loaded.'],
  ['Отново', 'Again'],
  ['Лоялността не се зареди', "Loyalty didn't load"],
  ['Лоялността не се зареди.', "Loyalty didn't load."],
  ['Изчисти', 'Clear'],
  ['Покажи статус', 'Land a status'],
  ['Изпратено за одобрение', 'Sent for approval'],
  [
    'Управителят ще го види в своя списък.',
    'The manager will see it in their list.',
  ],
  ['Корекцията не мина', "The adjustment didn't go through"],
  ['Балансът би станал под −100 т.', 'The balance would drop below −100 pts.'],

  // Quick actions
  ['Връзка', 'Contact'],
  ['Обади се', 'Call'],
  ['Обади се на Георги Петров', 'Call Georgi Petrov'],
  [
    'Обади се на Георги Петров, +359 88 123 4567',
    'Call Georgi Petrov, +359 88 123 4567',
  ],
  ['SMS до Георги Петров', 'SMS to Georgi Petrov'],
  ['Имейл до Георги Петров', 'Email to Georgi Petrov'],
  ['Viber до Георги Петров', 'Viber to Georgi Petrov'],
  ['Повтори', 'Repeat'],
  [
    'Повтори посещението от 5 септември: фейд, оформяне на брада',
    'Repeat the visit from 5 September: fade, beard shaping',
  ],
  ['Премахни Viber', 'Remove Viber'],
  ['Върни Viber', 'Give back Viber'],
  ['Използвай', 'Use'],
  ['Използвай награда', 'Use a reward'],
  ['Използвай: {n} награди', 'Use: {n} rewards'],
  ['Код за отстъпка', 'Discount code'],
  ['Награди за точки', 'Rewards for points'],
  ['История', 'History'],
  ['История на точките', 'Points history'],
  ['Една награда', 'One ticket'],
  ['Две награди', 'Two tickets'],
  ['Действия с часа', 'Appointment actions'],
  ['Добави в календара', 'Add to calendar'],
  [
    'Добави в календара часа на 12 октомври',
    'Add to calendar: appointment on 12 October',
  ],
  ['Премести', 'Reschedule'],
  ['Премести часа', 'Reschedule the appointment'],
  // «Directions» is «Упътвания» everywhere in the product (R32: the maps
  // apps' Bulgarian word). The quick actions demo still writes the old
  // «Навигация» (quick-actions.page.ts, which no words file owns): its
  // pairs stay, second, so its English page keeps its English until it
  // says «Упътвания» — then they go, with their homonyms.
  ['Упътвания', 'Directions'],
  ['Упътвания до салона', 'Directions to the shop'],
  ['Навигация', 'Directions'],
  ['Навигация до салона', 'Directions to the shop'],
  ['Обади се на салона', 'Call the shop'],
  ['Оцветени (по подразбиране)', 'Tinted (default)'],
  ['Връзка, оцветени', 'Contact, tinted'],
  ['Неутрални (през свойствата)', 'Neutral (through the properties)'],
  ['Връзка, неутрални', 'Contact, neutral'],

  // Choice menu · as a row's value; list row · a section's footer
  ['Какво се брои', 'What counts'],
  ['Брои се', 'Counts'],
  ['Всяко завършено посещение', 'Any completed visit'],
  ['Посещение с избрани услуги', 'A visit with chosen services'],
  // The row value's name: its label, then the chosen option.
  ['Брои се: Всяко завършено посещение', 'Counts: Any completed visit'],
  [
    'Брои се: Посещение с избрани услуги',
    'Counts: A visit with chosen services',
  ],
  [
    'Брои се посещението на човека на стола, не на този, който е записал.',
    'The visit counts for the person in the chair, not for who booked.',
  ],

  // Section header · a long title
  [
    'Подстригване и оформяне на брада с горещ пешкир',
    'Haircut and beard shaping with a hot towel',
  ],

  // List row · a row that pushes
  ['Български', 'Bulgarian'],

  // Disclosure group
  ['Отстъпки', 'Discounts'],
  ['{n} приложени', '{n} applied'],
  ['Десето посещение', 'Tenth visit'],
  ['Рожден ден · Десето посещение', 'Birthday · Tenth visit'],
  ['Бележка', 'Note'],
  ['Оставен от клиента', 'Left by the client'],
  [
    'Без машинка отстрани, само ножица.',
    'No clippers on the sides, scissors only.',
  ],
];
