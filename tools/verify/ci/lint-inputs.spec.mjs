// node --test tools/verify/ci/lint-inputs.spec.mjs
//
// Every project's `lint` target hashes the root ESLint config and every custom
// rule under `tools/lint-rules/**` so a tightened rule never replays a cached
// pass. Stated once in `nx.json`'s `targetDefaults.lint.inputs`; a project's
// own `project.json` may only add to that list (opening with `...`).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

const REQUIRED_LINT_INPUTS = [
  'default',
  '^default',
  '{workspaceRoot}/eslint.config.mjs',
  '{workspaceRoot}/tools/lint-rules/**/*',
];

function projectJsonFiles() {
  const out = [];
  const walk = (rel) => {
    for (const entry of readdirSync(join(ROOT, rel), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const next = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.name === 'project.json') out.push(next);
    }
  };
  for (const top of ['apps', 'libs', 'tools']) walk(top);
  return out.sort();
}

describe('the lint inputs of this repository', () => {
  it('cover default, ^default, root eslint config, tools/lint-rules, and eslint in nx.json', () => {
    const nx = json('nx.json');
    const inputs = nx.targetDefaults?.lint?.inputs;
    assert.ok(
      Array.isArray(inputs),
      'nx.json must define targetDefaults.lint.inputs',
    );
    for (const req of REQUIRED_LINT_INPUTS) {
      assert.ok(
        inputs.includes(req),
        `nx.json targetDefaults.lint.inputs must include ${req}`,
      );
    }
    const hasEslintExt = inputs.some(
      (i) =>
        typeof i === 'object' &&
        i !== null &&
        Array.isArray(i.externalDependencies) &&
        i.externalDependencies.includes('eslint'),
    );
    assert.ok(
      hasEslintExt,
      'nx.json targetDefaults.lint.inputs must include externalDependencies: ["eslint"]',
    );
  });

  it('are never replaced by a project without spreading targetDefaults (...)', () => {
    const offenders = [];
    for (const file of projectJsonFiles()) {
      const proj = json(file);
      const inputs = proj.targets?.lint?.inputs;
      if (inputs === undefined) continue;
      if (!Array.isArray(inputs) || inputs[0] !== '...') {
        offenders.push(file);
      }
    }
    assert.deepEqual(
      offenders,
      [],
      'project.json targets.lint.inputs must open with "..." so tools/lint-rules/**/* is never dropped',
    );
  });
});
