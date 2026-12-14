import assert from 'node:assert/strict';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  checkMirrors,
  hashContent,
  listFiles,
  MANIFEST_PATH,
  SOURCE_DIR,
  syncMirrors,
  TARGETS,
} from '../../ai/sync-harness.mjs';

const skill = 'example/SKILL.md';
const content =
  '---\nname: example\ndescription: A fixture skill.\n---\n\nUse the fixture.\n';

function write(root, file, text = content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'harness-sync-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(
    root,
    MANIFEST_PATH,
    `${JSON.stringify({ schemaVersion: 1, files: {} })}\n`,
  );
  write(root, `${SOURCE_DIR}/${skill}`);
  return root;
}

function snapshot(root) {
  return Object.fromEntries(
    listFiles(root).map((file) => [
      file,
      readFileSync(join(root, file), 'utf8'),
    ]),
  );
}

describe('owned harness synchronization', () => {
  it('creates every mirror, records hashes, and is idempotent', (t) => {
    const root = fixture(t);
    syncMirrors(root);
    assert.deepEqual(checkMirrors(root), []);
    const before = snapshot(root);
    const timestamps = TARGETS.map(
      ({ dir }) => statSync(join(root, dir, skill)).mtimeMs,
    );
    syncMirrors(root);
    assert.deepEqual(snapshot(root), before);
    assert.deepEqual(
      TARGETS.map(({ dir }) => statSync(join(root, dir, skill)).mtimeMs),
      timestamps,
    );
    const manifest = JSON.parse(
      readFileSync(join(root, MANIFEST_PATH), 'utf8'),
    );
    for (const { dir } of TARGETS) {
      assert.equal(readFileSync(join(root, dir, skill), 'utf8'), content);
      assert.equal(manifest.files[`${dir}/${skill}`], hashContent(content));
    }
  });

  it('updates owned output, removes only unchanged retired files, and restores missing files', (t) => {
    const root = fixture(t);
    write(root, `${SOURCE_DIR}/example/references/retired.md`, 'old reference');
    syncMirrors(root);
    write(root, `${SOURCE_DIR}/${skill}`, `${content}Changed.\n`);
    unlinkSync(join(root, SOURCE_DIR, 'example/references/retired.md'));
    unlinkSync(join(root, TARGETS[0].dir, skill));
    assert.ok(checkMirrors(root).length > 0);
    syncMirrors(root);
    assert.deepEqual(checkMirrors(root), []);
    for (const { dir } of TARGETS) {
      assert.equal(
        existsSync(join(root, dir, 'example/references/retired.md')),
        false,
      );
      assert.equal(
        readFileSync(join(root, dir, skill), 'utf8'),
        `${content}Changed.\n`,
      );
    }
  });

  it('check mode reports drift without changing any file', (t) => {
    const root = fixture(t);
    syncMirrors(root);
    write(root, `${SOURCE_DIR}/${skill}`, `${content}Changed.\n`);
    const before = snapshot(root);
    assert.ok(checkMirrors(root).some((issue) => issue.includes('drifted')));
    assert.deepEqual(snapshot(root), before);
  });

  it('does not silently adopt even an identical pre-existing destination', (t) => {
    const root = fixture(t);
    write(root, `${TARGETS[0].dir}/${skill}`);
    const before = snapshot(root);
    assert.throws(() => syncMirrors(root), /unowned file/);
    assert.deepEqual(snapshot(root), before);
  });

  it('preflights all mirrors and preserves unknown content before any update', (t) => {
    const root = fixture(t);
    syncMirrors(root);
    write(root, `${SOURCE_DIR}/${skill}`, `${content}Changed.\n`);
    write(root, `${TARGETS.at(-1).dir}/personal/SKILL.md`, 'user-owned');
    const before = snapshot(root);
    assert.throws(() => syncMirrors(root), /unowned file/);
    assert.deepEqual(snapshot(root), before);
  });

  it('preserves edited active and retired outputs and their ownership record', (t) => {
    const root = fixture(t);
    write(root, `${SOURCE_DIR}/example/references/retired.md`, 'old reference');
    syncMirrors(root);
    unlinkSync(join(root, SOURCE_DIR, 'example/references/retired.md'));
    write(root, `${TARGETS[0].dir}/${skill}`, 'edited active output');
    write(
      root,
      `${TARGETS[1].dir}/example/references/retired.md`,
      'edited retired output',
    );
    const before = snapshot(root);
    assert.throws(() => syncMirrors(root), /modified generated file/);
    assert.deepEqual(snapshot(root), before);
  });

  it('fails when canonical source and every mirror are missing or empty', (t) => {
    const root = fixture(t);
    unlinkSync(join(root, SOURCE_DIR, skill));
    assert.match(checkMirrors(root).join('\n'), /Missing or empty canonical/);
    assert.throws(() => syncMirrors(root), /Missing or empty canonical/);
    rmSync(join(root, '.agents'), { recursive: true });
    assert.match(checkMirrors(root).join('\n'), /Missing or empty canonical/);
  });

  it('refuses orphan references instead of silently publishing retired knowledge', (t) => {
    const root = fixture(t);
    write(root, `${SOURCE_DIR}/retired/references/guide.md`, 'obsolete');
    assert.throws(() => syncMirrors(root), /no owning skill entrypoint/);
    assert.equal(existsSync(join(root, TARGETS[0].dir)), false);
  });

  it('rejects a directory at a destination before creating other mirrors', (t) => {
    const root = fixture(t);
    mkdirSync(join(root, TARGETS.at(-1).dir, skill), { recursive: true });
    assert.throws(() => syncMirrors(root), /regular destination/);
    assert.equal(existsSync(join(root, TARGETS[0].dir)), false);
  });

  it('rejects source symlinks, including a symlinked ancestor', (t) => {
    const root = fixture(t);
    const outside = mkdtempSync(join(tmpdir(), 'harness-outside-'));
    t.after(() => rmSync(outside, { recursive: true, force: true }));
    symlinkSync(outside, join(root, SOURCE_DIR, 'example', 'linked'));
    assert.throws(() => syncMirrors(root), /symlink/);
    unlinkSync(join(root, SOURCE_DIR, 'example', 'linked'));
    rmSync(join(root, '.agents'), { recursive: true });
    symlinkSync(outside, join(root, '.agents'));
    assert.throws(() => syncMirrors(root), /Symlink/);
    assert.deepEqual(listFiles(outside), []);
  });

  it('rejects target symlink ancestors and never writes through them', (t) => {
    const root = fixture(t);
    const outside = mkdtempSync(join(tmpdir(), 'harness-outside-'));
    t.after(() => rmSync(outside, { recursive: true, force: true }));
    symlinkSync(outside, join(root, '.github'));
    assert.throws(() => syncMirrors(root), /Symlink/);
    assert.deepEqual(listFiles(outside), []);
    assert.equal(existsSync(join(root, '.claude')), false);
  });

  it('rejects linked destination files and manifest symlinks', (t) => {
    const root = fixture(t);
    syncMirrors(root);
    linkSync(join(root, TARGETS[0].dir, skill), join(root, 'shared.md'));
    assert.throws(() => syncMirrors(root), /unshared regular destination/);
    unlinkSync(join(root, 'shared.md'));
    const manifest = readFileSync(join(root, MANIFEST_PATH));
    write(root, 'manifest-copy.json', manifest);
    unlinkSync(join(root, MANIFEST_PATH));
    symlinkSync(join(root, 'manifest-copy.json'), join(root, MANIFEST_PATH));
    assert.throws(() => syncMirrors(root), /Symlink/);
  });

  it('rejects manifest paths outside the managed mirrors', (t) => {
    const root = fixture(t);
    write(
      root,
      MANIFEST_PATH,
      JSON.stringify({
        schemaVersion: 1,
        files: { '.github/skills/../../outside.md': hashContent(content) },
      }),
    );
    assert.throws(() => syncMirrors(root), /Invalid managed file entry/);
    assert.equal(existsSync(join(root, '.github')), false);
  });

  it('does not rewrite a hardlinked ownership manifest', (t) => {
    const root = fixture(t);
    linkSync(join(root, MANIFEST_PATH), join(root, 'shared-manifest.json'));
    const before = readFileSync(join(root, 'shared-manifest.json'), 'utf8');
    assert.throws(
      () => syncMirrors(root),
      /unshared regular ownership manifest/,
    );
    assert.equal(
      readFileSync(join(root, 'shared-manifest.json'), 'utf8'),
      before,
    );
    assert.equal(existsSync(join(root, TARGETS[0].dir)), false);
  });
});
