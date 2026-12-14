#!/usr/bin/env node
// Offline structural checks, not a grader of agent behavior or design quality.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  assertSafePath,
  checkMirrors,
  SOURCE_DIR,
  sourceFiles,
  TARGETS,
} from './sync-harness.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SKILL_NAMES = [
  'add-ecs-vertical-slice',
  'add-feature-screen',
  'creativo-design',
  'firestore-schema-change',
  'link-workspace-packages',
  'monitor-ci',
  'nx-generate',
  'nx-run-tasks',
  'nx-workspace',
];
export const MONITOR_ADAPTERS = [
  '.cursor/commands/monitor-ci.md',
  '.opencode/commands/monitor-ci.md',
  '.gemini/commands/monitor-ci.toml',
  '.github/prompts/monitor-ci.prompt.md',
];

function scalar(raw, field) {
  if (!raw || raw === '|' || raw === '>') {
    throw new Error(`${field} must be a nonempty single-line YAML string`);
  }
  if (raw.startsWith('"')) {
    const value = JSON.parse(raw);
    if (typeof value !== 'string') throw new Error(`${field} must be a string`);
    return value;
  }
  if (raw.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(raw))
      throw new Error(`${field} has invalid quotes`);
    return raw.slice(1, -1).replaceAll("''", "'");
  }
  if (
    /^(?:true|false|null|[\d.]+)$/i.test(raw) ||
    /^[\[\]{}&*!#]/.test(raw) ||
    /:\s|\s#/.test(raw)
  ) {
    throw new Error(`${field} must be a YAML string`);
  }
  return raw;
}

/** This repository keeps discovery fields on one line; no YAML dependency. */
export function readSkillMetadata(text) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!frontmatter) throw new Error('Missing YAML frontmatter');
  const fields = {};
  for (const line of frontmatter[1].split(/\r?\n/)) {
    const field = /^(name|description):\s*(.*?)\s*$/.exec(line);
    if (!field) continue;
    if (Object.hasOwn(fields, field[1]))
      throw new Error(`Duplicate ${field[1]} field`);
    fields[field[1]] = scalar(field[2], field[1]);
  }
  if (!fields.name?.trim() || !fields.description?.trim()) {
    throw new Error('name and description are required');
  }
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name) ||
    fields.name.length > 64
  ) {
    throw new Error('Invalid skill name');
  }
  if (fields.description.length > 1024)
    throw new Error('description exceeds 1024 characters');
  return fields;
}

/** Extract Markdown file links outside examples. Remote URLs are not fetched. */
export function markdownLinks(text) {
  const prose = text
    .replace(/```[^\n]*\n[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
  const inline =
    /\[[^\]\n]*\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+["'][^\n]*?["'])?\s*\)/g;
  const definitions = /^\s{0,3}\[[^\]\n]+\]:\s*(?:<([^>]+)>|(\S+))/gm;
  return [...prose.matchAll(inline), ...prose.matchAll(definitions)].map(
    (match) => match[1] ?? match[2],
  );
}

function checkLinks(root, file, text, issues) {
  for (const href of markdownLinks(text)) {
    if (/^(?:https?:|mailto:|#)/i.test(href)) continue;
    if (/^[a-z][a-z\d+.-]*:/i.test(href) || isAbsolute(href)) {
      issues.push(`${file}: nonportable local link ${href}`);
      continue;
    }
    try {
      const path = resolve(
        root,
        dirname(file),
        decodeURIComponent(href.split(/[?#]/)[0]),
      );
      assertSafePath(root, path);
      if (!existsSync(path)) issues.push(`${file}: missing local link ${href}`);
    } catch (error) {
      issues.push(`${file}: ${error.message}`);
    }
  }
}

/** Offline path/metadata checks. Expected cases may be narrowed by unit fixtures. */
export function checkHarness(
  root = ROOT,
  {
    expectedSkills = SKILL_NAMES,
    adapters = MONITOR_ADAPTERS,
    mirrors = true,
  } = {},
) {
  const issues = [];
  let files;
  try {
    files = sourceFiles(root);
  } catch (error) {
    return [error.message];
  }
  const entrypoints = files.filter((file) => /^[^/]+\/SKILL\.md$/.test(file));
  const actualNames = entrypoints.map((file) => file.split('/')[0]).sort();
  if (
    JSON.stringify(actualNames) !== JSON.stringify([...expectedSkills].sort())
  ) {
    issues.push(`Canonical skill inventory differs: ${actualNames.join(', ')}`);
  }
  const seen = new Set();
  for (const entrypoint of entrypoints) {
    const file = `${SOURCE_DIR}/${entrypoint}`;
    try {
      const { name } = readSkillMetadata(
        readFileSync(join(root, file), 'utf8'),
      );
      if (seen.has(name)) issues.push(`${file}: duplicate skill name ${name}`);
      seen.add(name);
      if (name !== entrypoint.split('/')[0])
        issues.push(`${file}: name must match its folder`);
    } catch (error) {
      issues.push(`${file}: ${error.message}`);
    }
  }
  const directories = mirrors
    ? [SOURCE_DIR, ...TARGETS.map(({ dir }) => dir)]
    : [SOURCE_DIR];
  for (const dir of directories) {
    for (const file of files.filter((name) => name.endsWith('.md'))) {
      const relativePath = `${dir}/${file}`;
      try {
        const path = join(root, relativePath);
        assertSafePath(root, path);
        if (!existsSync(path)) {
          issues.push(`Missing Markdown source/mirror: ${relativePath}`);
          continue;
        }
        const text = readFileSync(path, 'utf8');
        checkLinks(root, relativePath, text, issues);
        if (
          dir === SOURCE_DIR &&
          file.startsWith('creativo-design/') &&
          text.trim().split(/\s+/).length > 1000
        ) {
          issues.push(
            `${relativePath}: exceeds the reviewed 1000-word design-file budget`,
          );
        }
      } catch (error) {
        issues.push(`${relativePath}: ${error.message}`);
      }
    }
  }
  for (const file of adapters) {
    try {
      const path = join(root, file);
      assertSafePath(root, path);
      const text = readFileSync(path, 'utf8');
      if (!text.includes(`${SOURCE_DIR}/monitor-ci/SKILL.md`)) {
        issues.push(`${file}: missing canonical monitor-ci invocation`);
      }
      checkLinks(root, file, text, issues);
    } catch (error) {
      issues.push(`${file}: ${error.message}`);
    }
  }
  if (mirrors) issues.push(...checkMirrors(root));
  return issues;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const issues = checkHarness();
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `harness-integrity: ${SKILL_NAMES.length} canonical skills and all declared adapters pass.`,
    );
  }
}
