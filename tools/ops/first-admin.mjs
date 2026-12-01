#!/usr/bin/env node
// A new project's FIRST admin: the account document `users/{uid}`, written
// before that person has ever signed in (docs/production-deploy.md §2).
// `setRoles` needs an admin to call it and the rules never let a client
// write `users/{uid}`, so the first one comes from outside the app — from
// this script, run once per project by the owner. Every later role change
// goes through `setRoles`.
//
//   node tools/ops/first-admin.mjs --template > first-admin.json                      # a body to edit
//   node tools/ops/first-admin.mjs --from first-admin.json                            # dry run
//   node tools/ops/first-admin.mjs --from first-admin.json --project <id>             # dry run
//   node tools/ops/first-admin.mjs --from first-admin.json --project <id> --apply     # writes
//
// The file (`first-admin.json` is git-ignored) holds exactly five fields:
//   email, phone (E.164), firstName, lastName, roles
// and the roles must name `admin` or `sysadmin` — any other account is made
// by signing in, and its roles by `setRoles`.
//
// The document is built by the server's own registration code, never a
// second copy: `ProfileEditSystem.registrationProfile` (the one rule for a
// registered profile) and `RegistrationSystem.register` over the stub
// `RegistrationSystem.provision` makes for the e-mail — the body
// `completeRegistration` would leave, with the roles on it.
//
// Why no sign-in comes first: `verifyOtp` finds the account by the
// destination the code was sent to (`findUserByDestination`), and mints the
// session from the stored roles. So the first code asked for at this e-mail
// signs into this account; the Firebase Auth user appears then (the dev
// seed's staff account works the same way). Which is also the risk: WHOEVER
// READS MAIL AT THAT ADDRESS IS THIS ADMIN. The dry run prints the address
// back — read it.
//
// Dry run by default: it reads and writes nothing. --apply needs --project,
// refuses the legacy projects first (before the domain even loads), then
// runs the preflight's P6 (no emulator variable, a real project of this
// product's), and under the application-default credentials
// (`gcloud auth application-default login` first) looks for an account
// already holding the e-mail or the phone:
//   none                       → creates `users/{new id}`;
//   one, exactly this body     → writes nothing;
//   anything else              → refuses, naming the account(s) — it never
//                                edits a standing account: that is
//                                `setRoles`'s, or a console write.
// It then reads the document back and compares it. The write is audited as
// `SYSTEM` / `ADMIN_SDK` once the functions are deployed.
//
// --apply writes to a project: the owner runs it, never an agent session.
// Exits 0 when done (or nothing to do), 1 on a refused body or write, 2 on
// unreadable arguments or a legacy project.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { isLegacyProject, legacyRefusal } from '../release/legacy-projects.mjs';
import { loadSeedDomain } from '../seed/load-domain.mjs';
import { Verdict, checkEnvironment } from '../verify/preflight/preflight.mjs';

export const USAGE =
  'usage: node tools/ops/first-admin.mjs (--template | --from <first-admin.json>) [--project <id> [--apply]]   (a dry run without --apply)';

/** The fields of the file, and no other. */
export const FIELDS = Object.freeze([
  'email',
  'phone',
  'firstName',
  'lastName',
  'roles',
]);

/** What `--template` prints: placeholders, refused as they stand. */
export const TEMPLATE = Object.freeze({
  email: '',
  phone: '+359',
  firstName: '',
  lastName: '',
  roles: ['admin', 'sysadmin'],
});

/** What `--apply` does, given the accounts already holding the contact. */
export const WriteAction = {
  Create: 'CREATE',
  Keep: 'KEEP',
  Refuse: 'REFUSE',
};

/** The arguments, read: `{ ok: true, value }` or `{ ok: false, problem }`. */
export function optionsOf(args) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        from: { type: 'string' },
        project: { type: 'string' },
        apply: { type: 'boolean', default: false },
        template: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    return { ok: false, problem: error.message };
  }
  if (values.help) return { ok: true, value: { ...values } };
  const problems = [];
  if (values.template === (values.from !== undefined)) {
    problems.push(
      'pass exactly one of --template or --from <first-admin.json>',
    );
  }
  if (values.apply && !values.project) {
    problems.push('--apply needs --project <id>');
  }
  if (values.template && (values.apply || values.project)) {
    problems.push('--template prints a body, it never writes');
  }
  return problems.length === 0
    ? { ok: true, value: { ...values } }
    : { ok: false, problem: problems.join('; ') };
}

/** `{ errorCode: 'X', attempted: 'y' }` → `X attempted="y"`. */
function describeError(error) {
  return Object.entries(error)
    .map(([field, value]) =>
      field === 'errorCode' ? value : `${field}=${JSON.stringify(value)}`,
    )
    .join(' ');
}

/**
 * The file's text as the account to write: `{ ok: true, value }` — the flat
 * `User` minus its id, plain JSON — or `{ ok: false, problems }`, one line
 * each. The shape first (the five fields, their types, an e-mail present,
 * `admin` or `sysadmin` among the roles, no role twice), then the server's
 * own registration rule over it.
 */
export function accountOf({ domain, text }) {
  let input;
  try {
    input = JSON.parse(text);
  } catch (error) {
    return { ok: false, problems: [error.message] };
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, problems: ['the file is one JSON object'] };
  }
  const problems = [];
  const keys = Object.keys(input);
  const missing = FIELDS.filter((field) => !keys.includes(field));
  const extra = keys.filter((key) => !FIELDS.includes(key));
  if (missing.length > 0) problems.push(`missing: ${missing.join(', ')}`);
  if (extra.length > 0) problems.push(`not a field: ${extra.join(', ')}`);
  for (const field of ['email', 'phone', 'firstName', 'lastName']) {
    if (field in input && typeof input[field] !== 'string') {
      problems.push(`${field}: a string`);
    }
  }
  if (
    'roles' in input &&
    !(
      Array.isArray(input.roles) &&
      input.roles.every((role) => typeof role === 'string')
    )
  ) {
    problems.push('roles: a list of role tags');
  }
  if (problems.length > 0) return { ok: false, problems };

  const { Role } = domain;
  if (input.email.trim() === '') {
    problems.push('email: the address the sign-in code is sent to');
  }
  if (new Set(input.roles).size !== input.roles.length) {
    problems.push('roles: each role once');
  }
  if (![Role.Admin, Role.Sysadmin].some((role) => input.roles.includes(role))) {
    problems.push(
      `roles: the first admin holds ${Role.Admin} or ${Role.Sysadmin} — any other account is made by signing in, its roles by setRoles`,
    );
  }
  const profile = domain.ProfileEditSystem.registrationProfile(
    { ...input, birthDate: null },
    // The age day judges a birth date only, and this account has none.
    null,
  );
  if (!profile.ok) problems.push(...profile.error.map(describeError));
  if (problems.length > 0) return { ok: false, problems };

  const { id: _id, ...body } = domain.RegistrationSystem.register(
    domain.RegistrationSystem.provision(
      'first-admin',
      domain.ParsedIdentifier.email(profile.value.email),
    ),
    profile.value,
  );
  return { ok: true, value: JSON.parse(JSON.stringify(body)) };
}

/** The root fields whose values differ between two bodies, sorted. */
export function changedKeys(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys
    .filter((key) => !isDeepStrictEqual(before[key], after[key]))
    .sort();
}

/**
 * What `--apply` does. `holders` are the accounts already holding the
 * e-mail or the phone (`{ id, body }`, each once): none → create; one whose
 * body is exactly this one → keep; anything else → refuse, with a line per
 * account.
 */
export function planWrite({ holders, body }) {
  if (holders.length === 0) return { action: WriteAction.Create, lines: [] };
  if (holders.length === 1 && changedKeys(holders[0].body, body).length === 0) {
    return { action: WriteAction.Keep, id: holders[0].id, lines: [] };
  }
  return {
    action: WriteAction.Refuse,
    lines: holders.map(({ id, body: held }) => {
      const contact = ['email', 'phone']
        .filter((field) => held[field] === body[field])
        .join(' and ');
      return `users/${id} already holds this ${contact}; it differs in: ${changedKeys(held, body).join(', ')}`;
    }),
  };
}

/**
 * The script, its effects injected: `loadDomain` (the bundled production
 * domain), `readFile`, `usersFor(projectId, collection)` (a store with
 * `holdersOf(field, value)`, `newId()`, `create(id, body)`, `get(id)` and
 * `close()`), `print` and `warn`. Resolves to the exit code.
 */
export async function firstAdmin({
  args,
  env,
  loadDomain,
  readFile,
  usersFor,
  print,
  warn,
}) {
  const parsed = optionsOf(args);
  if (!parsed.ok) {
    warn(parsed.problem);
    warn(USAGE);
    return 2;
  }
  const options = parsed.value;
  if (options.help) {
    print(USAGE);
    return 0;
  }
  if (options.template) {
    print(JSON.stringify(TEMPLATE, null, 2));
    return 0;
  }
  if (options.project && isLegacyProject(options.project)) {
    warn(legacyRefusal(options.project));
    return 2;
  }

  let text;
  try {
    text = readFile(options.from);
  } catch (error) {
    warn(`${options.from}: ${error.message}`);
    return 1;
  }
  const domain = await loadDomain();
  const account = accountOf({ domain, text });
  if (!account.ok) {
    warn(`# FAIL — ${options.from}: not a first admin`);
    account.problems.forEach((line) => warn(`#   ${line}`));
    return 1;
  }
  const body = account.value;
  const collection = domain.Collections.Users;
  const project = options.project ?? 'your-project-id';

  print(
    `# the first admin of ${project} — a new document in ${collection} (docs/production-deploy.md §2)`,
  );
  print(
    `# roles ${body.roles.join(', ')}; the registered body completeRegistration would leave`,
  );
  print(
    `# WHOEVER READS MAIL AT ${body.email} SIGNS IN AS THIS ACCOUNT — read the address`,
  );
  print(JSON.stringify(body, null, 2));
  if (!options.apply) {
    print(
      '# dry run: nothing was read or written. Re-run with --project <id> --apply to write it.',
    );
    return 0;
  }

  const environment = checkEnvironment({ env, projectId: options.project });
  if (environment.verdict !== Verdict.Pass) {
    warn(`# ${environment.verdict} — ${environment.detail}`);
    environment.lines.forEach((line) => warn(`#   ${line}`));
    return 1;
  }
  const store = await usersFor(options.project, collection);
  try {
    const found = [
      ...(await store.holdersOf('email', body.email)),
      ...(await store.holdersOf('phone', body.phone)),
    ];
    const holders = found.filter(
      (holder, index) =>
        found.findIndex((other) => other.id === holder.id) === index,
    );
    const plan = planWrite({ holders, body });
    let id;
    switch (plan.action) {
      case WriteAction.Keep:
        id = plan.id;
        print(
          `# ${collection}/${id} already holds exactly this body: nothing to write`,
        );
        break;
      case WriteAction.Refuse:
        plan.lines.forEach((line) => warn(line));
        warn(
          'nothing was written: this script never edits a standing account — change its roles with setRoles (the client card’s «Роли» block), or by a console write when no admin exists yet',
        );
        return 1;
      case WriteAction.Create:
        id = store.newId();
        await store.create(id, body);
        print(`# created ${collection}/${id}`);
        break;
      default:
        throw new Error(`unknown write action ${plan.action}`);
    }
    const stored = await store.get(id);
    if (stored === null || changedKeys(stored, body).length > 0) {
      warn(
        `# FAIL — ${collection}/${id}, read back, is not the body written${stored === null ? ': it is absent' : ` (differs in: ${changedKeys(stored, body).join(', ')})`}`,
      );
      return 1;
    }
    print(`# PASS — ${collection}/${id}, read back, is this body`);
    print(
      `# next: ask for a sign-in code at ${body.email}; the first code signs into this account`,
    );
    return 0;
  } finally {
    await store.close();
  }
}

/** `users` in `projectId` through firebase-admin, under the application-default credentials. */
async function liveUsers(projectId, collection) {
  const { applicationDefault, deleteApp, initializeApp } =
    await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const app = initializeApp(
    { credential: applicationDefault(), projectId },
    'creativo-first-admin',
  );
  const users = () => getFirestore(app).collection(collection);
  return {
    holdersOf: async (field, value) => {
      const snap = await users().where(field, '==', value).limit(5).get();
      return snap.docs.map((doc) => ({ id: doc.id, body: doc.data() }));
    },
    newId: () => users().doc().id,
    create: (id, body) => users().doc(id).create(body),
    get: async (id) => {
      const snap = await users().doc(id).get();
      return snap.exists ? snap.data() : null;
    },
    close: () => deleteApp(app),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = await firstAdmin({
    args: process.argv.slice(2),
    env: process.env,
    loadDomain: loadSeedDomain,
    readFile: (path) => readFileSync(resolve(path), 'utf8'),
    usersFor: liveUsers,
    print: (text) => console.log(text),
    warn: (text) => console.error(text),
  });
}
