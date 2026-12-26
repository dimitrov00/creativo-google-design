import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PushSupport } from '@creativo/domains/notifications/components';
import { type DevicePushInput, devicePushVm } from './device-push.presenter';
import { devicePushFooterKeys } from './device-push.vm';

/*
 * THIS DEVICE'S WORDS — every push state worded in Bulgarian and English
 * from the real catalogues, and the one state that draws nothing.
 */

function translator(lang: 'bg' | 'en') {
  const tree = JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        '../../../../infrastructure/i18n/src/assets/i18n',
        `${lang}.json`,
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
  overrides: Partial<DevicePushInput> = {},
): DevicePushInput => ({
  support: PushSupport.Available,
  on: false,
  busy: false,
  failure: null,
  translate: translator(lang),
  ...overrides,
});

describe('devicePushVm', () => {
  it('words the switch and what it does, in both languages', () => {
    expect(devicePushVm(input('bg'))).toEqual({
      title: 'Това устройство',
      switchLabel: 'Известия',
      on: false,
      disabled: false,
      footer:
        'Нови часове, промени и напомняния — дори когато приложението е затворено.',
      failed: false,
    });
    expect(devicePushVm(input('en', { on: true }))).toEqual({
      title: 'This device',
      switchLabel: 'Notifications',
      on: true,
      disabled: false,
      footer:
        'New bookings, changes and reminders — even when the app is closed.',
      failed: false,
    });
  });

  it('draws nothing where the browser cannot show notices', () => {
    expect(
      devicePushVm(input('bg', { support: PushSupport.Unsupported })),
    ).toBeNull();
  });

  it('holds the switch off and still while the device waits on the person', () => {
    expect(
      devicePushVm(input('bg', { support: PushSupport.Blocked, on: true })),
    ).toMatchObject({
      on: false,
      disabled: true,
      footer:
        'Известията са спрени в настройките на браузъра. Разреши ги за този сайт, за да ги включиш.',
    });
    expect(
      devicePushVm(input('en', { support: PushSupport.NeedsInstall })),
    ).toMatchObject({
      on: false,
      disabled: true,
      footer:
        'On an iPhone or iPad, notifications arrive once Creativo is on your Home Screen: Share → Add to Home Screen.',
    });
  });

  it('holds the switch still while a change is under way', () => {
    expect(devicePushVm(input('bg', { busy: true }))?.disabled).toBe(true);
  });

  it('says a failure in place of the footnote', () => {
    expect(
      devicePushVm(
        input('en', {
          failure: "We couldn't turn notifications on. Try again.",
        }),
      ),
    ).toMatchObject({
      footer: "We couldn't turn notifications on. Try again.",
      failed: true,
    });
  });

  it('has a footnote for every state that draws the section', () => {
    expect(Object.keys(devicePushFooterKeys).sort()).toEqual(
      Object.values(PushSupport).sort(),
    );
  });
});
