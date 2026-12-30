import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import type { BrowserContext } from '@playwright/test';
import type { NoticeDeliverySystem } from '@creativo/domains/notifications/systems';

/**
 * OR-31 keeps the Hosting smoke free of service workers. Serve the pinned
 * production worker on its own ephemeral loopback port instead. Its clients
 * are real. Replace only the OS display and user-activation-gated window
 * opening, then give Playwright the in-app path chosen by Angular itself.
 */
export async function closedAppPush(
  context: BrowserContext,
  payload: ReturnType<typeof NoticeDeliverySystem.pushPayload>,
) {
  const script = readFileSync(
    join(workspaceRoot, 'node_modules/@angular/service-worker/ngsw-worker.js'),
  );
  const server = createServer((request, response) => {
    if (request.url === '/ngsw-worker.js') {
      response
        .writeHead(200, { 'Content-Type': 'text/javascript' })
        .end(script);
    } else if (request.url?.startsWith('/ngsw.json')) {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify({
          configVersion: 1,
          timestamp: 1,
          index: '/index.html',
          assetGroups: [],
          dataGroups: [],
          hashTable: {},
          navigationUrls: [],
        }),
      );
    } else {
      response
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end('<!doctype html>');
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('No worker port');
    const origin = 'http://127.0.0.1:' + address.port;
    const installer = await context.newPage();
    await installer.goto(origin);
    const [worker] = await Promise.all([
      context.waitForEvent('serviceworker'),
      installer.evaluate(async () => {
        await navigator.serviceWorker.register('/ngsw-worker.js');
        await navigator.serviceWorker.ready;
      }),
    ]);
    await installer.close();
    const tap = await worker.evaluate(async (data) => {
      const scope = globalThis as unknown as {
        registration: ServiceWorkerRegistration;
        clients: { matchAll(options: { type: 'window' }): Promise<unknown[]> };
      };
      const windows = await scope.clients.matchAll({ type: 'window' });
      const opened: string[] = [];
      const shown: { title: string; options: NotificationOptions }[] = [];
      let closed = false;
      Object.defineProperty(scope.registration, 'showNotification', {
        configurable: true,
        value: async (title: string, options: NotificationOptions) => {
          shown.push({ title, options });
        },
      });
      Object.defineProperty(scope.clients, 'openWindow', {
        configurable: true,
        value: async (url: string) => {
          opened.push(url);
          return null;
        },
      });
      async function deliver(name: string, fields: object) {
        const pending: Promise<unknown>[] = [];
        dispatchEvent(
          Object.assign(new Event(name), fields, {
            waitUntil: (work: Promise<unknown>) => pending.push(work),
          }),
        );
        await Promise.all(pending);
      }
      try {
        await deliver('push', { data: { json: () => data } });
        const notice = shown[0];
        if (!notice) throw new Error('Angular did not display the offer');
        await deliver('notificationclick', {
          action: '',
          notification: {
            title: notice.title,
            ...notice.options,
            close: () => {
              closed = true;
            },
          },
        });
        return { windows: windows.length, opened, closed, shown };
      } finally {
        Reflect.deleteProperty(scope.registration, 'showNotification');
        Reflect.deleteProperty(scope.clients, 'openWindow');
        await scope.registration.unregister();
      }
    }, payload);
    const target = new URL(tap.opened[0] ?? '');
    if (target.origin !== origin || target.pathname !== '/book') {
      throw new Error('Offer did not open local booking');
    }
    return { ...tap, path: target.pathname + target.search };
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
