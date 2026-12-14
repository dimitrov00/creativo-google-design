#!/usr/bin/env node
// Canonical skills -> owned compatibility files. No directory replacement and
// no implicit adoption of files: the reviewed manifest records previous output.
import { createHash } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SOURCE_DIR = '.agents/skills';
export const MANIFEST_PATH = 'tools/ai/harness-mirrors.json';
export const TARGETS = [
  { dir: '.github/skills' },
  { dir: '.opencode/skills' },
  { dir: '.cursor/skills' },
  { dir: '.claude/skills' },
];

function statIfPresent(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Refuse symlinks in every repository-relative path segment, including parents. */
export function assertSafePath(root, path) {
  const rel = relative(resolve(root), resolve(path));
  if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) {
    throw new Error(`Path leaves the workspace: ${path}`);
  }
  let current = resolve(root);
  const segments = rel.split(sep).filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    current = join(current, segments[i]);
    const stat = statIfPresent(current);
    if (!stat) continue;
    if (stat.isSymbolicLink())
      throw new Error(`Symlink is not managed: ${current}`);
    if (i < segments.length - 1 && !stat.isDirectory()) {
      throw new Error(`Path parent is not a directory: ${current}`);
    }
  }
}

/** List regular files only; missing trees are allowed for a new mirror. */
export function listFiles(dir) {
  const stat = statIfPresent(dir);
  if (!stat) return [];
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`Expected a real directory: ${dir}`);
  }
  const files = [];
  function visit(base) {
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const path = join(base, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile())
        files.push(relative(dir, path).split(sep).join('/'));
      else throw new Error(`Unsupported file or symlink: ${path}`);
    }
  }
  visit(dir);
  return files.sort();
}

export function hashContent(content) {
  return createHash('sha256').update(content).digest('hex');
}

/** Missing/empty canonical sources must never make an all-empty check pass. */
export function sourceFiles(root) {
  const path = join(root, SOURCE_DIR);
  assertSafePath(root, path);
  const files = listFiles(path);
  if (!files.some((file) => /^[^/]+\/SKILL\.md$/.test(file))) {
    throw new Error(`Missing or empty canonical skills: ${SOURCE_DIR}`);
  }
  if (files.some((file) => !file.includes('/'))) {
    throw new Error(
      `Canonical files must live inside skill folders: ${SOURCE_DIR}`,
    );
  }
  const entries = new Set(
    files.filter((file) => /^[^/]+\/SKILL\.md$/.test(file)),
  );
  for (const file of files) {
    if (!entries.has(`${file.split('/')[0]}/SKILL.md`)) {
      throw new Error(`Canonical file has no owning skill entrypoint: ${file}`);
    }
  }
  return files;
}

function readManifest(root) {
  const path = join(root, MANIFEST_PATH);
  assertSafePath(root, path);
  const stat = statIfPresent(path);
  if (!stat?.isFile() || stat.nlink !== 1) {
    throw new Error(
      `Expected an unshared regular ownership manifest: ${MANIFEST_PATH}`,
    );
  }
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  if (
    manifest.schemaVersion !== 1 ||
    !manifest.files ||
    typeof manifest.files !== 'object' ||
    Array.isArray(manifest.files)
  ) {
    throw new Error(`Invalid ownership manifest: ${MANIFEST_PATH}`);
  }
  for (const [file, hash] of Object.entries(manifest.files)) {
    if (
      !TARGETS.some(({ dir }) => file.startsWith(`${dir}/`)) ||
      file.split('/').some((part) => !part || part === '.' || part === '..') ||
      file.includes('\\') ||
      typeof hash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(hash)
    ) {
      throw new Error(`Invalid managed file entry: ${file}`);
    }
    assertSafePath(root, join(root, file));
  }
  return manifest;
}

function inspect(root) {
  const files = sourceFiles(root);
  const manifest = readManifest(root);
  const desired = new Map();
  const actual = new Map();
  for (const { dir } of TARGETS) {
    const path = join(root, dir);
    assertSafePath(root, path);
    for (const file of files) {
      desired.set(`${dir}/${file}`, readFileSync(join(root, SOURCE_DIR, file)));
    }
    for (const file of listFiles(path)) {
      actual.set(`${dir}/${file}`, readFileSync(join(path, file)));
    }
  }
  // Validate every planned destination before any mutation, including paths not
  // yet present in the mirror or ownership manifest.
  for (const file of desired.keys()) {
    const path = join(root, file);
    assertSafePath(root, path);
    const stat = statIfPresent(path);
    if (stat && (!stat.isFile() || stat.nlink !== 1)) {
      throw new Error(`Expected an unshared regular destination file: ${file}`);
    }
  }
  const conflicts = [];
  for (const [file, content] of actual) {
    if (!Object.hasOwn(manifest.files, file)) {
      conflicts.push(`unowned file (preserved): ${file}`);
    } else if (hashContent(content) !== manifest.files[file]) {
      conflicts.push(`modified generated file (preserved): ${file}`);
    }
  }
  return { manifest, desired, actual, conflicts };
}

/** Read-only parity plus ownership verification. */
export function checkMirrors(root = ROOT) {
  try {
    const { manifest, desired, actual, conflicts } = inspect(root);
    const diffs = [...conflicts];
    for (const [file, content] of desired) {
      if (!actual.has(file)) diffs.push(`missing mirror file: ${file}`);
      else if (!content.equals(actual.get(file)))
        diffs.push(`drifted mirror file: ${file}`);
      if (manifest.files[file] !== hashContent(content)) {
        diffs.push(`ownership manifest needs sync: ${file}`);
      }
    }
    for (const file of new Set([
      ...actual.keys(),
      ...Object.keys(manifest.files),
    ])) {
      if (!desired.has(file))
        diffs.push(`retired mirror file needs sync: ${file}`);
    }
    return diffs;
  } catch (error) {
    return [error.message];
  }
}

/** Sync only files whose previous generated contents remain unchanged. */
export function syncMirrors(root = ROOT) {
  const { desired, actual, conflicts } = inspect(root);
  if (conflicts.length) {
    throw new Error(
      `Refusing to overwrite unreviewed content:\n${conflicts.join('\n')}`,
    );
  }
  const managed = {};
  for (const [file, content] of desired) {
    const path = join(root, file);
    assertSafePath(root, path);
    if (!actual.get(file)?.equals(content)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    managed[file] = hashContent(content);
  }
  for (const file of actual.keys()) {
    if (!desired.has(file)) {
      const path = join(root, file);
      assertSafePath(root, path);
      unlinkSync(path);
    }
  }
  const manifestPath = join(root, MANIFEST_PATH);
  const next = `${JSON.stringify({ schemaVersion: 1, files: managed }, null, 2)}\n`;
  if (readFileSync(manifestPath, 'utf8') !== next)
    writeFileSync(manifestPath, next);
}

function main(argv) {
  if (argv.some((arg) => arg !== '--check')) {
    console.error('Usage: pnpm nx run verify-tools:ai-sync[-check]');
    return 1;
  }
  if (argv.includes('--check')) {
    const diffs = checkMirrors();
    if (diffs.length) {
      console.error(diffs.join('\n'));
      console.error(
        'Review conflicts, then run pnpm nx run verify-tools:ai-sync.',
      );
      return 1;
    }
    console.log(
      'ai-sync: canonical skills, compatibility files and ownership agree.',
    );
    return 0;
  }
  try {
    syncMirrors();
    console.log('ai-sync: updated owned compatibility files.');
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = main(process.argv.slice(2));
}
