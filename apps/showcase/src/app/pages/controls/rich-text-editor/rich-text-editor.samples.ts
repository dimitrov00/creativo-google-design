import type { UiRichTextEditorWords } from '@creativo/ui/controls/rich-text-editor';
import type { SampleLanguageCode } from '@showcase/catalog/sample-words';

/*
 * What the Rich text editor page hands its editors, in both languages.
 *
 * An editor's text is typed by whoever reads the page, so the word swap
 * that translates other samples never rewrites it (it leaves every
 * `contenteditable` alone). Its words and its body are bound here, in the
 * language the samples speak.
 */

/** One text, as each language says it. */
export type Bilingual = Readonly<Record<SampleLanguageCode, string>>;

/** The words around one editor: its own, and the page's about it. */
export interface EditorCopy {
  /** The toolbar, the link row and the picture row. */
  readonly words: UiRichTextEditorWords;
  /** The editing surface's name. */
  readonly label: string;
  /** Shown while nothing is typed. */
  readonly placeholder: string;
  /** Why a picture did not land: the host's own sentence. */
  readonly imageFailed: string;
  /** The plain note of the do, and its hint. */
  readonly note: string;
  readonly noteLabel: string;
}

/**
 * The editor's words are the product's own (`admin.programs.richText.*` of
 * `bg.json` and `en.json`). The label and the hint are the ones the
 * element's docblock writes its example with.
 */
export const EDITOR_COPY: Readonly<Record<SampleLanguageCode, EditorCopy>> = {
  bg: {
    words: {
      toolbar: 'Форматиране',
      paragraph: 'Текст',
      heading1: 'Заглавие',
      heading2: 'Подзаглавие',
      bold: 'Удебелен',
      italic: 'Курсив',
      bulletList: 'Списък с точки',
      orderedList: 'Номериран списък',
      quote: 'Цитат',
      link: 'Връзка',
      undo: 'Отмени',
      redo: 'Върни',
      linkAddress: 'Адрес на връзката',
      linkPlaceholder: 'creativo.bg, имейл или телефон',
      linkApply: 'Готово',
      linkRemove: 'Премахни връзката',
      linkInvalid: 'Това не е адрес. Въведи уебсайт, имейл или телефон.',
      image: 'Снимка',
      imageAlt: 'Описание на снимката',
      imageAltPlaceholder: 'Какво се вижда на снимката',
      imageRemove: 'Премахни снимката',
      lineHint: 'Пиши или натисни „/“ за команди…',
      slashMenu: 'Команди',
      slashBlocks: 'Основни блокове',
      slashInsert: 'Вмъкване',
      slashSearch: 'Търси…',
      slashEmpty: 'Няма съвпадения.',
      slashClose: 'Затвори менюто',
    },
    label: 'Описание',
    placeholder: 'Разкажи за ролята…',
    imageFailed: 'Снимката не беше качена. Опитай пак.',
    note: 'Предпочита машинка номер две отстрани.',
    noteLabel: 'Бележка',
  },
  en: {
    words: {
      toolbar: 'Formatting',
      paragraph: 'Text',
      heading1: 'Heading',
      heading2: 'Subheading',
      bold: 'Bold',
      italic: 'Italic',
      bulletList: 'Bulleted list',
      orderedList: 'Numbered list',
      quote: 'Quote',
      link: 'Link',
      undo: 'Undo',
      redo: 'Redo',
      linkAddress: 'Link address',
      linkPlaceholder: 'creativo.bg, an e-mail or a phone',
      linkApply: 'Done',
      linkRemove: 'Remove link',
      linkInvalid:
        'That is not an address. Enter a website, an e-mail or a phone number.',
      image: 'Picture',
      imageAlt: 'Picture description',
      imageAltPlaceholder: 'What the picture shows',
      imageRemove: 'Remove the picture',
      lineHint: 'Write, or press ‘/’ for commands…',
      slashMenu: 'Commands',
      slashBlocks: 'Basic blocks',
      slashInsert: 'Insert',
      slashSearch: 'Type to search…',
      slashEmpty: 'Nothing matches.',
      slashClose: 'Close menu',
    },
    label: 'Description',
    placeholder: 'Tell people about the role…',
    imageFailed: 'The picture was not uploaded. Try again.',
    note: 'Prefers a number two on the sides.',
    noteLabel: 'Note',
  },
};

/** The anatomy's body: a heading over a line, so the text is seen set. */
export const ANATOMY_BODY: Bilingual = {
  bg: [
    '# Какво ще правиш',
    'Подстригваш и оформяш бради в **екип от петима**.',
  ].join('\n'),
  en: [
    '# What you will do',
    'You cut hair and shape beards in **a team of five**.',
  ].join('\n'),
};

/** Usage: a short description to change. */
export const USAGE_BODY: Bilingual = {
  bg: [
    'Търсим бръснар, който обича **чистата линия**.',
    '',
    '# Какво ще правиш',
    '- Подстригване и фейд',
    '- Оформяне на брада с бръснач',
  ].join('\n'),
  en: [
    'We are looking for a barber who loves **a clean line**.',
    '',
    '# What you will do',
    '- Haircuts and fades',
    '- Beard trims with a razor',
  ].join('\n'),
};

/** The tools over the words: one line to choose words from. */
export const TOOLS_BODY: Bilingual = {
  bg: 'Избери думи от този ред и над тях излизат инструментите.',
  en: 'Choose words in this line and the tools rise over them.',
};

/** The «/» menu: a line to press Return after, and type a `/`. */
export const SLASH_BODY: Bilingual = {
  bg: 'Натисни Enter в края на този ред и напиши /.',
  en: 'Press Return at the end of this line and type /.',
};

/** A link: one line with an address already on some of its words. */
export const LINK_BODY: Bilingual = {
  bg: 'Виж работата ни на [creativo.bg](https://creativo.bg) и ни пиши.',
  en: 'See our work at [creativo.bg](https://creativo.bg) and write to us.',
};

/**
 * A picture of the shop's work, served by this site (`work/modern-cut.jpg`
 * of the product's public folder). Its id ends in its pixel size, as the
 * upload writes it.
 */
export const PICTURE_ID = 'modern-cut_1100x1400';
export const PICTURE_ADDRESS = '/work/modern-cut.jpg';

/** Pictures: a line over one picture. */
export const PICTURE_BODY: Bilingual = {
  bg: [
    'Работа на екипа от миналия месец.',
    '',
    `![Бръснар оформя прическа с ножица](${PICTURE_ID})`,
  ].join('\n'),
  en: [
    'The team’s work from last month.',
    '',
    `![A barber shapes a haircut with scissors](${PICTURE_ID})`,
  ].join('\n'),
};

/** A picture that did not land: a line to put the caret in. */
export const REFUSED_BODY: Bilingual = {
  bg: 'Избери снимка: тук качването винаги отказва.',
  en: 'Pick a picture: here the upload always refuses.',
};

/** States: one line for the disabled editor, a longer one for the limit. */
export const STATE_BODY: Bilingual = {
  bg: 'Обаждаме се до *три дни*.',
  en: 'We call within *three days*.',
};

/** The limit the «over the limit» sample sets, in characters. */
export const SHORT_LIMIT = 60;

export const OVER_BODY: Bilingual = {
  bg: 'Търсим бръснар, който обича чистата линия и разговора на стола. Работиш с екип от петима.',
  en: 'We are looking for a barber who loves a clean line and the talk in the chair. You work in a team of five.',
};

/** A long text: enough of it to scroll as a page does. */
export const LONG_BODY: Bilingual = {
  bg: [
    'Търсим бръснар, който обича **чистата линия** и разговора на стола.',
    '',
    '# Какво ще правиш',
    '- Подстригване и фейд',
    '- Оформяне на брада с бръснач',
    '- Съвет за грижа у дома',
    '',
    '# Какво предлагаме',
    '- Постоянни клиенти от първия ден',
    '- Обучение с майстор всяка седмица',
    '- Два почивни дни подред',
    '',
    '# Как да кандидатстваш',
    '1. Изпрати ни снимки на твои работи.',
    '2. Ела за пробен ден в салона.',
    '3. Започни от първо число.',
    '',
    '## След пробния ден',
    'Обаждаме се до *три дни*.',
    '',
    '> Тук се научих да слушам клиента, преди да взема машинката.',
  ].join('\n'),
  en: [
    'We are looking for a barber who loves **a clean line** and the talk in the chair.',
    '',
    '# What you will do',
    '- Haircuts and fades',
    '- Beard trims with a razor',
    '- Advice on care at home',
    '',
    '# What we offer',
    '- Regular clients from the first day',
    '- Training with a master every week',
    '- Two days off in a row',
    '',
    '# How to apply',
    '1. Send us pictures of your work.',
    '2. Come for a trial day at the shop.',
    '3. Start on the first of the month.',
    '',
    '## After the trial day',
    'We call within *three days*.',
    '',
    '> Here I learned to listen to the client before I pick up the clippers.',
  ].join('\n'),
};
