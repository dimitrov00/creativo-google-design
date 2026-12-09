#!/usr/bin/env node
// Syncs canonical agent skills from `.agents/skills/` to every harness mirror
// so Cursor, OpenCode, GitHub Copilot, and Claude Code never drift apart.
//
//   node tools/ai/sync-harness.mjs          # sync all mirrors
//   node tools/ai/sync-harness.mjs --check  # fail with exit 1 if any mirror drifted
//
// Full mirrors receive every skill in `.agents/skills/`.
// `.claude/skills/` receives repo-specific (non-Nx) skills only because Claude
// Code loads stock Nx skills through `nx@nx-claude-plugins` in `.claude/settings.json`.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SOURCE_DIR = '.agents/skills';

/** Stock Nx skills already supplied to Claude Code via `nx@nx-claude-plugins`. */
export const CLAUDE_PLUGIN_SKILLS = new Set([
  'link-workspace-packages',
  'monitor-ci',
  'nx-generate',
  'nx-import',
  'nx-plugins',
  'nx-run-tasks',
  'nx-workspace',
]);

export const TARGETS = [
  { dir: '.github/skills', exclude: new Set() },
  { dir: '.opencode/skills', exclude: new Set() },
  { dir: '.cursor/skills', exclude: new Set() },
  { dir: '.claude/skills', exclude: CLAUDE_PLUGIN_SKILLS },
];

/** Recursively lists regular files under `dir`, sorted as POSIX-relative paths. */
export function listFiles(dir, base = dir, out = []) {
  if (!existsSync(base)) return out;
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    const full = join(base, entry.name);
    if (entry.isDirectory()) {
      listFiles(dir, full, out);
    } else if (entry.isFile()) {
      out.push(relative(dir, full).split('\\').join('/'));
    }
  }
  return out.sort();
}

/** Expected relative files for a given target mirror from `.agents/skills/`. */
export function expectedFilesFor(root, exclude) {
  const sourceRoot = join(root, SOURCE_DIR);
  const files = listFiles(sourceRoot);
  return files.filter((rel) => {
    const skillName = rel.split('/')[0];
    return !exclude.has(skillName);
  });
}

/** Compares every mirror against `.agents/skills/` and returns drift messages. */
export function checkMirrors(root = ROOT) {
  const sourceRoot = join(root, SOURCE_DIR);
  const diffs = [];
  for (const { dir, exclude } of TARGETS) {
    const targetRoot = join(root, dir);
    const expected = expectedFilesFor(root, exclude);
    const actual = listFiles(targetRoot);
    const expectedSet = new Set(expected);
    const actualSet = new Set(actual);

    for (const rel of expected) {
      if (!actualSet.has(rel)) {
        diffs.push(`missing in ${dir}: ${rel}`);
        continue;
      }
      const srcBuf = readFileSync(join(sourceRoot, rel));
      const dstBuf = readFileSync(join(targetRoot, rel));
      if (Buffer.compare(srcBuf, dstBuf) !== 0) {
        diffs.push(`drifted in ${dir}: ${rel}`);
      }
    }
    for (const rel of actual) {
      if (!expectedSet.has(rel)) {
        diffs.push(`extra in ${dir}: ${rel}`);
      }
    }
  }
  return diffs;
}

/** Mirrors `.agents/skills/` into every configured harness target cleanly. */
export function syncMirrors(root = ROOT) {
  const sourceRoot = join(root, SOURCE_DIR);
  const skillDirs = readdirSync(sourceRoot).filter((name) =>
    statSync(join(sourceRoot, name)).isDirectory(),
  );
  for (const { dir, exclude } of TARGETS) {
    const targetRoot = join(root, dir);
    rmSync(targetRoot, { recursive: true, force: true });
    mkdirSync(targetRoot, { recursive: true });
    for (const skill of skillDirs) {
      if (exclude.has(skill)) continue;
      cpSync(join(sourceRoot, skill), join(targetRoot, skill), {
        recursive: true,
      });
    }
  }
}

function main(argv) {
  const check = argv.includes('--check');
  if (check) {
    const diffs = checkMirrors(ROOT);
    if (diffs.length > 0) {
      console.error('AI harness skills are out of sync with .agents/skills/:');
      for (const line of diffs) console.error(`  - ${line}`);
      console.error('Run `pnpm ai:sync` to resync.');
      return 1;
    }
    console.log('ai-sync: all harness skill mirrors match .agents/skills/');
    return 0;
  }
  syncMirrors(ROOT);
  console.log('ai-sync: synced .agents/skills/ to all harness mirrors.');
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = main(process.argv.slice(2));
}
