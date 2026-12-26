import { InjectionToken } from '@angular/core';
import type {
  InboxPorts,
  PushBrowserPorts,
  PushDeviceWritePorts,
} from '@creativo/domains/notifications/ports';

/** The signed-in account's inbox (`InboxPorts`). */
export const INBOX_PORTS = new InjectionToken<InboxPorts>('INBOX_PORTS');

/**
 * This browser's push — the service worker's `SwPush`
 * (`browserPushPorts`, `@creativo/infrastructure/browser`): what the device
 * can do, its subscription, and the permission prompt.
 */
export const PUSH_BROWSER_PORTS = new InjectionToken<PushBrowserPorts>(
  'PUSH_BROWSER_PORTS',
);

/** This device's push record, `users/{uid}/pushDevices` (`PushDeviceWritePorts`). */
export const PUSH_DEVICE_PORTS = new InjectionToken<PushDeviceWritePorts>(
  'PUSH_DEVICE_PORTS',
);
