// node --test tools/verify/typecheck/task-inputs.spec.mjs
//
// The rule of task-inputs.mjs — a typecheck reads nothing its task is not
// hashed on — on plain lists, and the two places the real tree states those
// inputs: nx.json for every project, and a project's own project.json only
// to add to them. The check over the compiler's real file lists is
// check-task-inputs.mjs, which needs the typechecks built (CI's typecheck
// job).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  builtConfigOf,
  configReads,
  outputFoldersOf,
  ownedConfigs,
  SHARED_INPUTS,
  sourcesOf,
  unhashedReads,
} from './task-inputs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

const FOLDERS = outputFoldersOf([
  'libs/domains/tsconfig.lib.json',
  'libs/domains/tsconfig.spec.json',
  'libs/features/team-management/tsconfig.lib.json',
  'apps/web/tsconfig.app.json',
]);

/** A task hashed on `files` and the shared inputs. */
const hashedOn = (...files) => new Set([...SHARED_INPUTS, ...files]);

const reasons = (problems) =>
  problems.map(({ file, reason }) => `${file} ${reason}`);

describe('the files a typecheck reads', () => {
  it('names each config’s output folder as out-dirs.mjs lays it out', () => {
    assert.deepEqual(FOLDERS, [
      'dist/out-tsc/apps/web/app',
      'dist/out-tsc/libs/domains/lib',
      'dist/out-tsc/libs/domains/spec',
      'dist/out-tsc/libs/features/team-management/lib',
    ]);
  });

  it('reads a declaration’s source off its path below the output folder', () => {
    assert.deepEqual(
      sourcesOf(
        'dist/out-tsc/libs/domains/lib/libs/domains/src/foundation/primitives/brand.d.ts',
        FOLDERS,
      ),
      [
        'libs/domains/src/foundation/primitives/brand.ts',
        'libs/domains/src/foundation/primitives/brand.tsx',
        'libs/domains/src/foundation/primitives/brand.js',
        'libs/domains/src/foundation/primitives/brand.jsx',
      ],
    );
    assert.deepEqual(
      sourcesOf('dist/out-tsc/apps/web/app/apps/web/src/main.d.mts', FOLDERS),
      ['apps/web/src/main.mts', 'apps/web/src/main.mjs'],
    );
    assert.deepEqual(
      sourcesOf('dist/out-tsc/apps/web/app/apps/web/src/main.d.cts', FOLDERS),
      ['apps/web/src/main.cts', 'apps/web/src/main.cjs'],
    );
    // Not a declaration: the file stands for itself.
    assert.deepEqual(
      sourcesOf('dist/out-tsc/apps/web/app/config/flags.json', FOLDERS),
      ['config/flags.json'],
    );
    assert.equal(sourcesOf('dist/apps/web/main.js', FOLDERS), null);
    assert.equal(sourcesOf('libs/domains/src/index.ts', FOLDERS), null);
    // A folder is matched whole: `lib` is not `lib-extra`.
    assert.equal(
      sourcesOf('dist/out-tsc/libs/domains/lib-extra/x.d.ts', FOLDERS),
      null,
    );
  });

  it('passes a read that is an input, a declaration built from one, or a package', () => {
    const problems = unhashedReads({
      read: [
        'libs/features/team-management/src/index.ts',
        'libs/features/team-management/src/test-setup.ts',
        'dist/out-tsc/libs/domains/lib/libs/domains/src/foundation/primitives/brand.d.ts',
        'node_modules/.pnpm/typescript@6.0.3/node_modules/typescript/lib/lib.es2022.d.ts',
        'libs/ui/components/selection-and-input/node_modules/some-package/index.d.ts',
        'config/feature-flags.json',
      ],
      inputs: hashedOn(
        'libs/features/team-management/src/index.ts',
        'libs/features/team-management/src/test-setup.ts',
        'libs/domains/src/foundation/primitives/brand.ts',
        'config/feature-flags.json',
      ),
      folders: FOLDERS,
    });
    assert.deepEqual(problems, []);
  });

  it('names a read the task is not hashed on: the project’s own file, a root file, another project’s', () => {
    const problems = unhashedReads({
      read: [
        'libs/features/team-management/src/index.ts',
        // What the inferred inputs left out (2026-12-10).
        'libs/features/team-management/src/test-setup.ts',
        'config/feature-flags.json',
        'libs/features/staff-calendar/src/index.ts',
      ],
      inputs: hashedOn('libs/features/team-management/src/index.ts'),
      folders: FOLDERS,
    });
    assert.deepEqual(reasons(problems), [
      'config/feature-flags.json is not an input of the task',
      'libs/features/staff-calendar/src/index.ts is not an input of the task',
      'libs/features/team-management/src/test-setup.ts is not an input of the task',
    ]);
  });

  it('names a declaration built from a file that is no input, and a build output', () => {
    const problems = unhashedReads({
      read: [
        'dist/out-tsc/libs/domains/spec/libs/domains/src/contracts/testing/fakes.d.ts',
        'dist/apps/functions/main.js',
        'dist/out-tsc/libs/unknown/lib/x.d.ts',
      ],
      inputs: hashedOn('libs/domains/src/foundation/primitives/brand.ts'),
      folders: FOLDERS,
    });
    assert.deepEqual(reasons(problems), [
      'dist/apps/functions/main.js is not an input of the task',
      'dist/out-tsc/libs/domains/spec/libs/domains/src/contracts/testing/fakes.d.ts is built from libs/domains/src/contracts/testing/fakes.ts, which is not an input of the task',
      'dist/out-tsc/libs/unknown/lib/x.d.ts is not an input of the task',
    ]);
  });

  it('names a read outside the repository, once however often it is read', () => {
    const problems = unhashedReads({
      read: ['../elsewhere/types.d.ts', '../elsewhere/types.d.ts', '/etc/x.ts'],
      inputs: hashedOn(),
      folders: FOLDERS,
    });
    assert.deepEqual(reasons(problems), [
      '../elsewhere/types.d.ts is outside the repository',
      '/etc/x.ts is outside the repository',
    ]);
  });

  it('wants the lockfile and the base config among the inputs: they stand for every package and option', () => {
    const problems = unhashedReads({
      read: ['node_modules/typescript/lib/lib.d.ts'],
      inputs: new Set(['pnpm-lock.yaml']),
      folders: FOLDERS,
    });
    assert.deepEqual(reasons(problems), [
      'tsconfig.base.json is not an input of the task',
    ]);
    assert.deepEqual(SHARED_INPUTS, ['pnpm-lock.yaml', 'tsconfig.base.json']);
  });

  it('changes nothing it is given, and answers the same twice', () => {
    const read = ['libs/a/src/x.ts', 'libs/a/src/y.ts'];
    const inputs = hashedOn('libs/a/src/x.ts');
    const before = JSON.stringify([read, [...inputs], FOLDERS]);
    const first = unhashedReads({ read, inputs, folders: FOLDERS });
    const second = unhashedReads({ read, inputs, folders: FOLDERS });
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify([read, [...inputs], FOLDERS]), before);
  });

  it('knows the one typecheck command, and refuses to guess at another', () => {
    assert.equal(
      builtConfigOf('tsc --build tsconfig.json --emitDeclarationOnly'),
      'tsconfig.json',
    );
    for (const command of [
      'tsc --build tsconfig.json',
      'tsc -p tsconfig.lib.json --noEmit',
      'ngc -p tsconfig.app.json --noEmit',
      'tsc --build tsconfig.json --emitDeclarationOnly && echo done',
      undefined,
    ]) {
      assert.equal(builtConfigOf(command), null, String(command));
    }
  });

  it('follows a task’s references through its own project and stops at the next one', () => {
    const references = new Map([
      [
        'libs/a/tsconfig.json',
        ['libs/a/tsconfig.lib.json', 'libs/a/tsconfig.spec.json'],
      ],
      ['libs/a/tsconfig.lib.json', ['libs/b/tsconfig.lib.json']],
      // A cycle inside the project ends; `libs/ab` is not inside `libs/a`.
      [
        'libs/a/tsconfig.spec.json',
        ['libs/a/tsconfig.lib.json', 'libs/ab/tsconfig.lib.json'],
      ],
    ]);
    assert.deepEqual(
      ownedConfigs('libs/a', 'libs/a/tsconfig.json', (path) =>
        references.get(path),
      ),
      [
        'libs/a/tsconfig.json',
        'libs/a/tsconfig.lib.json',
        'libs/a/tsconfig.spec.json',
      ],
    );
  });

  it('counts the configs a build reads among its reads: each one, what it extends, what it references', () => {
    const extended = new Map([
      ['libs/a/tsconfig.json', ['tsconfig.base.json']],
      [
        'libs/a/tsconfig.lib.json',
        ['libs/a/tsconfig.json', 'tsconfig.base.json'],
      ],
      ['libs/a/tsconfig.spec.json', ['tsconfig.strict.json']],
    ]);
    const referenced = new Map([
      [
        'libs/a/tsconfig.json',
        ['libs/a/tsconfig.lib.json', 'libs/a/tsconfig.spec.json'],
      ],
      ['libs/a/tsconfig.lib.json', ['libs/b/tsconfig.lib.json']],
      ['libs/a/tsconfig.spec.json', []],
    ]);
    const read = configReads([...extended.keys()], {
      extendsOf: (path) => extended.get(path),
      referencesOf: (path) => referenced.get(path),
    });
    assert.deepEqual(read, [
      'libs/a/tsconfig.json',
      'libs/a/tsconfig.lib.json',
      'libs/a/tsconfig.spec.json',
      'libs/b/tsconfig.lib.json',
      'tsconfig.base.json',
      'tsconfig.strict.json',
    ]);
    // A root config no input names, and a referenced project the task does
    // not depend on, are reads like any other.
    const problems = unhashedReads({
      read,
      inputs: hashedOn(
        'libs/a/tsconfig.json',
        'libs/a/tsconfig.lib.json',
        'libs/a/tsconfig.spec.json',
      ),
      folders: FOLDERS,
    });
    assert.deepEqual(reasons(problems), [
      'libs/b/tsconfig.lib.json is not an input of the task',
      'tsconfig.strict.json is not an input of the task',
    ]);
  });
});

/** Every project.json under apps, libs and tools, repo-relative. */
function projectFiles() {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!['node_modules', 'dist'].includes(entry.name)) {
          walk(`${dir}/${entry.name}`);
        }
      } else if (entry.name === 'project.json') {
        found.push(`${dir}/project.json`);
      }
    }
  };
  for (const top of ['apps', 'libs', 'tools']) walk(top);
  return found.sort();
}

describe('the typecheck inputs of this repository', () => {
  const nx = json('nx.json');

  it('are the whole project and every project it depends on, stated in nx.json', () => {
    // Not the plugin's inferred list, which leaves out files a spec config
    // reads (task-inputs.mjs). `^default` reaches every dependency's file,
    // so a spec that compiles another project's sources is covered too.
    assert.deepEqual(nx.targetDefaults.typecheck.inputs, [
      'default',
      '^default',
    ]);
    assert.deepEqual(nx.namedInputs.default, [
      '{projectRoot}/**/*',
      'sharedGlobals',
    ]);
    for (const shared of SHARED_INPUTS) {
      assert.ok(
        nx.namedInputs.sharedGlobals.includes(`{workspaceRoot}/${shared}`),
        `${shared} is a shared input`,
      );
    }
  });

  it('are only ever added to by a project: its list opens with the spread', () => {
    const own = projectFiles()
      .map((path) => [path, json(path).targets?.typecheck?.inputs])
      .filter(([, inputs]) => inputs !== undefined);
    for (const [path, inputs] of own) {
      assert.equal(inputs[0], '...', `${path} keeps the inputs of nx.json`);
      for (const added of inputs.slice(1)) {
        assert.match(
          added,
          /^\{workspaceRoot\}\/[^!*]+$/,
          `${path} adds whole files, and takes none away`,
        );
      }
    }
    // The one file outside every project a typecheck reads today.
    assert.deepEqual(own, [
      [
        'apps/web/project.json',
        ['...', '{workspaceRoot}/config/feature-flags.json'],
      ],
    ]);
  });
});
