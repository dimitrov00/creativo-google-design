import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VariantIcon } from '@creativo/domains/catalog/components';
import {
  NO_VARIANT_ICON,
  pickedVariantIcon,
  variantIconTile,
  variantIconTiles,
} from './variant-icon.presenter';

/** A dictionary's words, by key — the app's own `bg.json` / `en.json`. */
function wordsOf(lang: 'bg' | 'en'): (key: string) => string {
  const dictionary: unknown = JSON.parse(
    readFileSync(
      resolve(
        __dirname,
        '../../../../../../infrastructure/i18n/src/assets/i18n',
        `${lang}.json`,
      ),
      'utf8',
    ),
  );
  return (key) => {
    let node: unknown = dictionary;
    for (const part of key.split('.')) {
      node = (node as Record<string, unknown> | undefined)?.[part];
    }
    if (typeof node !== 'string') throw new Error(`no word «${key}»`);
    return node;
  };
}

describe('variantIconTiles', () => {
  it('offers «Без икона» first, across the row, then every icon in the order the set declares, each its glyph, its word its name', () => {
    const options = variantIconTiles(wordsOf('bg'));
    expect(options.map((option) => option.label)).toEqual([
      'Без икона',
      'Дължина',
      'Къдрава коса',
      'Машинка',
      'Ножица',
      'Боядисване',
      'Измиване',
      'Сешоар',
      'Грижа',
    ]);
    expect(options[0]).toEqual({
      id: NO_VARIANT_ICON,
      label: 'Без икона',
      size: 'wide',
      testId: 'services-variant-icon-none',
    });
    expect(options.slice(1).every((option) => option.size === undefined)).toBe(
      true,
    );
    expect(options.slice(1).map((option) => [option.id, option.icon])).toEqual([
      [VariantIcon.Length, 'service.variant.length'],
      [VariantIcon.CurlyHair, 'service.variant.curlyHair'],
      [VariantIcon.Clipper, 'service.variant.clipper'],
      [VariantIcon.Scissors, 'service.variant.scissors'],
      [VariantIcon.Colour, 'service.variant.colour'],
      [VariantIcon.Wash, 'service.variant.wash'],
      [VariantIcon.BlowDry, 'service.variant.blowDry'],
      [VariantIcon.Care, 'service.variant.care'],
    ]);
  });

  it('words them in English too', () => {
    expect(
      variantIconTiles(wordsOf('en')).map((option) => option.label),
    ).toEqual([
      'No icon',
      'Length',
      'Curly hair',
      'Clipper',
      'Scissors',
      'Colour',
      'Wash',
      'Blow-dry',
      'Care',
    ]);
  });

  it('is pure: the same tiles twice', () => {
    const word = wordsOf('bg');
    expect(variantIconTiles(word)).toEqual(variantIconTiles(word));
  });
});

describe('variantIconTile', () => {
  it('shows the chosen icon’s glyph, named for what it is and what is chosen', () => {
    expect(variantIconTile(VariantIcon.Scissors, wordsOf('bg'))).toEqual({
      glyph: 'service.variant.scissors',
      name: 'Икона: Ножица',
    });
    expect(variantIconTile(VariantIcon.BlowDry, wordsOf('en'))).toEqual({
      glyph: 'service.variant.blowDry',
      name: 'Icon: Blow-dry',
    });
  });

  it('asks for one with the plus while there is none', () => {
    expect(variantIconTile(null, wordsOf('bg'))).toEqual({
      glyph: 'action.add',
      name: 'Икона: Без икона',
    });
    expect(variantIconTile(null, wordsOf('en'))).toEqual({
      glyph: 'action.add',
      name: 'Icon: No icon',
    });
  });
});

describe('pickedVariantIcon', () => {
  it('reads a tag of the set as the icon, and «Без икона» or anything else as none', () => {
    expect(pickedVariantIcon(VariantIcon.Wash)).toBe(VariantIcon.Wash);
    expect(pickedVariantIcon(NO_VARIANT_ICON)).toBeNull();
    expect(pickedVariantIcon('BEARD')).toBeNull();
  });
});
