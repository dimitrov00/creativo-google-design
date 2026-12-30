#!/usr/bin/env node
/**
 * The functions half of the build-time flags (R41, §12.1): turns one map of
 * config/feature-flags.json into the `.env` files the Firebase CLI reads for
 * the params in apps/functions/src/lib/flags.ts — and the same environment's
 * App Check mode of config/app-check.json into the ONE string param
 * `APP_CHECK_MODE` (apps/functions/src/lib/app-check.ts; security hardening
 * S-RU-19: OFF | MONITOR | ENFORCE).
 *
 *   node tools/flags/write-functions-env.mjs                   # firebase.json predeploy; project from $GCLOUD_PROJECT
 *   node tools/flags/write-functions-env.mjs --env staging     # a real project's map (default: production)
 *   node tools/flags/write-functions-env.mjs --project demo-creativo-test
 *   node tools/flags/write-functions-env.mjs --project demo-creativo-test --app-check ENFORCE
 *   FLAGS_ENV=staging firebase deploy --only functions --project <staging-id>
 *   CREATIVO_RELEASE=0.4.1 firebase deploy --only functions --project <id>   # the deploy workflows
 *
 * The files land in dist/apps/functions/, the deployed `functions.source`,
 * so this runs AFTER `pnpm nx build functions` (the build wipes the folder):
 *   .env.<projectId>  the chosen map, one `PARAM=true|false` line per flag,
 *                     the chosen environment's `APP_CHECK_MODE=<mode>`, and —
 *                     when the deploy names one — the build's release stamp,
 *                     `CREATIVO_RELEASE=<stamp>` (ADR 2026-11-18 R9: every
 *                     server log line carries it);
 *   .env.local        the development map and mode; the CLI loads it only
 *                     when emulating — LAST, so it wins over .env.<projectId>;
 *   .secret.local     a demo-* project only: a fixed TEST value for every
 *                     secret the functions bind (`EMULATOR_SECRETS`) — the
 *                     CLI reads it only when emulating, `firebase.json`
 *                     never deploys it, and a real project's values live in
 *                     Secret Manager (`firebase functions:secrets:set`).
 *
 * Which map: a demo-* project, or none, only ever gets `development`. A real
 * project gets --env / FLAGS_ENV, else `production` — the map that switches
 * features on last, so a forgotten argument leaves a feature dark, not lit.
 *
 * The App Check override (S-L-2): `--app-check <MODE>` or
 * `CREATIVO_APP_CHECK_MODE` — a name distinct from the param, so a stray
 * shell variable never reaches an in-process run — replaces the mode in
 * BOTH files, for an explicit demo-* project only (the emulator journeys'
 * ENFORCE runs); for any other project it is refused (exit 2), so a deploy
 * can only ever carry the committed manifest's mode.
 *
 * The release stamp (`--release <stamp>` or `CREATIVO_RELEASE`, which the
 * deploy workflows set from `tools/release/release-stamp.mjs`) is written
 * as given when it has a stamp's shape, and refused (exit 1) otherwise;
 * without one the line is absent and the functions log `release`-less.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = resolve(here, '..', '..');
export const MANIFEST_PATH = join(WORKSPACE_ROOT, 'config/feature-flags.json');
/** The App Check switch per environment (security hardening S-RU-19, S-L-1). */
export const APP_CHECK_MANIFEST_PATH = join(
  WORKSPACE_ROOT,
  'config/app-check.json',
);
export const FUNCTIONS_DIST = join(WORKSPACE_ROOT, 'dist/apps/functions');

export const ENVIRONMENTS = ['development', 'staging', 'production'];
const DEPLOYABLE = ['staging', 'production'];

/** Same shape the domain's keys follow: dotted, camelCase segments. */
const KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;
/** The CLI refuses these in any .env (firebase-tools functions/env.js). */
const RESERVED_PREFIXES = ['X_GOOGLE_', 'FIREBASE_', 'EXT_'];

/** The param the App Check mode is written to — `defineString('APP_CHECK_MODE')`. */
export const APP_CHECK_PARAM = 'APP_CHECK_MODE';

/** The env line the release stamp is written to — `apps/functions/src/lib/release.ts` reads it. */
export const RELEASE_PARAM = 'CREATIVO_RELEASE';
/** A stamp's shape: the functions' and the web's one rule — word characters, `.`, `+`, `-`, at most 64. */
export const RELEASE_SHAPE = /^[\w.+-]{1,64}$/;
/**
 * The modes, as `AppCheckMode` (`@creativo/domains/<owner>/primitives`) spells them — a Node
 * script cannot import the TypeScript dictionary; the parity spec holds the
 * two equal.
 */
export const APP_CHECK_MODES = ['OFF', 'MONITOR', 'ENFORCE'];

/** `loyalty.selfView` → `LOYALTY_SELF_VIEW`, the name `defineBoolean` reads. */
export function paramNameOf(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replaceAll('.', '_')
    .toUpperCase();
}

/**
 * Every problem at once, as sentences. The domain parse (`FeatureFlags`)
 * knows which keys exist; this knows the file's shape, and that the maps
 * agree, so no environment silently lacks a flag.
 */
export function manifestErrors(manifest) {
  if (!isPlainObject(manifest)) return ['the manifest is not a JSON object'];
  const errors = [];
  const envs = Object.keys(manifest);
  for (const env of envs) {
    if (!ENVIRONMENTS.includes(env))
      errors.push(`unknown environment "${env}"`);
  }
  for (const env of ENVIRONMENTS) {
    if (!(env in manifest)) errors.push(`missing environment "${env}"`);
    else if (!isPlainObject(manifest[env]))
      errors.push(`"${env}" is not an object`);
  }
  if (errors.length > 0) return errors;

  const reference = Object.keys(manifest.development);
  for (const env of ENVIRONMENTS) {
    const map = manifest[env];
    for (const [key, value] of Object.entries(map)) {
      if (!KEY_PATTERN.test(key))
        errors.push(`${env}: "${key}" is not a dotted flag key`);
      else if (
        RESERVED_PREFIXES.some((p) => paramNameOf(key).startsWith(p)) ||
        paramNameOf(key) === APP_CHECK_PARAM ||
        paramNameOf(key) === RELEASE_PARAM
      )
        errors.push(`${env}: "${key}" maps to a reserved env name`);
      if (typeof value !== 'boolean')
        errors.push(`${env}: "${key}" must be true or false`);
      if (!reference.includes(key))
        errors.push(`${env}: "${key}" is missing from development`);
    }
    for (const key of reference) {
      if (!(key in map)) errors.push(`${env}: "${key}" is missing`);
    }
  }
  return errors;
}

/**
 * Every problem of config/app-check.json at once, as sentences: exactly the
 * three environments, each one of the three modes.
 */
export function appCheckManifestErrors(manifest) {
  if (!isPlainObject(manifest)) return ['the manifest is not a JSON object'];
  const errors = [];
  for (const env of Object.keys(manifest)) {
    if (!ENVIRONMENTS.includes(env))
      errors.push(`unknown environment "${env}"`);
  }
  for (const env of ENVIRONMENTS) {
    if (!(env in manifest)) errors.push(`missing environment "${env}"`);
    else if (!APP_CHECK_MODES.includes(manifest[env]))
      errors.push(`${env}: must be one of ${APP_CHECK_MODES.join(', ')}`);
  }
  return errors;
}

/**
 * The App Check mode one run writes: the chosen environment's, unless an
 * override is given — honoured for an explicit demo-* project only, and
 * only when it is a mode. Throws (with `exitCode` 2 for a real project)
 * rather than ever writing a mode the manifest does not hold for it.
 */
export function appCheckModeOf({ manifest, environment, override, projectId }) {
  if (override === undefined || override === '') return manifest[environment];
  if (!projectId || !projectId.startsWith('demo-')) {
    throw Object.assign(
      new Error(
        `the App Check override is for a demo-* project only (project "${projectId}"); a deploy carries config/app-check.json`,
      ),
      { exitCode: 2 },
    );
  }
  if (!APP_CHECK_MODES.includes(override)) {
    throw new Error(
      `the App Check override must be one of ${APP_CHECK_MODES.join(', ')} (got "${override}")`,
    );
  }
  return override;
}

/**
 * The emulator's secret values (`.secret.local`) — one fixed, public TEST
 * value per secret the functions bind, so an emulated function never asks
 * Secret Manager: the key walk-in record ids are keyed by (OR-26,
 * `WALKIN_ID_KEY`) and the key a callable's outcome line digests its input
 * under (audit-hardening WS-4.2, `LOG_DIGEST_KEY`), both bound in
 * `apps/functions/src/main.ts`. Never a real key.
 */
export const EMULATOR_SECRETS = Object.freeze({
  WALKIN_ID_KEY: 'emulator-walkin-id-key-not-secret',
  STAFF_INVITE_ID_KEY: 'emulator-staff-invite-id-key-not-secret',
  LOG_DIGEST_KEY: 'emulator-log-digest-key-not-secret',
  // The login-OTP sender's settings: bound to requestOtpChallenge, never
  // read under the emulator (the console sender answers there).
  OTP_POSTMARK_TOKEN: 'emulator-otp-postmark-token-never-sent',
  OTP_EMAIL_FROM: 'codes@auth.example.invalid',
  // The notices' sender settings: bound to deliverNotice, never read under
  // the emulator (the console senders answer there).
  PUSH_VAPID_PRIVATE_KEY: 'off',
  NOTICE_POSTMARK_TOKEN: 'off',
  NOTICE_EMAIL_FROM: 'visits@notices.example.invalid',
  APP_ORIGIN: 'http://localhost:4200',
});

export function isDemoProject(projectId) {
  return !projectId || projectId.startsWith('demo-');
}

/** Throws on a request that could light a real project with the wrong map. */
export function chooseEnvironment({ projectId, requested }) {
  if (isDemoProject(projectId)) return 'development';
  if (requested === undefined || requested === '') return 'production';
  if (!DEPLOYABLE.includes(requested)) {
    throw new Error(
      `--env must be ${DEPLOYABLE.join(' or ')} for project "${projectId}" (got "${requested}")`,
    );
  }
  return requested;
}

export function renderEnv(map, environment, appCheckMode, release = null) {
  const lines = Object.entries(map).map(
    ([key, value]) => `${paramNameOf(key)}=${value}`,
  );
  return [
    `# Generated from config/feature-flags.json and config/app-check.json (${environment}) by tools/flags/write-functions-env.mjs. Do not edit.`,
    ...lines,
    `${APP_CHECK_PARAM}=${appCheckMode}`,
    ...(release === null ? [] : [`${RELEASE_PARAM}=${release}`]),
    '',
  ].join('\n');
}

/** The stamp one run writes: `null` when none is given, the stamp when it has a stamp's shape; throws otherwise. */
export function releaseOf(requested) {
  if (requested === undefined || requested === '') return null;
  if (!RELEASE_SHAPE.test(requested)) {
    throw new Error(
      `the release stamp must be word characters, dots, + and - (at most 64), got ${JSON.stringify(requested)}`,
    );
  }
  return requested;
}

export function renderSecrets(secrets) {
  return [
    '# Emulator-only TEST secrets, written by tools/flags/write-functions-env.mjs. Never deployed; do not edit.',
    ...Object.entries(secrets).map(([name, value]) => `${name}=${value}`),
    '',
  ].join('\n');
}

/** Returns what it wrote; throws before writing anything when the input is bad. */
export function writeFunctionsEnv({
  manifest,
  appCheckManifest,
  appCheckOverride,
  projectId,
  requested,
  release: requestedRelease,
  outDir,
}) {
  const errors = manifestErrors(manifest);
  if (errors.length > 0) {
    throw new Error(`config/feature-flags.json: ${errors.join('; ')}`);
  }
  const appCheckErrors = appCheckManifestErrors(appCheckManifest);
  if (appCheckErrors.length > 0) {
    throw new Error(`config/app-check.json: ${appCheckErrors.join('; ')}`);
  }
  const environment = chooseEnvironment({ projectId, requested });
  const release = releaseOf(requestedRelease);
  const appCheckMode = appCheckModeOf({
    manifest: appCheckManifest,
    environment,
    override: appCheckOverride,
    projectId,
  });
  // The emulator loads .env.local LAST (firebase-tools functions/env.js), so
  // an override must land there too or an ENFORCE run silently stays MONITOR.
  const localAppCheckMode = appCheckModeOf({
    manifest: appCheckManifest,
    environment: 'development',
    override: appCheckOverride,
    projectId,
  });
  if (!existsSync(outDir)) {
    throw new Error(
      `${outDir} does not exist; run \`pnpm nx build functions\` first`,
    );
  }

  const files = [];
  if (projectId) {
    const path = join(outDir, `.env.${projectId}`);
    writeFileSync(
      path,
      renderEnv(manifest[environment], environment, appCheckMode, release),
    );
    files.push(path);
  }
  const local = join(outDir, '.env.local');
  writeFileSync(
    local,
    renderEnv(manifest.development, 'development', localAppCheckMode),
  );
  files.push(local);
  // The emulator's secrets — only for a project that can only ever be
  // emulated (an explicit demo-*), never beside a real project's build.
  if (projectId && projectId.startsWith('demo-')) {
    const secrets = join(outDir, '.secret.local');
    writeFileSync(secrets, renderSecrets(EMULATOR_SECRETS));
    files.push(secrets);
  }
  return { environment, appCheckMode, release, files };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function main() {
  const argv = process.argv.slice(2);
  const projectId =
    argValue(argv, '--project') ?? process.env['GCLOUD_PROJECT'] ?? '';
  const requested = argValue(argv, '--env') ?? process.env['FLAGS_ENV'];
  const appCheckOverride =
    argValue(argv, '--app-check') ?? process.env['CREATIVO_APP_CHECK_MODE'];
  const release = argValue(argv, '--release') ?? process.env[RELEASE_PARAM];
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const appCheckManifest = JSON.parse(
    readFileSync(APP_CHECK_MANIFEST_PATH, 'utf8'),
  );
  const {
    environment,
    appCheckMode,
    release: written,
    files,
  } = writeFunctionsEnv({
    manifest,
    appCheckManifest,
    appCheckOverride,
    projectId,
    requested,
    release,
    outDir: FUNCTIONS_DIST,
  });
  console.log(
    `flags: ${environment} map, App Check ${appCheckMode}, release ${written ?? '(none)'} → ${files.map((f) => relative(WORKSPACE_ROOT, f)).join(', ')}`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    main();
  } catch (error) {
    console.error(`flags: ${error.message}`);
    process.exit(error.exitCode ?? 1);
  }
}
