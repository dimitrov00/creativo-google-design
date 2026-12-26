import {
  Injectable,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  CLOCK_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { AccountStateService } from '@creativo/features/session';
import { Principal } from '@creativo/domains/identity/components';
import { PushSupport } from '@creativo/domains/notifications/components';
import {
  type DevicePushError,
  type DevicePushPorts,
  refreshDevicePush,
  turnDevicePushOff,
  turnDevicePushOn,
} from '@creativo/domains/notifications/pipelines';
import type { UserId } from '@creativo/domains/foundation/primitives';

/**
 * THIS DEVICE'S SWITCH (`docs/designs/notifications.md` §5) — whether the
 * device the inbox is open on receives push notices. Provided by the page:
 * it reads the browser on entry, keeps a subscribed device's record current
 * (`refreshDevicePush`), and turns it on and off. The decisions are the
 * pipelines'; the store holds what they answered.
 */
@Injectable()
export class DevicePushStore {
  private readonly browser = inject(PUSH_BROWSER_PORTS);
  private readonly ports: DevicePushPorts = {
    ...this.browser,
    ...inject(PUSH_DEVICE_PORTS),
    ...inject(CLOCK_PORTS),
  };
  private readonly principal = inject(AccountStateService).principal;
  /** The app is not stable while the browser or the record is being asked. */
  private readonly pending = inject(PendingTasks);

  /** What this browser can do about push — read on entry, again after a refusal. */
  readonly support = signal<PushSupport>(this.browser.readPushSupport());
  /** The device receives notices — shown at once when the switch is flipped, put back if it failed. */
  readonly on = signal(false);
  /** A change (or the entry's read) is under way: the switch waits. */
  readonly busy = signal(false);
  /** The last change's failure; `null` when none. */
  readonly error = signal<DevicePushError | null>(null);

  private readonly owner = computed<UserId | null>(() => {
    const principal = this.principal();
    return Principal.isActive(principal) ? principal.userId : null;
  });

  constructor() {
    this.pending.run(() => this.enter());
  }

  /** The entry: a subscribed device is on, and its record stored afresh. */
  private async enter(): Promise<void> {
    const owner = this.owner();
    if (owner === null || this.support() !== PushSupport.Available) return;
    this.busy.set(true);
    const answer = await refreshDevicePush(this.ports)(owner);
    this.on.set(answer.ok && answer.value);
    this.busy.set(false);
  }

  /** The switch, flipped to `next`. */
  set(next: boolean): void {
    this.pending.run(() => this.flip(next));
  }

  private async flip(next: boolean): Promise<void> {
    const owner = this.owner();
    if (owner === null || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.on.set(next);
    if (next) {
      const answer = await turnDevicePushOn(this.ports)(owner);
      if (!answer.ok) {
        this.on.set(false);
        // A «no» blocks the browser: the section says so, not the error.
        this.support.set(this.browser.readPushSupport());
        if (this.support() === PushSupport.Available)
          this.error.set(answer.error);
      }
    } else {
      await turnDevicePushOff(this.ports)(owner);
    }
    this.busy.set(false);
  }
}
