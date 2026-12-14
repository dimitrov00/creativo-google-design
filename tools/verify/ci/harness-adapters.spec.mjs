import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SOURCE_DIR, TARGETS } from '../../ai/sync-harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));

describe('repository harness integration', () => {
  it('retires old discovery and CI helper invocation paths', () => {
    for (const dir of [SOURCE_DIR, ...TARGETS.map(({ dir }) => dir)]) {
      for (const file of [
        'nx-import/SKILL.md',
        'nx-plugins/SKILL.md',
        'monitor-ci/references/fix-flows.md',
        'monitor-ci/scripts/ci-poll-decide.mjs',
        'monitor-ci/scripts/ci-state-update.mjs',
      ])
        assert.equal(
          existsSync(join(root, dir, file)),
          false,
          `${dir}/${file}`,
        );
    }
    for (const file of [
      '.codex/agents/ci-monitor-subagent.toml',
      '.cursor/agents/ci-monitor-subagent.md',
      '.opencode/agents/ci-monitor-subagent.md',
      '.github/agents/ci-monitor-subagent.agent.md',
    ])
      assert.equal(existsSync(join(root, file)), false, file);
    assert.doesNotMatch(read('.codex/config.toml'), /ci-monitor-subagent/);
  });

  it('replaces Claude stock skills while preserving project Nx access and deploy denials', () => {
    const claude = json('.claude/settings.json');
    assert.equal(claude.enabledPlugins?.['nx@nx-claude-plugins'], undefined);
    assert.equal(
      claude.extraKnownMarketplaces?.['nx-claude-plugins'],
      undefined,
    );
    assert.ok(claude.permissions.deny.includes('Bash(firebase deploy*)'));
    const nx = json('.mcp.json').mcpServers['nx-mcp'];
    assert.equal(nx.command, 'pnpm');
    assert.deepEqual(nx.args, ['exec', 'nx', 'mcp', '--minimal']);
    assert.match(read('.codex/config.toml'), /\[mcp_servers\.nx-mcp\]/);
    const gemini = json('.gemini/settings.json');
    assert.equal(gemini.context.fileName, 'AGENTS.md');
    assert.equal(gemini.contextFileName, undefined);
    assert.ok(gemini.mcpServers['nx-mcp']);
  });

  it('runs uncached integrity and focused regression tests in CI through Nx', () => {
    const targets = json('tools/verify/project.json').targets;
    assert.equal(targets['harness-check'].cache, false);
    assert.equal(targets['harness-test'].cache, false);
    const workflow = read('.github/workflows/ci.yml');
    assert.match(workflow, /run: pnpm nx run verify-tools:harness-check/);
    assert.match(workflow, /run: pnpm nx run verify-tools:harness-test/);
    assert.equal(
      json('package.json').scripts['ai:sync:check'],
      'pnpm nx run verify-tools:harness-check',
    );
  });
});
