/**
 * The stylesheet ratchet's own check — what one sheet's lint cannot see
 * (`stylesheet-scope.mjs` is the lint; `stylesheet-ratchet.json` the list):
 *
 * - a listed sheet that is gone, or that is no longer in the scope it is
 *   listed under;
 * - a listed selector its sheet no longer has (stylelint says so too, per
 *   sheet);
 * - a selector that reaches out and is not listed (stylelint says so too);
 * - an entry the base branch's list did not have: the list grew.
 *
 *   node tools/lint-rules/stylesheet-ratchet.mjs --check [--base=<ref>]
 *
 * `--base` defaults to the merge base with `origin/main`. When the base has
 * no list (the change that brings it), there is nothing to grow from, and the
 * check says so.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  RATCHET,
  ROOT,
  reachesOfFile,
  readRatchet,
  scopeOf,
} from './stylesheet-scope.mjs';

const SCOPES = ['designSystem', 'features'];

const git = (args, root) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

/** The list as the base branch has it: null when the base has none. */
export function readBaseRatchet(base, root = ROOT) {
  let text;
  try {
    text = git(['show', `${base}:${RATCHET}`], root);
  } catch {
    return null;
  }
  const { designSystem = {}, features = {} } = JSON.parse(text);
  return { designSystem, features };
}

/** Every sheet the two lints judge, repo-relative. */
function judgedSheets(root) {
  return git(
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.css'],
    root,
  )
    .split('\n')
    .filter((path) => path !== '' && existsSync(join(root, path)))
    .filter((path) => scopeOf(path) !== null);
}

/**
 * What is wrong with the list, as sentences; empty when it is exact and has
 * not grown. `base` is the base branch's list, or null to skip the growth
 * check.
 */
export function ratchetProblems(ratchet, base, root = ROOT) {
  const problems = [];
  for (const scope of SCOPES) {
    for (const [path, selectors] of Object.entries(ratchet[scope])) {
      if (!existsSync(join(root, path))) {
        problems.push(`${scope}: ${path} is gone: delete its entry.`);
        continue;
      }
      if (scopeOf(path) !== scope) {
        problems.push(
          `${scope}: ${path} is not a ${scope} sheet: delete its entry.`,
        );
        continue;
      }
      const reaching = new Set(
        reachesOfFile(path, root).map(({ selector }) => selector),
      );
      for (const selector of selectors) {
        if (!reaching.has(selector)) {
          problems.push(
            `${scope}: ${path} no longer has "${selector}" (or it keeps to its scope now): delete the entry.`,
          );
        }
      }
    }
  }
  for (const path of judgedSheets(root)) {
    const scope = scopeOf(path);
    const listed = new Set(ratchet[scope][path] ?? []);
    for (const { selector, reached } of reachesOfFile(path, root)) {
      if (!listed.has(selector)) {
        problems.push(
          `${scope}: ${path} has "${selector}", which reaches ${reached.join(', ')} and is not listed: retire it (pnpm lint:styles says how).`,
        );
      }
    }
  }
  if (base !== null) {
    for (const scope of SCOPES) {
      for (const [path, selectors] of Object.entries(ratchet[scope])) {
        const before = new Set(base[scope][path] ?? []);
        for (const selector of selectors) {
          if (!before.has(selector)) {
            problems.push(
              `${scope}: ${path} lists "${selector}", which the base branch's list did not: the list only shrinks.`,
            );
          }
        }
      }
    }
  }
  return problems;
}

function defaultBase(root) {
  try {
    return git(['merge-base', 'HEAD', 'origin/main'], root);
  } catch {
    return null;
  }
}

function main(argv) {
  if (!argv.includes('--check')) {
    console.error(
      'usage: node tools/lint-rules/stylesheet-ratchet.mjs --check [--base=<ref>]',
    );
    return 2;
  }
  const given = argv.find((arg) => arg.startsWith('--base='));
  const ref = given ? given.slice('--base='.length) : defaultBase(ROOT);
  const base = ref ? readBaseRatchet(ref, ROOT) : null;
  const ratchet = readRatchet(ROOT);
  const problems = ratchetProblems(ratchet, base, ROOT);
  const count = (scope) =>
    Object.values(ratchet[scope]).reduce((sum, list) => sum + list.length, 0);
  if (problems.length > 0) {
    console.error(`${RATCHET}:`);
    for (const problem of problems) console.error(`  ${problem}`);
    return 1;
  }
  const against =
    base === null
      ? ref
        ? `${ref} has no list yet, so there is nothing to grow from`
        : 'no base to compare with'
      : `no larger than ${ref}'s`;
  console.log(
    `${RATCHET}: exact, ${count('designSystem')} design-system and ${count('features')} feature selectors (${against}).`,
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
