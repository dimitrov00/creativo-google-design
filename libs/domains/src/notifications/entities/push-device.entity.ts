import type { PushChannel } from '@creativo/domains/notifications/components';
import type {
  PushDeviceId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * `users/{uid}/pushDevices/{id}` — one device an account receives push
 * notices on (`docs/designs/notifications.md` §5). Written by its owner
 * (rules check every field), read by the delivery trigger
 * (`deliverNotice`), deleted when the owner turns the device's switch off,
 * signs out there, is erased — or when the push service answers that it
 * has forgotten the device (404 / 410). The id is a digest of
 * `pushEndpoint`, so re-subscribing the same device rewrites one document.
 * Named `PushDevice` because `PushSubscription` is the DOM's own type.
 *
 * The archetype (Law 6): the id and the subscribe stamp beside the
 * `PushChannel` slice. No `userId`: the path names the owner (D29).
 */
export type PushDevice = {
  readonly id: PushDeviceId;
  readonly subscribedAtUtcMs: UtcEpochMs;
} & PushChannel;
