// node --test tools/verify/ci/agents-parity.spec.mjs
//
// AGENTS.md is the repository constitution for cross-tool agent harnesses and
// CLAUDE.md is its byte-for-byte mirror for Claude Code. Pin their parity so
// an edit to one can never silently drift from the other.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('AGENTS.md and CLAUDE.md parity', () => {
  it('keeps AGENTS.md and CLAUDE.md byte-for-byte identical', () => {
    const agents = readFileSync(join(ROOT, 'AGENTS.md'));
    const claude = readFileSync(join(ROOT, 'CLAUDE.md'));
    assert.equal(
      Buffer.compare(agents, claude),
      0,
      'AGENTS.md and CLAUDE.md must stay byte-for-byte identical (edit both together)',
    );
  });
});
