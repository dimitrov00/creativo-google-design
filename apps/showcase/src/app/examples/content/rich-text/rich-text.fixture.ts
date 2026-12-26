import type { SampleLanguageCode } from '@creativo/showcase/catalog/sample-words';

/**
 * What the rich text examples draw, in each of the samples' languages: a
 * role's description as the admin stores it, Markdown, and the title the
 * page shows above it.
 */
export type RichTextSample = {
  readonly title: string;
  readonly description: string;
  readonly withPicture: string;
};

/** The sample picture's id: its file's name, then its pixel size. */
const SAMPLE_PICTURE = 'modern-cut_1100x1400';

/** Turns a sample picture's id into the product's own sample file. */
export function samplePictureSource(imageId: string): string | null {
  const name = /^(.+)_\d+x\d+$/.exec(imageId)?.[1];
  return name === undefined ? null : `/work/${name}.jpg`;
}

export const RICH_TEXT_SAMPLES: Readonly<
  Record<SampleLanguageCode, RichTextSample>
> = {
  bg: {
    title: 'Бръснар',
    description: [
      '# За ролята',
      'Търсим **бръснар** с поне две години опит, който обича *класическите* техники.',
      '## Какво ще правиш',
      [
        '- Подстригване с ножица и машинка',
        '- Оформяне на брада с гореща кърпа',
      ].join('\n'),
      ['1. Посрещаш клиента', '2. Питаш какво иска', '3. Режеш'].join('\n'),
      '> Добрият бръснар слуша, преди да реже.',
      'Пиши ни на [hello@creativo.bg](mailto:hello@creativo.bg).',
    ].join('\n\n'),
    withPicture: [
      'Късо отстрани, по-дълго отгоре.',
      `![Модерна прическа](${SAMPLE_PICTURE})`,
    ].join('\n\n'),
  },
  en: {
    title: 'Barber',
    description: [
      '# About the role',
      'We are looking for a **barber** with at least two years behind the chair who loves the *classic* techniques.',
      '## What you will do',
      ['- Scissor and clipper cuts', '- Beard shaping with a hot towel'].join(
        '\n',
      ),
      ['1. Greet the client', '2. Ask what they want', '3. Cut'].join('\n'),
      '> A good barber listens before cutting.',
      'Write to us at [hello@creativo.bg](mailto:hello@creativo.bg).',
    ].join('\n\n'),
    withPicture: [
      'Short at the sides, longer on top.',
      `![A modern cut](${SAMPLE_PICTURE})`,
    ].join('\n\n'),
  },
};
