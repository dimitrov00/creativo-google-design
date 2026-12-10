/**
 * Every file a typecheck reads is a file its task is hashed on (CI, 2026-12-10).
 *
 * A typecheck that passed is replayed, not run again, while its Nx hash
 * stands (CI's typecheck job, tools/verify/ci/task-store.mjs). The hash is
 * taken over the task's inputs, so a file the compiler reads that is not an
 * input can change — and break the build — without the hash moving: the old
 * pass is replayed over the new error.
 *
 * The inputs the Nx TypeScript plugin infers have that hole. It builds them
 * from each tsconfig's `include` and `exclude`, so what a spec config reaches
 * through `files` or an import alone is left out: on 2026-12-10 that was 49
 * files in 32 projects (`src/test-setup.ts`, `src/testing/**`,
 * `*.spec-support.ts`). `nx.json` therefore states the inputs itself — the
 * whole project and every project it depends on — and this module holds each
 * typecheck to them, on the compiler's own word: the files
 * `tsc --listFilesOnly` prints for each config the task builds, and the
 * config files themselves, which that list leaves out (`configReads`).
 *
 * A read passes when it is:
 *  - under `node_modules` — the lockfile is the input that stands for it;
 *  - an input of the task;
 *  - a declaration in another config's output folder
 *    (`dist/out-tsc/<project>/<kind>`, out-dirs.mjs) built from an input.
 * Anything else is a problem: a file of a project the task does not depend
 * on, a root file no input names, a build output, a file outside the
 * repository.
 */
import { posix } from 'node:path';
import { expectedOutput } from './out-dirs.mjs';

/** What a declaration's name says its source was called, by ending. */
const SOURCES = [
  [/\.d\.ts$/, ['.ts', '.tsx', '.js', '.jsx']],
  [/\.d\.mts$/, ['.mts', '.mjs']],
  [/\.d\.cts$/, ['.cts', '.cjs']],
];

/** The inputs that stand for everything a typecheck reads outside its sources. */
export const SHARED_INPUTS = ['pnpm-lock.yaml', 'tsconfig.base.json'];

/** `dist/out-tsc/<project>/<kind>` for each `tsconfig.<kind>.json` path. */
export function outputFoldersOf(configs) {
  return configs
    .map((path) => posix.join(posix.dirname(path), expectedOutput(path).outDir))
    .sort();
}

/**
 * The sources a file in an output folder can have been built from, or
 * `null` when `file` is in none of `folders`. Each config emits with the
 * repository as its `rootDir`, so the path below the folder is the source's
 * own path.
 */
export function sourcesOf(file, folders) {
  const folder = folders
    .filter((candidate) => file.startsWith(`${candidate}/`))
    .sort((a, b) => b.length - a.length)[0];
  if (folder === undefined) return null;
  const below = file.slice(folder.length + 1);
  for (const [ending, sources] of SOURCES) {
    if (ending.test(below)) {
      const stem = below.replace(ending, '');
      return sources.map((source) => `${stem}${source}`);
    }
  }
  return [below];
}

/**
 * The reads of one typecheck that its task is not hashed on.
 *
 * `read`: the files the compiler listed, repository-relative and posix (a
 * file outside the repository starts with `../`). `inputs`: the task's input
 * files, as Nx resolves them. `folders`: every config's output folder.
 * Returns `[{ file, reason }]`, sorted, empty when every read is covered.
 */
export function unhashedReads({ read, inputs, folders }) {
  const problems = [];
  for (const shared of SHARED_INPUTS) {
    if (!inputs.has(shared)) {
      problems.push({ file: shared, reason: 'is not an input of the task' });
    }
  }
  for (const file of new Set(read)) {
    if (file.startsWith('../') || posix.isAbsolute(file)) {
      problems.push({ file, reason: 'is outside the repository' });
    } else if (file.split('/').includes('node_modules')) {
      continue;
    } else if (inputs.has(file)) {
      continue;
    } else {
      const sources = sourcesOf(file, folders);
      if (sources === null) {
        problems.push({ file, reason: 'is not an input of the task' });
      } else if (!sources.some((source) => inputs.has(source))) {
        problems.push({
          file,
          reason: `is built from ${sources[0]}, which is not an input of the task`,
        });
      }
    }
  }
  return problems.sort((a, b) => a.file.localeCompare(b.file));
}

/** The config a typecheck command builds, or `null` for a command not known here. */
export function builtConfigOf(command) {
  const known = /^tsc --build (\S+) --emitDeclarationOnly$/.exec(command ?? '');
  return known === null ? null : known[1];
}

/**
 * The configs a task that builds `entry` owns: `entry` and every config it
 * reaches by `references` without leaving the project's folder `root`.
 * `referencesOf(path)` gives a config's references as repository-relative
 * config paths. A reference that leaves the project is another task's.
 */
export function ownedConfigs(root, entry, referencesOf) {
  const owned = [];
  const queue = [entry];
  while (queue.length > 0) {
    const path = queue.shift();
    if (owned.includes(path)) continue;
    owned.push(path);
    for (const reference of referencesOf(path)) {
      if (reference.startsWith(`${root}/`)) queue.push(reference);
    }
  }
  return owned;
}

/**
 * The config files a build of `configs` reads, which `--listFilesOnly` does
 * not print: each config, every config it extends (`extendsOf(path)`, the
 * whole chain) and each config it references (`referencesOf(path)`). An
 * option moved into a root config no input names would otherwise loosen
 * every typecheck with no hash moving.
 */
export function configReads(configs, { extendsOf, referencesOf }) {
  const read = new Set();
  for (const config of configs) {
    read.add(config);
    for (const extended of extendsOf(config)) read.add(extended);
    for (const reference of referencesOf(config)) read.add(reference);
  }
  return [...read].sort();
}
