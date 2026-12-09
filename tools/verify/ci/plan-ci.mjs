#!/usr/bin/env node
/**
 * Plans one CI run (see ci-plan.mjs for the rules): asks Nx which projects
 * the change affects, asks git which files it changed, and writes the plan
 * to the job's outputs and the run's summary. Runs in CI's `plan` job, after
 * `nrwl/nx-set-shas` has set the range.
 *
 *   node tools/verify/ci/plan-ci.mjs [--event=pull_request] [--base=<sha>] [--head=<sha>]
 *
 * The range and the event default to what the job's environment holds
 * (NX_BASE, NX_HEAD, GITHUB_EVENT_NAME). Run by hand it prints the plan and
 * writes nothing.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { outputsOf, planOf, summaryOf } from './ci-plan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** `--name=value` from the command line, or `fallback`. */
function option(name, fallback) {
  const prefix = `--${name}=`;
  const given = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return given ? given.slice(prefix.length) : fallback;
}

/** A command's standard output; its failure is this script's. */
function output(command, args) {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

/** The JSON array an `nx show projects --json` call prints. */
function projects(args) {
  const text = output('pnpm', ['exec', 'nx', 'show', 'projects', ...args]);
  const line = text
    .split('\n')
    .map((entry) => entry.trim())
    .findLast((entry) => entry.startsWith('['));
  if (line === undefined)
    throw new Error(`nx printed no project list:\n${text}`);
  return JSON.parse(line);
}

/** Every project's root folder, from the project graph. */
function projectRoots() {
  const dir = mkdtempSync(join(tmpdir(), 'ci-plan-'));
  try {
    const file = join(dir, 'graph.json');
    output('pnpm', ['exec', 'nx', 'graph', `--file=${file}`]);
    const { graph } = JSON.parse(readFileSync(file, 'utf8'));
    return Object.values(graph.nodes).map((node) => node.data.root);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const base = option('base', process.env['NX_BASE']);
const head = option('head', process.env['NX_HEAD']);
const event = option('event', process.env['GITHUB_EVENT_NAME']);
if (!base || !head) {
  console.error(
    'FAIL  the plan needs a range: --base and --head (or NX_BASE and NX_HEAD)',
  );
  process.exit(1);
}

const range = ['--affected', `--base=${base}`, `--head=${head}`, '--json'];
const plan = planOf({
  event,
  affected: projects(range),
  testable: projects([...range, '--withTarget=test']),
  roots: projectRoots(),
  files: output('git', ['diff', '--name-only', '--no-renames', base, head])
    .split('\n')
    .filter((file) => file !== ''),
});

const summary = summaryOf(plan);
console.log(summary);
if (process.env['GITHUB_OUTPUT']) {
  appendFileSync(
    process.env['GITHUB_OUTPUT'],
    `${outputsOf(plan).join('\n')}\n`,
  );
}
if (process.env['GITHUB_STEP_SUMMARY']) {
  appendFileSync(process.env['GITHUB_STEP_SUMMARY'], `${summary}\n`);
}
