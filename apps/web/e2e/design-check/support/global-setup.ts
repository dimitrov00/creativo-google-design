import { execSync } from 'node:child_process';
import { workspaceRoot } from '@nx/devkit';
import type { FullConfig } from '@playwright/test';
import type { Role } from '@creativo/domains/identity/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { readStoredBody, seedUserProfile } from '../../support/seed-firestore';
import { browserNowUtcMs, fixSuiteInstant } from '../../support/suite-clock';
import {
  accountFor,
  accountOrigin,
  designCheckRunOf,
  WRITTEN_ACCOUNT_PREFIX,
} from './inputs';

/**
 * THE DESIGN CHECK'S GLOBAL SETUP, web mode only, in the order of the e2e
 * suite's own (`../../support/global-setup.ts`): the run's one instant, the
 * emulators' CLI, the FULL dev seed at the browser's pinned instant (no
 * `--catalog-only`: a checked screen shows realistic data), the account the
 * design check signs in as, and the settle, which then also waits for the
 * `auditProfileChanges` trigger every `users` write starts.
 *
 * It runs the tools as CLIs through its own `execSync` wrapper: the suite's
 * setup exports only its default function, and a `scope:web` project may
 * not import the seed tools. There is no sign-in warm-up: `signInAs` mints a
 * custom token and never calls the sign-in callables.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const { inputs } = designCheckRunOf(config.metadata);
  if (inputs.checkMode !== 'screen') return;
  // The run's one instant, written to `E2E_NOW` for every worker.
  fixSuiteInstant();
  // One line: the CLI the emulators run, or why the run stops here.
  run('node tools/seed/emulator-cli.mjs', 'inherit');
  // The real clock: the settle compares it with the Logging emulator's entries.
  const seededFrom = Date.now();
  run(`node tools/seed-dev-catalog.mjs --now=${browserNowUtcMs()}`, 'ignore');
  const uid = accountFor(inputs);
  if (uid !== null) await prepareAccount(uid, inputs.roles);
  // One line: how long the triggers took to go quiet.
  run(`node tools/seed/settle.mjs --since=${seededFrom}`, 'inherit');
  console.log(
    uid === null
      ? 'design check: signed out'
      : `design check: signed in as ${uid} (${accountOrigin(uid) === 'seed' ? 'seeded' : 'written by the design check'})`,
  );
}

function run(command: string, stdout: 'ignore' | 'inherit'): void {
  execSync(command, {
    cwd: workspaceRoot,
    stdio: ['ignore', stdout, 'inherit'],
  });
}

/** A stored role list, sorted; anything that is not a string is dropped. */
function storedRoles(body: Readonly<Record<string, unknown>>): string[] {
  const roles = body['roles'];
  return Array.isArray(roles)
    ? roles
        .filter((role): role is string => typeof role === 'string')
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    : [];
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  new Set(a).size === new Set(b).size && a.every((role) => b.includes(role));

/**
 * The account `users/<uid>` as the run needs it: stored with exactly the
 * asked roles; never a seeded account overwritten; a new id written bare
 * only when it starts with `design-check-`.
 */
async function prepareAccount(
  uid: string,
  roles: readonly Role[],
): Promise<void> {
  const body = await readStoredBody(Collections.Users, uid);
  if (body !== null) {
    const held = storedRoles(body);
    if (!sameSet(held, roles)) {
      throw new Error(
        `design check: account ${uid} holds roles ${held.join(',') || 'none'}, not ${roles.join(',')}`,
      );
    }
    return;
  }
  if (!uid.startsWith(WRITTEN_ACCOUNT_PREFIX)) {
    throw new Error(
      `design check: ${uid} is not a seeded account; a new DESIGN_CHECK_UID must start with ${WRITTEN_ACCOUNT_PREFIX}`,
    );
  }
  await seedUserProfile(uid, { roles });
}
