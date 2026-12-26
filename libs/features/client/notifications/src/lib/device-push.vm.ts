import type { PushSupport } from '@creativo/domains/notifications/components';

/*
 * THIS DEVICE'S SECTION (`docs/designs/notifications.md` §5, Law 10.3) —
 * what the switch above the inbox prints, and which footnote each of the
 * device's push states shows. Filled by `device-push.presenter.ts`; no
 * function lives here.
 */

/** The «Това устройство» section, as it prints. */
export type DevicePushVm = {
  /** «Това устройство». */
  readonly title: string;
  /** The switch row's words, and its accessible name — «Известия». */
  readonly switchLabel: string;
  readonly on: boolean;
  /** Off and still: the device cannot subscribe yet, or a change is under way. */
  readonly disabled: boolean;
  /** The section's footnote: what the switch does, what the device waits on, or what went wrong. */
  readonly footer: string;
  /** The footnote is a failure, said once to a screen reader. */
  readonly failed: boolean;
};

/**
 * Each push state's footnote key — `null` where the section is not drawn
 * at all: a browser that cannot show notices, or a build with push off.
 */
export const devicePushFooterKeys = {
  UNSUPPORTED: null,
  NEEDS_INSTALL: 'notifications.device.needsInstall',
  BLOCKED: 'notifications.device.blocked',
  AVAILABLE: 'notifications.device.available',
} as const satisfies Record<PushSupport, string | null>;
