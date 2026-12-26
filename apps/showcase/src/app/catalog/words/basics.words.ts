import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/** Sample words of the layout and input pages. `[bg, en]`. */
export const BASICS_WORDS: readonly WordPair[] = [
  // Stack, Grid: no words (bare boxes, the letters A B C).

  // Flow
  ['Балеаж', 'Balayage'],
  ['Боядисване', 'Color'],
  ['Стрижка', 'Cut'],
  ['Стайлинг', 'Styling'],
  ['Кератин', 'Keratin'],
  ['Кичури', 'Highlights'],
  ['Сешоар', 'Blowout'],
  ['Терапия', 'Treatment'],
  ['Удължаване', 'Extensions'],
  ['Кок', 'Updo'],

  // Scroll row
  ['Авторска стрижка', 'Signature cut'],
  ['Освежаване на цвета', 'Color refresh'],
  ['2 ч 30 мин', '2h 30m'],
  ['1 ч', '1h'],
  ['1 ч 45 мин', '1h 45m'],
  ['3 ч', '3h'],
  ['45 мин', '45m'],
  ['2 ч', '2h'],
  ['30 мин', '30m'],
  ['1 ч 15 мин', '1h 15m'],
  [
    'Първата плочка започва от ръба на този ред.',
    "The first tile starts on this line's edge.",
  ],
  ['Снимки от предишни посещения', 'Photos from past visits'],
  ['12.08, снимка от 12 август', '12.08, photo from 12 August'],
  ['15.07, снимка от 15 юли', '15.07, photo from 15 July'],
  ['20.06, снимка от 20 юни', '20.06, photo from 20 June'],
  ['3.06, снимка от 3 юни', '3.06, photo from 3 June'],
  ['8.05, снимка от 8 май', '8.05, photo from 8 May'],
  ['10.04, снимка от 10 април', '10.04, photo from 10 April'],

  // Scroll column: the scroll row's cards, nothing of its own.

  // Toolbar
  ['Заглавие', 'Title'],
  ['Заглавие на лентата', 'Toolbar title'],
  ['Действие', 'Action'],
  ['Основно', 'Primary'],
  ['Закачена лента', 'Sticky toolbar'],
  ['Декември 2026', 'December 2026'],
  [
    'Ред {n} от съдържанието — лентата отгоре стои закачена за горния ръб на кутията, докато превърташ.',
    'Scrollable content line {n} — the toolbar above stays pinned to the top of this box while you scroll.',
  ],
  ['{n} избрани', '{n} selected'],
  ['Сега звучи', 'Now playing'],
  ['Сподели', 'Share'],

  // Sheet
  ['Отвори отдолу', 'Open bottom'],
  ['Отвори в центъра', 'Open center'],
  ['Отвори в края', 'Open end'],
  ['Повърхност на листа', 'Sheet surface'],
  [
    'Страницата не се превърта, фокусът остава вътре, а Escape или докосване на фона искат затваряне чрез',
    'Body scroll is locked, focus is trapped inside, and Escape or a backdrop press requests dismissal through',
  ],
  ['Отвори лист страница', 'Open page sheet'],
  ['Лист страница', 'Page sheet'],
  ['Отвори снимката', 'Open the photo'],
  // The sentence is split by <code>page</code>: «Размерът page разширява…».
  [
    'разширява листа до цяла сцена — същото модално поведение, повече място за работа.',
    'sizing widens the surface into a set-piece — same modal behavior contract, more room to work.',
  ],

  // Divider and spacer
  ['Вторник · 10:00', 'Tuesday · 10:00'],
  ['Сряда · 14:30', 'Wednesday · 14:30'],
  ['Петък · 09:15', 'Friday · 09:15'],
  ['От 120 €', 'From €120'],
  ['3 варианта', '3 variants'],
  ['Резервации', 'Reservations'],
  ['Часове', 'Appointments'],
  ['Филтър', 'Filter'],
  ['Резервирай', 'Book'],

  // Button
  ['Гледай видеото', 'Watch reel'],
  ['Запазваме…', 'Booking…'],
  ['Резервирай час', 'Book appointment'],
  ['Зареждане', 'Loading'],

  // Text field
  [
    'Въведи целия адрес, например ivan@example.com.',
    'Enter the whole address, like ivan@example.com.',
  ],
  ['Твоето име', 'Your name'],
  ['Бележки', 'Notes'],
  ['Бележки за бръснаря', 'Notes for your stylist'],

  // Slider
  ['Процент отстъпка', 'Percent off'],
  ['−{n} € от сметка за {n} €', '−{n} € of a {n} € bill'],
  ['Обикновен плъзгач', 'Plain slider'],
  ['Сума отстъпка', 'Sum off'],
  ['0,00 €', '€0.00'],
  ['28,00 €', '€28.00'],

  // Segmented control
  ['Обхват', 'Scope'],
  ['Ден', 'Day'],
  ['Седмица', 'Week'],
  ['Месец', 'Month'],
  ['Creativo · Център', 'Creativo · Center'],
  ['Creativo · Младост', 'Creativo · Mladost'],
  ['Изглед', 'View'],
  ['Карта', 'Map'],
  ['Списък', 'List'],
  ['Мрежа', 'Grid'],
  ['Статус', 'Status'],
  ['Всички', 'All'],
  ['Отворени', 'Open'],
  ['Затворени', 'Closed'],

  // Stepper
  ['Стъпка {n} от {n}', 'Step {n} of {n}'],
  ['Следваща стъпка', 'Next step'],

  // OTP field
  ['Цифра {n}', 'Digit {n}'],

  // Phone field
  ['Телефонен номер', 'Phone number'],
  ['Телефонен код', 'Country code'],
  ['Телефонен код: България +359', 'Country code: Bulgaria +359'],
  ['Търсене на държава', 'Search countries'],
  ['Няма съвпадения', 'No matches'],
  [
    'Този номер изглежда твърде кратък — например 048 812 3456.',
    'This number looks too short — for example, 048 812 3456.',
  ],
  [
    "Попълнено от value='+359888123456'.",
    "Prefilled from value='+359888123456'.",
  ],
  [
    'Отвори +359, потърси, избери — цифрите остават.',
    'Open the +359 trigger, search, pick — digits survive.',
  ],
  ['Опитай да поставиш: 08 88-12 34 56', 'Try pasting: 08 88-12 34 56'],

  // Date field
  ['Дата на раждане', 'Birthday'],
  ['За изненади за рождения ти ден.', 'For birthday surprises.'],
  ['Попълнена', 'Prefilled'],
  ['Отхвърлена', 'Rejected'],
  [
    'Това не е истинска дата от календара.',
    'This is not a real calendar date.',
  ],
  ['Дата на раждане (по избор)', 'Birthday (optional)'],
  ['За изненади за рождения ви ден.', 'For surprises on your birthday.'],
  ['Година', 'Year'],
  ['ДД', 'DD'],
  ['ММ', 'MM'],
  ['ГГГГ', 'YYYY'],
];
