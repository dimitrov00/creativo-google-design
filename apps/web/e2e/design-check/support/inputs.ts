import { Role, Roles } from '@creativo/domains/identity/components';
import type { Step } from './steps';

/**
 * THE DESIGN CHECK'S INPUTS, as pure functions: the environment variables
 * read and checked once, the account a run signs in as, and the name of a
 * run's folder. No Node or Playwright import at run time, so the unit spec
 * (`apps/web/src/testing/design-check-support.spec.ts`) loads this file as
 * it is. The config, the global setup and teardown and the sequence call it.
 */

/** The app a design check opens. */
export type DesignCheckApp = 'web' | 'showcase';

/** What a run checks: one app's screen, or the design check itself. */
export type DesignCheckMode = DesignCheckApp | 'self-test';

/**
 * `DESIGN_CHECK_STEPS`: unset (`missing`), `none` (the page has no
 * interaction), or a steps file, relative to the workspace root unless it is
 * absolute.
 */
export type StepsInput = 'missing' | 'none' | { readonly file: string };

/** One screen of one app, as the variables name it. */
export interface ScreenInputs {
  readonly checkMode: 'screen';
  readonly app: DesignCheckApp;
  /** The page's path from the app's root, with its query; always starts with `/`. */
  readonly path: string;
  /** The roles to sign in with, each once, sorted; empty is signed out. */
  readonly roles: readonly Role[];
  readonly uid: string | null;
  readonly steps: StepsInput;
  /** A selector visible once the page has drawn, when the default does not fit. */
  readonly ready: string | null;
}

export type DesignCheckInputs =
  { readonly checkMode: 'self-test' } | ScreenInputs;

/** The environment as `process.env` holds it. */
export type DesignCheckEnv = Readonly<Record<string, string | undefined>>;

const APP_MESSAGE =
  'DESIGN_CHECK_APP must be web or showcase: run pnpm design:check, pnpm design:check:showcase or pnpm design:check:self-test';

const ALL_ROLES = Object.values(Role).join(', ');

/** Plain code-unit order, the same on every machine. */
const byCodeUnit = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/**
 * Reads and checks the variables. Each is trimmed; a broken rule throws an
 * `Error` whose message names the variable and the rule.
 */
export function parseDesignCheckInputs(env: DesignCheckEnv): DesignCheckInputs {
  const read = (name: string): string => (env[name] ?? '').trim();

  const selfTest = read('DESIGN_CHECK_SELF_TEST');
  if (selfTest === '1') return { checkMode: 'self-test' };
  if (selfTest !== '') {
    throw new Error(
      `DESIGN_CHECK_SELF_TEST must be 1 or unset, not "${selfTest}"`,
    );
  }

  const app = read('DESIGN_CHECK_APP');
  if (app !== 'web' && app !== 'showcase') throw new Error(APP_MESSAGE);

  const rawPath = read('DESIGN_CHECK_PATH');
  if (rawPath === '') {
    throw new Error(
      'DESIGN_CHECK_PATH is required: the page’s path from the app’s root, such as /staff/schedule',
    );
  }
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  const named = [
    ...new Set(
      read('DESIGN_CHECK_ROLES')
        .split(',')
        .map((role) => role.trim())
        .filter((role) => role !== ''),
    ),
  ].sort(byCodeUnit);
  const roles: Role[] = [];
  for (const role of named) {
    if (!Roles.isRole(role)) {
      throw new Error(
        `DESIGN_CHECK_ROLES: "${role}" is not a role; the roles are ${ALL_ROLES}`,
      );
    }
    roles.push(role);
  }
  if (app === 'showcase' && roles.length > 0) {
    throw new Error(
      'DESIGN_CHECK_ROLES must be empty for the showcase, which has no sign-in',
    );
  }

  const uid = read('DESIGN_CHECK_UID');
  if (uid !== '' && app === 'showcase') {
    throw new Error(
      'DESIGN_CHECK_UID is for the web app only: the showcase has no sign-in',
    );
  }
  if (uid !== '' && roles.length === 0) {
    throw new Error(
      'DESIGN_CHECK_UID needs DESIGN_CHECK_ROLES: the roles the account holds',
    );
  }

  const stepsText = read('DESIGN_CHECK_STEPS');
  const steps: StepsInput =
    stepsText === ''
      ? 'missing'
      : stepsText === 'none'
        ? 'none'
        : { file: stepsText };

  const ready = read('DESIGN_CHECK_READY');
  if (ready !== '' && app === 'showcase') {
    throw new Error(
      'DESIGN_CHECK_READY is for the web app only: the showcase waits for its own h1 and theme',
    );
  }
  return {
    checkMode: 'screen',
    app,
    path,
    roles,
    uid: uid === '' ? null : uid,
    steps,
    ready: ready === '' ? null : ready,
  };
}

/**
 * The seed's regular client, `[client]` (`tools/seed/fixtures/book.fixtures.ts`
 * declares it; `clientUserBody` in `tools/seed/fixtures/users.fixtures.ts`
 * stores it). A literal: a `scope:web` project may not import the seed tools.
 */
const SEED_CLIENT_UID = 'dev-client-1';

/**
 * The seed's staff account, `[barber, admin]` (`STAFF_ACCOUNT_UID` and
 * `staffAccountBody` in `tools/seed/fixtures/users.fixtures.ts`).
 */
const SEED_STAFF_UID = 'dev-staff-ivan';

/** The prefix of every account the design check writes itself. */
export const WRITTEN_ACCOUNT_PREFIX = 'design-check-';

/**
 * The account a screen is checked as, or `null` signed out: the UID when
 * one is given; else the seed's client for exactly `client`, the seed's
 * staff account for exactly `admin` and `barber`, and otherwise a bare
 * `design-check-<roles>` profile the global setup writes (no role value
 * contains `-`).
 */
export function accountFor(inputs: ScreenInputs): string | null {
  if (inputs.roles.length === 0) return null;
  if (inputs.uid !== null) return inputs.uid;
  const roles = [...inputs.roles].sort(byCodeUnit);
  if (roles.length === 1 && roles[0] === Role.Client) return SEED_CLIENT_UID;
  if (
    roles.length === 2 &&
    roles[0] === Role.Admin &&
    roles[1] === Role.Barber
  ) {
    return SEED_STAFF_UID;
  }
  return `${WRITTEN_ACCOUNT_PREFIX}${roles.join('-')}`;
}

/**
 * Who made an account: the design check, for an id that starts with
 * `design-check-` (every run starts on empty emulators), else the seed.
 */
export function accountOrigin(uid: string): 'seed' | 'written' {
  return uid.startsWith(WRITTEN_ACCOUNT_PREFIX) ? 'written' : 'seed';
}

/** An instant as `YYYYMMDDTHHmmssZ`, in UTC. */
export function utcStamp(epochMs: number): string {
  return new Date(epochMs)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * A run's folder name: `self-test-<stamp>`, or `<app>-<slug>-<stamp>`, where
 * the slug is the path without its leading `/`, every character but an
 * ASCII letter, a digit, `.`, `_` and `-` turned into `-`, runs of `-`
 * collapsed and the ends trimmed (`/` gives `root`).
 */
export function runFolderName(
  mode: DesignCheckMode,
  path: string,
  stamp: string,
): string {
  if (mode === 'self-test') return `self-test-${stamp}`;
  const slug = path
    .replace(/^\//, '')
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${mode}-${slug === '' ? 'root' : slug}-${stamp}`;
}

/**
 * A run as the config read it, once: the inputs, the steps of the file they
 * name (`missing` when `DESIGN_CHECK_STEPS` is unset) and the run folder,
 * absolute. The config hands it to the tests and to the global setup and
 * teardown as `metadata[METADATA_KEY]`, so the steps are checked before any
 * page opens and every process names the same folder.
 */
export interface DesignCheckRun {
  readonly inputs: DesignCheckInputs;
  readonly steps: readonly Step[] | 'none' | 'missing';
  readonly runFolder: string;
}

/** The config's `metadata` key that holds the run. */
export const METADATA_KEY = 'designCheck';

/** The run the config put in its `metadata`. */
export function designCheckRunOf(
  metadata: Readonly<Record<string, unknown>>,
): DesignCheckRun {
  const run = metadata[METADATA_KEY];
  if (typeof run !== 'object' || run === null) {
    throw new Error(
      'design check: the config holds no run; start it with pnpm design:check, pnpm design:check:showcase or pnpm design:check:self-test',
    );
  }
  return run as DesignCheckRun;
}
