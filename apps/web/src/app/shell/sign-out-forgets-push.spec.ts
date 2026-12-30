import { Injector } from '@angular/core';
import { of } from 'rxjs';
import {
  AuthStage,
  Principal,
  Role,
} from '@creativo/domains/identity/components';
import { PushSupport } from '@creativo/domains/notifications/components';
import type { PushDevice } from '@creativo/domains/notifications/entities';
import {
  Locale,
  PushDeviceId,
  Result,
  TenantId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { AuthSessionPorts } from '@creativo/domains/identity/ports';
import {
  FIXTURE_NOW_UTC_MS,
  memoryClockPorts,
} from '@creativo/domains/contracts/testing';
import {
  type ScriptedPushBrowser,
  memoryPushDeviceWritePorts,
  pushChannelInputFixture,
  scriptedPushBrowserPorts,
} from '@creativo/domains/notifications/testing';
import {
  CLOCK_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { signOutForgetsPush } from './sign-out-forgets-push';

/*
 * Signing out forgets this device's push first — and never waits on it.
 */

const GEORGI = UserId.of('u-georgi');
const ENDPOINT = 'https://push.example.test/send/device-a';

function rig(
  options: {
    support?: PushSupport;
    readingAs?: boolean;
    failingDevice?: boolean;
  } = {},
) {
  const browser: ScriptedPushBrowser = {
    support: options.support ?? PushSupport.Available,
    channel: pushChannelInputFixture(ENDPOINT),
    subscribeAnswer: Result.ok(pushChannelInputFixture(ENDPOINT)),
  };
  const devices = new Map<UserId, PushDevice[]>([
    [
      GEORGI,
      [
        {
          id: PushDeviceId.of('d-1'),
          pushEndpoint: ENDPOINT,
          pushP256dh: `B${'A'.repeat(86)}`,
          pushAuth: 'A'.repeat(22),
          pushLocale: Locale.Bg,
          subscribedAtUtcMs: FIXTURE_NOW_UTC_MS,
        },
      ],
    ],
  ]);
  const order: string[] = [];
  const session = {
    observePrincipal: () =>
      of(
        Principal.fromClaims({
          userId: GEORGI,
          claims: {
            tenantId: TenantId.of('t-1'),
            authStage: AuthStage.Active,
            sessionRevision: null,
            roles: [Role.Client],
          },
        }),
      ),
    signOut: async () => {
      order.push('signOut');
      return Result.ok(undefined);
    },
  } as unknown as AuthSessionPorts;
  const deviceWrites = memoryPushDeviceWritePorts(devices);
  const injector = Injector.create({
    providers: [
      {
        provide: PUSH_BROWSER_PORTS,
        useValue: scriptedPushBrowserPorts(browser),
      },
      {
        provide: PUSH_DEVICE_PORTS,
        useValue: options.failingDevice
          ? {
              ...deviceWrites,
              forgetPushDevice: async () => {
                throw new Error('offline');
              },
            }
          : {
              ...deviceWrites,
              forgetPushDevice: async (userId: UserId, endpoint: string) => {
                order.push('forget');
                return deviceWrites.forgetPushDevice(userId, endpoint);
              },
            },
      },
      { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: {
          observeReadAs: () => of(options.readingAs ? { readAs: true } : null),
        },
      },
    ],
  });
  return {
    ports: signOutForgetsPush(session, injector),
    browser,
    devices,
    order,
  };
}

describe('signOutForgetsPush', () => {
  it('forgets this device’s record and subscription, then signs out', async () => {
    const { ports, browser, devices, order } = rig();
    expect(await ports.signOut()).toEqual(Result.ok(undefined));
    expect(order).toEqual(['forget', 'signOut']);
    expect(devices.get(GEORGI)).toEqual([]);
    expect(browser.channel).toBeNull();
  });

  it('does nothing about push where it cannot work', async () => {
    const { ports, browser, order } = rig({ support: PushSupport.Unsupported });
    await ports.signOut();
    expect(order).toEqual(['signOut']);
    expect(browser.channel).not.toBeNull();
  });

  it('leaves a support reader’s own subscription alone', async () => {
    const { ports, browser, order } = rig({ readingAs: true });
    await ports.signOut();
    expect(order).toEqual(['signOut']);
    expect(browser.channel).not.toBeNull();
  });

  it('signs out even when forgetting the device throws', async () => {
    const { ports } = rig({ failingDevice: true });
    expect(await ports.signOut()).toEqual(Result.ok(undefined));
  });
});
