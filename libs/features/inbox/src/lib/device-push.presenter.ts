import { PushSupport } from '@creativo/domains/notifications/components';
import { type DevicePushVm, devicePushFooterKeys } from './device-push.vm';

/*
 * THIS DEVICE'S WORDS (Law 10) — the device's push state in, the section
 * out. It decides nothing: what the device can do is the browser's answer
 * (`PushSupport`), whether it is on is the subscription's, a failure arrives
 * already worded (`errors.<errorCode>`).
 */

/** How the host's catalogue answers — Transloco's `translate`, or a spec's own map. */
export type DevicePushTranslate = (key: string) => string;

/** What the section is worded from. */
export type DevicePushInput = {
  readonly support: PushSupport;
  /** The browser holds a subscription this account's record names. */
  readonly on: boolean;
  /** A switch change is under way. */
  readonly busy: boolean;
  /** The last change's failure, worded; `null` when none. */
  readonly failure: string | null;
  readonly translate: DevicePushTranslate;
};

/** The section, or `null` where it is not drawn. */
export function devicePushVm(input: DevicePushInput): DevicePushVm | null {
  const footerKey = devicePushFooterKeys[input.support];
  if (footerKey === null) return null;
  const t = input.translate;
  const available = input.support === PushSupport.Available;
  return {
    title: t('notifications.device.title'),
    switchLabel: t('notifications.device.switch'),
    on: available && input.on,
    disabled: !available || input.busy,
    footer: input.failure ?? t(footerKey),
    failed: input.failure !== null,
  };
}
