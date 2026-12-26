import { PushSupport } from '@creativo/domains/notifications/components';
import type { PushDevice } from '@creativo/domains/notifications/entities';
import { NoticeError } from '@creativo/domains/notifications/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  Locale,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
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
  type DevicePushPorts,
  refreshDevicePush,
  turnDevicePushOff,
  turnDevicePushOn,
} from './device-push.pipeline';

/*
 * This device's switch, over a scripted browser and an in-memory record:
 * what turning it on stores, what turning it off forgets, and what the
 * page's entry keeps current.
 */

const GEORGI = UserId.of('u-georgi');
const ENDPOINT = 'https://push.example.test/send/device-a';

function rig(script: Partial<ScriptedPushBrowser> = {}) {
  const browser: ScriptedPushBrowser = {
    support: PushSupport.Available,
    channel: null,
    subscribeAnswer: Result.ok(pushChannelInputFixture(ENDPOINT)),
    ...script,
  };
  const devices = new Map<UserId, PushDevice[]>();
  const ports: DevicePushPorts = {
    ...scriptedPushBrowserPorts(browser),
    ...memoryPushDeviceWritePorts(devices),
    ...memoryClockPorts(),
  };
  return { browser, devices, ports };
}

describe('turnDevicePushOn', () => {
  it('subscribes the browser and stores what it answered, in the app’s language', async () => {
    const { ports, devices, browser } = rig();
    expect(await turnDevicePushOn(ports)(GEORGI)).toEqual(Result.ok(undefined));
    expect(browser.channel).not.toBeNull();
    expect(devices.get(GEORGI)).toEqual([
      expect.objectContaining({
        pushEndpoint: ENDPOINT,
        pushLocale: Locale.Bg,
        subscribedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
  });

  it('answers the browser’s refusal and stores nothing', async () => {
    const { ports, devices } = rig({
      subscribeAnswer: Result.err(NoticeError.pushBlocked()),
    });
    expect(await turnDevicePushOn(ports)(GEORGI)).toEqual(
      Result.err(NoticeError.pushBlocked()),
    );
    expect(devices.size).toBe(0);
  });

  it('undoes a subscription it cannot store — a channel the guard refuses', async () => {
    const { ports, devices, browser } = rig({
      subscribeAnswer: Result.ok({
        ...pushChannelInputFixture(ENDPOINT),
        endpoint: 'http://push.example.test/plain',
      }),
    });
    expect(await turnDevicePushOn(ports)(GEORGI)).toEqual(
      Result.err(NoticeError.pushDeviceInvalid('pushEndpoint')),
    );
    expect(browser.channel).toBeNull();
    expect(devices.size).toBe(0);
  });

  it('undoes the subscription when the record’s write fails', async () => {
    const { ports, browser } = rig();
    const failing: DevicePushPorts = {
      ...ports,
      savePushDevice: async () => Result.err(RepositoryError.unavailable()),
    };
    expect(await turnDevicePushOn(failing)(GEORGI)).toEqual(
      Result.err(RepositoryError.unavailable()),
    );
    expect(browser.channel).toBeNull();
  });
});

describe('turnDevicePushOff', () => {
  it('forgets this device’s record, then unsubscribes the browser', async () => {
    const { ports, devices, browser } = rig();
    await turnDevicePushOn(ports)(GEORGI);
    await turnDevicePushOff(ports)(GEORGI);
    expect(devices.get(GEORGI)).toEqual([]);
    expect(browser.channel).toBeNull();
  });

  it('unsubscribes even when the record cannot be deleted — the push service’s 410 forgets it later', async () => {
    const { ports, browser } = rig({
      channel: pushChannelInputFixture(ENDPOINT),
    });
    const offline: DevicePushPorts = {
      ...ports,
      forgetPushDevice: async () => Result.err(RepositoryError.unavailable()),
    };
    await turnDevicePushOff(offline)(GEORGI);
    expect(browser.channel).toBeNull();
  });

  it('has nothing to forget on a browser with no subscription', async () => {
    const { ports, devices } = rig();
    await turnDevicePushOff(ports)(GEORGI);
    expect(devices.size).toBe(0);
  });
});

describe('refreshDevicePush', () => {
  it('answers off, and writes nothing, for a browser with no subscription', async () => {
    const { ports, devices } = rig();
    expect(await refreshDevicePush(ports)(GEORGI)).toEqual(Result.ok(false));
    expect(devices.size).toBe(0);
  });

  it('stores a subscribed device afresh — the language it is used in now', async () => {
    const { ports, devices } = rig({
      channel: pushChannelInputFixture(ENDPOINT, 'en'),
    });
    expect(await refreshDevicePush(ports)(GEORGI)).toEqual(Result.ok(true));
    expect(devices.get(GEORGI)).toEqual([
      expect.objectContaining({
        pushEndpoint: ENDPOINT,
        pushLocale: Locale.En,
      }),
    ]);
  });

  it('keeps one record however often the page is entered', async () => {
    const { ports, devices } = rig({
      channel: pushChannelInputFixture(ENDPOINT),
    });
    await refreshDevicePush(ports)(GEORGI);
    await refreshDevicePush(ports)(GEORGI);
    expect(devices.get(GEORGI)).toHaveLength(1);
  });
});
