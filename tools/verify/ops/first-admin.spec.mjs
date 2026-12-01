// tools/ops/first-admin.mjs — the account a new project's first admin signs
// into (docs/production-deploy.md §2): built by the server's own
// registration code, dry by default, and on --apply a create, a no-op or a
// refusal — never an edit of a standing account.
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { LEGACY_PROJECT_IDS } from '../../release/legacy-projects.mjs';
import { loadSeedDomain } from '../../seed/load-domain.mjs';
import {
  FIELDS,
  TEMPLATE,
  WriteAction,
  accountOf,
  firstAdmin,
  optionsOf,
  planWrite,
} from '../../ops/first-admin.mjs';

let domain;
before(async () => {
  domain = await loadSeedDomain();
});

/** A file the script admits. */
const INPUT = Object.freeze({
  email: '  Owner@Example.com ',
  phone: '+35943012399',
  firstName: ' Мария ',
  lastName: 'Петрова',
  roles: ['admin', 'sysadmin'],
});
const FILE = 'first-admin.json';
const fileOf = (input) => ({ [FILE]: JSON.stringify(input) });

/** The body the script writes for {@link INPUT}. */
const bodyOf = (input = INPUT) => {
  const account = accountOf({ domain, text: JSON.stringify(input) });
  assert.equal(account.ok, true, account.problems?.join('; '));
  return account.value;
};

/** The users collection in memory; `calls` records every write. */
function memoryStore(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const calls = [];
  return {
    calls,
    docs,
    holdersOf: async (field, value) =>
      [...docs]
        .filter(([, body]) => body[field] === value)
        .map(([id, body]) => ({ id, body: structuredClone(body) })),
    newId: () => 'new-uid',
    create: async (id, body) => {
      calls.push(['create', id]);
      if (docs.has(id)) throw new Error('ALREADY_EXISTS');
      docs.set(id, structuredClone(body));
    },
    get: async (id) => (docs.has(id) ? structuredClone(docs.get(id)) : null),
    close: async () => calls.push(['close']),
  };
}

/** One run of the script: its exit code, what it printed and warned, and whether it opened a store. */
async function run(
  args,
  { store = memoryStore(), env = {}, files = fileOf(INPUT) } = {},
) {
  const out = [];
  const err = [];
  let opened = null;
  let loaded = false;
  const code = await firstAdmin({
    args,
    env,
    loadDomain: async () => {
      loaded = true;
      return domain;
    },
    readFile: (path) => {
      if (!(path in files)) throw new Error('ENOENT');
      return files[path];
    },
    usersFor: async (projectId, collection) => {
      opened = { projectId, collection };
      return store;
    },
    print: (line) => out.push(line),
    warn: (line) => err.push(line),
  });
  return {
    code,
    out: out.join('\n'),
    err: err.join('\n'),
    opened,
    loaded,
    store,
  };
}

const APPLY = ['--from', FILE, '--project', 'creativo-v2-staging', '--apply'];

describe('tools/ops/first-admin.mjs — the first admin’s account (docs/production-deploy.md §2)', () => {
  it('takes exactly one source, and writes only with a project and --apply', () => {
    assert.equal(optionsOf(['--template']).ok, true);
    assert.equal(optionsOf(['--from', FILE]).ok, true);
    assert.equal(optionsOf(['--from', FILE, '--project', 'p']).ok, true);
    for (const bad of [
      [],
      ['--template', '--from', FILE],
      ['--from', FILE, '--apply'],
      ['--template', '--project', 'p'],
      ['--template', '--project', 'p', '--apply'],
      ['--from', FILE, '--unknown'],
    ]) {
      assert.equal(optionsOf(bad).ok, false, bad.join(' '));
    }
  });

  it('prints a template of the five fields, which is refused until it is filled in', async () => {
    const template = await run(['--template']);
    assert.equal(template.code, 0);
    assert.equal(template.loaded, false);
    assert.deepEqual(JSON.parse(template.out), TEMPLATE);
    assert.deepEqual(Object.keys(TEMPLATE), [...FIELDS]);
    const unfilled = await run(['--from', FILE], {
      files: { [FILE]: template.out },
    });
    assert.equal(unfilled.code, 1);
    assert.match(unfilled.err, /^# {3}email: the address/m);
    assert.match(unfilled.err, /PHONE_INVALID/);
    assert.match(unfilled.err, /ACCOUNTS_/);
  });

  it('builds the registered body the server’s own registration leaves, with the roles on it', () => {
    const body = bodyOf();
    const profile = domain.ProfileEditSystem.registrationProfile(
      { ...INPUT, birthDate: null },
      null,
    );
    assert.equal(profile.ok, true);
    const { id, ...registered } = domain.RegistrationSystem.register(
      domain.RegistrationSystem.provision(
        'any-uid',
        domain.ParsedIdentifier.email(profile.value.email),
      ),
      profile.value,
    );
    assert.equal(id, 'any-uid');
    assert.deepEqual(body, JSON.parse(JSON.stringify(registered)));
    assert.equal('id' in body, false);
    assert.equal(body.registrationState, 'REGISTERED');
    assert.equal(body.email, 'owner@example.com');
    assert.equal(body.phone, '+35943012399');
    assert.equal(body.firstName, 'Мария');
    assert.deepEqual(body.roles, ['admin', 'sysadmin']);
    assert.equal(body.linkedBarberId, null);
    assert.ok(body.searchPrefixes.length > 0);
  });

  it('prints the body and the address without reading anything', async () => {
    const { code, out, opened } = await run(['--from', FILE]);
    assert.equal(code, 0);
    assert.match(
      out,
      /^# WHOEVER READS MAIL AT owner@example\.com SIGNS IN AS THIS ACCOUNT/m,
    );
    assert.match(out, /^# dry run: nothing was read or written\./m);
    assert.deepEqual(
      JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)),
      bodyOf(),
    );
    assert.equal(opened, null, 'a dry run opens no store');
  });

  it('refuses a file that is not a first admin, one line per problem', async () => {
    const cases = {
      notJson: '{',
      notAnObject: '[]',
      missingField: JSON.stringify({ ...INPUT, phone: undefined }),
      extraField: JSON.stringify({ ...INPUT, id: 'me' }),
      wrongType: JSON.stringify({ ...INPUT, roles: 'admin' }),
      noEmail: JSON.stringify({ ...INPUT, email: ' ' }),
      badEmail: JSON.stringify({ ...INPUT, email: 'owner@' }),
      localPhone: JSON.stringify({ ...INPUT, phone: '043012399' }),
      shortName: JSON.stringify({ ...INPUT, firstName: 'М' }),
      unknownRole: JSON.stringify({ ...INPUT, roles: ['admin', 'owner'] }),
      roleTwice: JSON.stringify({ ...INPUT, roles: ['admin', 'admin'] }),
      noAdmin: JSON.stringify({ ...INPUT, roles: ['barber'] }),
      noRoles: JSON.stringify({ ...INPUT, roles: [] }),
    };
    for (const [name, text] of Object.entries(cases)) {
      const account = accountOf({ domain, text });
      assert.equal(account.ok, false, name);
      assert.ok(account.problems.length > 0, name);
      const { code, err, opened } = await run(APPLY, {
        files: { [FILE]: text },
      });
      assert.equal(code, 1, name);
      assert.match(err, /^# FAIL — first-admin\.json: not a first admin$/m);
      assert.equal(opened, null, `${name}: nothing is opened`);
    }
    const missing = await run(['--from', 'absent.json']);
    assert.equal(missing.code, 1);
    assert.match(missing.err, /^absent\.json: /);
  });

  it('refuses the legacy projects with exit 2 before the domain even loads', async () => {
    for (const project of LEGACY_PROJECT_IDS) {
      for (const args of [
        ['--from', FILE, '--project', project],
        ['--from', FILE, '--project', project, '--apply'],
      ]) {
        const { code, err, opened, loaded } = await run(args);
        assert.equal(code, 2, args.join(' '));
        assert.match(err, /old, live app/);
        assert.equal(opened, null);
        assert.equal(loaded, false);
      }
    }
  });

  it('runs the preflight’s P6 before it opens a store: never against an emulator', async () => {
    for (const [args, env] of [
      [APPLY, { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }],
      [['--from', FILE, '--project', 'demo-creativo', '--apply'], {}],
    ]) {
      const { code, err, opened } = await run(args, { env });
      assert.equal(code, 1);
      assert.match(err, /^# FAIL — not a production deploy$/m);
      assert.equal(opened, null);
    }
  });

  it('creates the account when nobody holds the contact, then reads it back', async () => {
    const { code, out, err, opened, store } = await run(APPLY);
    assert.equal(code, 0, err);
    assert.deepEqual(opened, {
      projectId: 'creativo-v2-staging',
      collection: 'users',
    });
    assert.deepEqual(store.calls, [['create', 'new-uid'], ['close']]);
    assert.deepEqual(store.docs.get('new-uid'), bodyOf());
    assert.match(out, /^# created users\/new-uid$/m);
    assert.match(out, /^# PASS — users\/new-uid, read back, is this body$/m);
  });

  it('writes nothing over the same account, and never edits a standing one', async () => {
    const same = await run(APPLY, {
      store: memoryStore({ standing: bodyOf() }),
    });
    assert.equal(same.code, 0, same.err);
    assert.deepEqual(same.store.calls, [['close']]);
    assert.match(same.out, /users\/standing already holds exactly this body/);

    const client = { ...bodyOf(), roles: ['client'] };
    const stranger = { ...bodyOf(), email: 'other@example.com', roles: [] };
    for (const [name, initial, lines] of [
      [
        'the same person, other roles',
        { standing: client },
        [
          /^users\/standing already holds this email and phone; it differs in: roles$/m,
        ],
      ],
      [
        'the phone held by another account',
        { other: stranger },
        [
          /^users\/other already holds this phone; it differs in: email, roles$/m,
        ],
      ],
      [
        'two accounts',
        { one: { ...client, phone: '+35943012300' }, other: stranger },
        [
          /^users\/one already holds this email;/m,
          /^users\/other already holds this phone;/m,
        ],
      ],
    ]) {
      const { code, err, store } = await run(APPLY, {
        store: memoryStore(initial),
      });
      assert.equal(code, 1, name);
      for (const line of lines) assert.match(err, line, name);
      assert.match(err, /^nothing was written/m, name);
      assert.deepEqual(store.calls, [['close']], name);
      assert.deepEqual(Object.fromEntries(store.docs), initial, name);
    }
  });

  it('fails when the document read back is not the one written', async () => {
    const store = memoryStore();
    store.get = async () => ({ ...bodyOf(), roles: ['client'] });
    const { code, err } = await run(APPLY, { store });
    assert.equal(code, 1);
    assert.match(
      err,
      /read back, is not the body written \(differs in: roles\)/,
    );
  });

  it('plans from the holders alone', () => {
    const body = bodyOf();
    assert.equal(planWrite({ holders: [], body }).action, WriteAction.Create);
    assert.deepEqual(planWrite({ holders: [{ id: 'a', body }], body }), {
      action: WriteAction.Keep,
      id: 'a',
      lines: [],
    });
    assert.equal(
      planWrite({
        holders: [
          { id: 'a', body },
          { id: 'b', body },
        ],
        body,
      }).action,
      WriteAction.Refuse,
    );
  });
});
