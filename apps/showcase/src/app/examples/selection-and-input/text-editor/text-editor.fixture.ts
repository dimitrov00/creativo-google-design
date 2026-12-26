import type { UiTextEditorWords } from '@creativo/ui/selection-and-input/text-editor';
import type { SampleLanguageCode } from '@creativo/showcase/catalog/sample-words';

/**
 * What the editor's examples say, in each of the samples' languages.
 *
 * The editor's text is the reader's own writing, kept by the editor library
 * in its own document: the site's word swap must never rewrite it under
 * the library, so the examples mark the editor `data-sc-verbatim` and hand
 * it the words and the Markdown of the language that is on. The tools'
 * words are the product's own (`admin.programs.richText.*`).
 */
export type TextEditorSample = {
  readonly words: UiTextEditorWords;
  /** The editing surface's accessible name. */
  readonly label: string;
  readonly placeholder: string;
  /** A role's description, as the admin writes one. */
  readonly description: string;
  /** The same description with a picture between its paragraphs. */
  readonly withPicture: string;
  /** Said at the foot when an upload did not land. */
  readonly uploadFailed: string;
};

const BG_WORDS: UiTextEditorWords = {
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
};

const EN_WORDS: UiTextEditorWords = {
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
};

/** The sample picture's id: its file's name, then its pixel size. */
export const SAMPLE_PICTURE = 'fade-styling_1100x1400';

/** Turns a sample picture's id into the product's own sample file. */
export function samplePictureSource(imageId: string): string | null {
  const name = /^(.+)_\d+x\d+$/.exec(imageId)?.[1];
  return name === undefined ? null : `/work/${name}.jpg`;
}

export const TEXT_EDITOR_SAMPLES: Readonly<
  Record<SampleLanguageCode, TextEditorSample>
> = {
  bg: {
    words: BG_WORDS,
    label: 'Описание',
    placeholder: 'Разкажи за ролята…',
    description: [
      '# Бръснар',
      'Търсим **бръснар** с поне две години опит, който обича *класическите* техники.',
      [
        '- Подстригване с ножица и машинка',
        '- Оформяне на брада с гореща кърпа',
      ].join('\n'),
      '> Добрият бръснар слуша, преди да реже.',
      'Пиши ни на [hello@creativo.bg](mailto:hello@creativo.bg).',
    ].join('\n\n'),
    withPicture: [
      '# Преливане',
      'Късо отстрани, по-дълго отгоре и без видима граница помежду им.',
      `![Преливане отстрани](${SAMPLE_PICTURE})`,
      'Трае около **45 минути**.',
    ].join('\n\n'),
    uploadFailed: 'Снимката не беше качена. Опитай пак.',
  },
  en: {
    words: EN_WORDS,
    label: 'Description',
    placeholder: 'Tell people about the role…',
    description: [
      '# Barber',
      'We are looking for a **barber** with at least two years behind the chair who loves the *classic* techniques.',
      ['- Scissor and clipper cuts', '- Beard shaping with a hot towel'].join(
        '\n',
      ),
      '> A good barber listens before cutting.',
      'Write to us at [hello@creativo.bg](mailto:hello@creativo.bg).',
    ].join('\n\n'),
    withPicture: [
      '# Fade',
      'Short at the sides, longer on top, and no line between them.',
      `![A fade from the side](${SAMPLE_PICTURE})`,
      'It takes about **45 minutes**.',
    ].join('\n\n'),
    uploadFailed: 'The picture was not uploaded. Try again.',
  },
};
