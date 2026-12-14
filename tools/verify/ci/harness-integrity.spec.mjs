import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkHarness,
  markdownLinks,
  readSkillMetadata,
} from '../../ai/harness-integrity.mjs';
import {
  MANIFEST_PATH,
  SOURCE_DIR,
  syncMirrors,
} from '../../ai/sync-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const fixtureOptions = { expectedSkills: ['example'], adapters: [] };
const body = '---\nname: example\ndescription: Resolve a fixture task.\n---\n';

function write(root, file, text) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function fixture(t, text = body) {
  const root = mkdtempSync(join(tmpdir(), 'harness-integrity-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, MANIFEST_PATH, JSON.stringify({ schemaVersion: 1, files: {} }));
  write(root, `${SOURCE_DIR}/example/SKILL.md`, text);
  return root;
}

describe('harness metadata and references', () => {
  it('accepts repository metadata strings and rejects malformed discovery fields', () => {
    assert.deepEqual(readSkillMetadata(body), {
      name: 'example',
      description: 'Resolve a fixture task.',
    });
    assert.equal(
      readSkillMetadata(
        body.replace('Resolve a fixture task.', "'Resolve the user''s task.'"),
      ).description,
      "Resolve the user's task.",
    );
    for (const text of [
      'No frontmatter',
      body.replace('name: example', 'name: Invalid Name'),
      body.replace('name: example', 'name: example\nname: duplicate'),
      body.replace('description: Resolve a fixture task.', 'description: true'),
      body.replace(
        'description: Resolve a fixture task.',
        'description: |\n  Multiline',
      ),
      body.replace('description: Resolve a fixture task.', 'description: " "'),
      body.replace('Resolve a fixture task.', 'x'.repeat(1025)),
    ])
      assert.throws(() => readSkillMetadata(text));
  });

  it('extracts local/remote link destinations but ignores examples', () => {
    assert.deepEqual(
      markdownLinks(
        [
          '[guide](references/guide.md)',
          '[remote](https://example.com/guide)',
          '[spaced](<references/long guide.md> "Title")',
          '[later]: ../../../docs/guide.md#heading',
          '`[example](missing.md)`',
          '```md\n[example](also-missing.md)\n```',
        ].join('\n'),
      ),
      [
        'references/guide.md',
        'https://example.com/guide',
        'references/long guide.md',
        '../../../docs/guide.md#heading',
      ],
    );
  });

  it('resolves repository and bundled file links from every compatibility location', (t) => {
    const root = fixture(
      t,
      `${body}\n[Reference](references/guide.md)\n[Rules](../../../docs/guide.md)\n`,
    );
    write(
      root,
      `${SOURCE_DIR}/example/references/guide.md`,
      'Read only when relevant.',
    );
    write(root, 'docs/guide.md', '# Guide\n');
    syncMirrors(root);
    assert.deepEqual(checkHarness(root, fixtureOptions), []);
  });

  it('reports absent linked files and undeclared/mismatched skill names', (t) => {
    const root = fixture(t, `${body}\n[Missing](references/missing.md)`);
    write(root, `${SOURCE_DIR}/duplicate/SKILL.md`, body);
    syncMirrors(root);
    const errors = checkHarness(root, fixtureOptions).join('\n');
    assert.match(errors, /missing local link/);
    assert.match(errors, /inventory differs/);
    assert.match(errors, /duplicate skill name/);
    assert.match(errors, /name must match/);
  });

  it('rejects nonportable and escaping local links', (t) => {
    const root = fixture(
      t,
      `${body}\n[Absolute](/Users/someone/guide.md)\n[Escape](../../../../outside.md)`,
    );
    syncMirrors(root);
    const errors = checkHarness(root, fixtureOptions).join('\n');
    assert.match(errors, /nonportable/);
    assert.match(errors, /leaves the workspace/);
  });

  it('rejects symlinked local references without reading their content', (t) => {
    const root = fixture(t, `${body}\n[Linked](../../../linked.md)`);
    symlinkSync('/nonexistent/fixture-only', join(root, 'linked.md'));
    syncMirrors(root);
    assert.match(checkHarness(root, fixtureOptions).join('\n'), /Symlink/);
  });

  it('requires declared invocation adapters and their canonical skill path', (t) => {
    const root = fixture(t);
    syncMirrors(root);
    const adapters = ['.cursor/commands/monitor-ci.md'];
    write(root, adapters[0], 'Follow the old workflow.');
    assert.match(
      checkHarness(root, { ...fixtureOptions, adapters }).join('\n'),
      /missing canonical monitor-ci/,
    );
    write(root, adapters[0], 'Read .agents/skills/monitor-ci/SKILL.md.');
    assert.deepEqual(checkHarness(root, { ...fixtureOptions, adapters }), []);
  });

  it('limits design entrypoint/reference size without imposing the budget on other skills', (t) => {
    const root = fixture(t, `${body}\n${'word '.repeat(1001)}`);
    write(
      root,
      `${SOURCE_DIR}/creativo-design/SKILL.md`,
      body.replace('name: example', 'name: creativo-design'),
    );
    write(
      root,
      `${SOURCE_DIR}/creativo-design/references/long.md`,
      'word '.repeat(1001),
    );
    syncMirrors(root);
    const errors = checkHarness(root, {
      expectedSkills: ['example', 'creativo-design'],
      adapters: [],
    });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /creativo-design\/references\/long.md: exceeds/);
  });

  it('checks the actual repository inventory, adapters and local references', () => {
    assert.deepEqual(checkHarness(ROOT), []);
  });
});
