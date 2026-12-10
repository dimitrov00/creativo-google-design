#!/usr/bin/env node
/**
 * Fails when a typecheck reads a file its Nx task is not hashed on (see
 * task-inputs.mjs for why). For every project with a `typecheck` target it
 * asks the compiler which files each of the task's configs reads, and which
 * configs each one extends and references, and Nx which files the task is
 * hashed on (`nx show target inputs`), and holds the first list to the
 * second.
 *
 *   node tools/verify/typecheck/check-task-inputs.mjs
 *
 * The compiler's list is the one `tsc -p <config> --listFilesOnly` prints,
 * taken from the same program through the compiler's API so that every
 * config costs one process between them: a declaration or JSON file is
 * parsed once and shared, the cache `tsc --build` itself keeps across the
 * projects it builds. On 2026-12-10 the two gave the same list for each of
 * the 133 configs, at 17 seconds of processor time against 200.
 *
 * Run it after the typechecks: a config reads the projects it references
 * through their built declarations, and the compiler lists nothing for a
 * declaration that is not there. A project not yet typechecked fails here
 * for that reason, not silently. Runs in CI's `typecheck` job on every run,
 * before the job's task store is saved.
 */
import { spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { emittingConfigs, expectedOutput } from './out-dirs.mjs';
import {
  builtConfigOf,
  configReads,
  outputFoldersOf,
  ownedConfigs,
  unhashedReads,
} from './task-inputs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRATCH = mkdtempSync(join(tmpdir(), 'task-inputs-'));
let scratchFiles = 0;

/** `file`, an absolute path, as a repository-relative posix one. */
const inRepository = (file) => relative(ROOT, file).split(sep).join('/');

/**
 * What an `nx` command prints, through a file: nx exits before a pipe of
 * more than 64 KiB is drained, and an input list is longer than that. What
 * it wrote to standard error (plugin notices, on every call) is shown only
 * when it fails.
 */
function nx(args) {
  const file = join(SCRATCH, `out-${scratchFiles++}`);
  const out = openSync(file, 'w');
  const err = openSync(`${file}.err`, 'w');
  return new Promise((resolve, reject) => {
    const child = spawn('pnpm', ['exec', 'nx', ...args], {
      cwd: ROOT,
      stdio: ['ignore', out, err],
    });
    child.once('error', reject);
    child.once('close', (status) => {
      closeSync(out);
      closeSync(err);
      if (status === 0) {
        resolve(readFileSync(file, 'utf8'));
      } else {
        const said = readFileSync(`${file}.err`, 'utf8').trim();
        reject(
          new Error(
            `\`nx ${args.join(' ')}\` exited ${status}${said ? `:\n${said}` : ''}`,
          ),
        );
      }
    });
  });
}

/** `work` over `items`, `size` at a time, results in order. */
async function pooled(items, size, work) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

/** A config as the compiler parses it, once for each path. */
const parsedConfigs = new Map();
function parsed(path) {
  let config = parsedConfigs.get(path);
  if (config === undefined) {
    config = ts.getParsedCommandLineOfConfigFile(join(ROOT, path), undefined, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(
          `${path}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
        );
      },
    });
    parsedConfigs.set(path, config);
  }
  return config;
}

/** A config's `references`, as repository-relative config paths. */
const referencesOf = (path) =>
  (parsed(path).projectReferences ?? []).map((reference) =>
    inRepository(ts.resolveProjectReferencePath(reference)),
  );

/** Every config `path` extends, the whole chain, as the compiler resolves it. */
const extendsOf = (path) =>
  (parsed(path).options.configFile?.extendedSourceFiles ?? []).map(
    inRepository,
  );

/** Declarations and JSON files already parsed, by module format and path. */
const parsedFiles = new Map();

/**
 * The files the compiler reads for one config, repository-relative and
 * posix: the source files of the program `tsc -p <config>` builds. Nothing
 * is checked or emitted, so a program costs its parsing, and a declaration
 * or JSON file parsed for one config serves the next.
 */
function readsOf(path) {
  const { fileNames, options, projectReferences } = parsed(path);
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, languageVersionOrOptions, ...rest) => {
    if (!/\.d\.[cm]?ts$|\.json$/.test(fileName)) {
      return read(fileName, languageVersionOrOptions, ...rest);
    }
    const format =
      typeof languageVersionOrOptions === 'object'
        ? languageVersionOrOptions.impliedNodeFormat
        : undefined;
    const key = `${format} ${fileName}`;
    let file = parsedFiles.get(key);
    if (file === undefined) {
      file = read(fileName, languageVersionOrOptions, ...rest);
      if (file !== undefined) parsedFiles.set(key, file);
    }
    return file;
  };
  return ts
    .createProgram({ rootNames: fileNames, options, projectReferences, host })
    .getSourceFiles()
    .map(({ fileName }) => inRepository(fileName));
}

/** Every project with a typecheck: `{ project, root, entry }`, by name. */
async function typechecks() {
  const file = join(SCRATCH, 'graph.json');
  await nx(['graph', `--file=${file}`]);
  const { graph } = JSON.parse(readFileSync(file, 'utf8'));
  const found = [];
  for (const node of Object.values(graph.nodes)) {
    const target = node.data.targets?.typecheck;
    if (target === undefined) continue;
    const config = builtConfigOf(target.options?.command);
    if (config === null) {
      throw new Error(
        `${node.name}: its typecheck is not \`tsc --build <config> --emitDeclarationOnly\` (${JSON.stringify(target.options?.command)}) — teach task-inputs.mjs what it reads`,
      );
    }
    found.push({
      project: node.name,
      root: node.data.root,
      entry: posix.join(target.options.cwd ?? '.', config),
    });
  }
  return found.sort((a, b) => a.project.localeCompare(b.project));
}

/** What one typecheck reads: `{ read }`, or the `{ problem }` that hides it. */
function readsOfTask({ project, root, entry }) {
  const configs = ownedConfigs(root, entry, referencesOf);
  const unbuilt = configs
    .filter((path) => /\/tsconfig\.[a-z][a-z0-9-]*\.json$/.test(path))
    .map((path) =>
      posix.join(posix.dirname(path), expectedOutput(path).tsBuildInfoFile),
    )
    .filter((buildInfo) => !existsSync(join(ROOT, buildInfo)));
  if (unbuilt.length > 0) {
    return {
      problem: {
        file: unbuilt[0],
        reason: `is missing: run \`pnpm nx typecheck ${project}\` first`,
      },
    };
  }
  const listed = configs.flatMap(readsOf);
  if (listed.length === 0) {
    return { problem: { file: entry, reason: 'lists no file it reads' } };
  }
  return {
    read: [...listed, ...configReads(configs, { extendsOf, referencesOf })],
  };
}

/** The files Nx hashes one typecheck on. */
async function inputsOf({ project }) {
  const listed = JSON.parse(
    await nx(['show', 'target', 'inputs', `${project}:typecheck`, '--json']),
  );
  return new Set(listed.files);
}

try {
  const found = await typechecks();
  const folders = outputFoldersOf(emittingConfigs(ROOT));
  // Nx answers in processes of its own while the compiler lists in this
  // one: the pause after each project is where the next of them starts.
  // A failure there is kept, and thrown once the listing is done.
  const hashing = pooled(found, availableParallelism(), inputsOf).then(
    (inputs) => ({ inputs }),
    (failure) => ({ failure }),
  );
  const listings = [];
  for (const typecheck of found) {
    listings.push(readsOfTask(typecheck));
    await new Promise((resolve) => setImmediate(resolve));
  }
  const { inputs: hashed, failure } = await hashing;
  if (failure !== undefined) throw failure;
  const audits = found.map(({ project }, index) => {
    const { read, problem } = listings[index];
    return problem === undefined
      ? {
          project,
          reads: new Set(read).size,
          problems: unhashedReads({ read, inputs: hashed[index], folders }),
        }
      : { project, reads: 0, problems: [problem] };
  });
  const failed = audits.filter(({ problems }) => problems.length > 0);
  const reads = audits.reduce((total, { reads: count }) => total + count, 0);
  if (failed.length > 0) {
    const count = failed.reduce(
      (total, { problems }) => total + problems.length,
      0,
    );
    console.error(
      `FAIL  typecheck inputs (${count} reads of ${failed.length} of ${audits.length} typechecks)`,
    );
    for (const { project, problems } of failed) {
      for (const { file, reason } of problems) {
        console.error(`      ${project}: ${file} ${reason}`);
      }
    }
    console.error(
      '      A typecheck that passed is replayed while its inputs stand, so a read that is no input can break unseen. Import it through a project the task depends on, or name it in the project.json: "typecheck": { "inputs": ["...", "{workspaceRoot}/<file>"] }.',
    );
    process.exitCode = 1;
  } else {
    console.log(
      `pass  typecheck inputs: ${audits.length} typechecks read ${reads} files, each one an input`,
    );
  }
} catch (error) {
  console.error(`FAIL  typecheck inputs: ${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(SCRATCH, { recursive: true, force: true });
}
