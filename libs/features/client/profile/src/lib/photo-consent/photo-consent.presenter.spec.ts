import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LoadState } from '@creativo/shared/view-state';
import {
  type PhotoConsentInput,
  photoConsentVm,
} from './photo-consent.presenter';

/*
 * THE PHOTOS SECTION'S WORDS — the switch and its footnote in Bulgarian and
 * English from the real catalogues, a failure as it arrives, and the states
 * that draw nothing.
 */

function translator(lang: 'bg' | 'en') {
  const tree = JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        `../../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
      ),
      'utf8',
    ),
  ) as Record<string, unknown>;
  return (key: string): string => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (node, part) =>
          node !== null && typeof node === 'object'
            ? new Map(Object.entries(node)).get(part)
            : undefined,
        tree,
      );
    if (typeof value !== 'string') throw new Error(`missing word ${key}`);
    return value;
  };
}

const input = (
  lang: 'bg' | 'en',
  overrides: Partial<PhotoConsentInput> = {},
): PhotoConsentInput => ({
  state: LoadState.Ready,
  on: false,
  busy: false,
  failure: null,
  translate: translator(lang),
  ...overrides,
});

describe('photoConsentVm', () => {
  it('words the switch and what it does, in both languages', () => {
    expect(photoConsentVm(input('bg'))).toEqual({
      title: 'Снимки',
      switchLabel: 'Разреши на салона да показва снимки от моите посещения',
      on: false,
      disabled: false,
      footer:
        'Снимките от посещенията ти се показват в галерията на услугата. Ако го изключиш, те се свалят.',
      failed: false,
    });
    expect(photoConsentVm(input('en', { on: true }))).toEqual({
      title: 'Photos',
      switchLabel: 'Allow the shop to show photos of my visits',
      on: true,
      disabled: false,
      footer:
        "Photos from your visits are shown in that service's gallery. Turn this off and they come down.",
      failed: false,
    });
  });

  it('holds the switch still while a flip is recorded', () => {
    expect(photoConsentVm(input('bg', { on: true, busy: true }))).toMatchObject(
      { on: true, disabled: true, failed: false },
    );
  });

  it('says a refusal in the footnote, as it arrives', () => {
    expect(
      photoConsentVm(input('en', { failure: 'Could not save. Try again.' })),
    ).toMatchObject({
      on: false,
      disabled: false,
      footer: 'Could not save. Try again.',
      failed: true,
    });
  });

  it('keeps an unread record’s switch off and still, saying why', () => {
    expect(
      photoConsentVm(
        input('bg', {
          state: LoadState.Failed,
          on: true,
          failure: 'Не успяхме да прочетем.',
        }),
      ),
    ).toMatchObject({
      on: false,
      disabled: true,
      footer: 'Не успяхме да прочетем.',
      failed: true,
    });
  });

  it('draws nothing while the record is read, or with no record to answer for', () => {
    expect(
      photoConsentVm(input('bg', { state: LoadState.Loading })),
    ).toBeNull();
    expect(photoConsentVm(input('en', { state: LoadState.Empty }))).toBeNull();
  });
});
