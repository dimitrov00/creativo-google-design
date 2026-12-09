// node --test tools/verify/ci/harness-skills-parity.spec.mjs
//
// `.agents/skills/` is the canonical home for workspace skills. Pin parity
// across `.github/skills/`, `.opencode/skills/`, `.cursor/skills/`, and
// `.claude/skills/` (repo-specific skills) so no agent harness drifts.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkMirrors } from '../../ai/sync-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('AI harness skills parity', () => {
  it('keeps all harness skill mirrors in sync with .agents/skills/', () => {
    const diffs = checkMirrors(ROOT);
    assert.deepEqual(
      diffs,
      [],
      `Harness skill mirrors drifted — run \`pnpm ai:sync\`:\n${diffs.join('\n')}`,
    );
  });
});
